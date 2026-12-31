// RVP2. Independent, bounded blocks. One byte plane per field byte so that
// repeated materials and high bytes of positions compress without reordering IDs.
import {deflateRawSync,inflateRawSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {endianness} from 'node:os'
import fs from 'node:fs'

export const blockRows=4096
const B=blockRows,LE=endianness()==='LE',sign=v=>v<0?-1:1
export const storageTypes=['raw','exact','compact']
export function checkStorage(mode){
 if(!storageTypes.includes(mode))throw Error('RVP: storage raw, exact or compact')
}
function rawBytes(a){
 const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength)
 return LE?b:Buffer.from(b).swap32()
}
// Process adjacent byte planes together. Compact rows have two trailing bytes after groups of four.
// A partial last read keeps the plane stride of the full encoded block.
function toPlanes(raw,out,n,width){
 for(let byte=0;byte<width;byte+=2){
  for(let k=byte,j=byte*n;k<raw.length;k+=width,j++){
   out[j]=raw[k]
   out[j+n]=raw[k+1]
  }
 }
}
function fromPlanes(planes,out,n,width){
 let byte=0
 for(;byte+4<=width;byte+=4){
  for(let k=byte,j=byte*n;k<out.length;k+=width,j++){
   out[k]=planes[j]
   out[k+1]=planes[j+n]
   out[k+2]=planes[j+2*n]
   out[k+3]=planes[j+3*n]
  }
 }
 for(;byte<width;byte++){
  for(let k=byte,j=byte*n;k<out.length;k+=width,j++)out[k]=planes[j]
 }
}
// Scene coordinates use a fixed grid, even across poses. Unit normals use
// octahedral projection. Three bytes preserve every allowed integer part ID.
function quantize(a,out){
 for(let i=0,j=0;i<a.length;i+=12,j+=18){
  for(let k=0;k<3;k++)out.writeInt16LE(Math.round(a[i+k]*32767/900),j+2*k)
  const x=a[i+4],y=a[i+5],z=a[i+6],l=Math.abs(x)+Math.abs(y)+Math.abs(z)
  const u=z>=0?x/l:sign(x)*(1-Math.abs(y)/l)
  const v=z>=0?y/l:sign(y)*(1-Math.abs(x)/l)
  out.writeInt16LE(Math.round(u*32767),j+6)
  out.writeInt16LE(Math.round(v*32767),j+8)
  out[j+10]=Math.round(a[i+3]*255)
  for(let k=0;k<4;k++)out[j+11+k]=Math.round(a[i+7+k]*255)
  out.writeUIntLE(a[i+11],j+15,3)
 }
 return out
}
function unquantize(b,a){
 for(let i=0,j=0;i<a.length;i+=12,j+=18){
  for(let k=0;k<3;k++)a[i+k]=b.readInt16LE(j+2*k)*900/32767
  const u=b.readInt16LE(j+6)/32767,v=b.readInt16LE(j+8)/32767,z=1-Math.abs(u)-Math.abs(v)
  const x=z>=0?u:sign(u)*(1-Math.abs(v)),y=z>=0?v:sign(v)*(1-Math.abs(u))
  const f=1/Math.sqrt(x*x+y*y+z*z)
  a[i+4]=x*f;a[i+5]=y*f;a[i+6]=z*f
  a[i+3]=b[j+10]/255
  for(let k=0;k<4;k++)a[i+7+k]=b[j+11+k]/255
  a[i+11]=b.readUIntLE(j+15,3)
 }
}
// A block falls back to raw bytes whenever compression would expand it.
export const exactUpperBound=count=>48+count*48+4*Math.ceil(count/B)
export function encodeBlocks(fd,a,mode){
 const encoder=particleEncoder(fd,a.length/12,mode)
 encoder.write(a)
 return encoder.finish()
}

// The decoder delivers whole blocks except for the final prefix. Require
// the same boundaries here so streamed files match one-shot output exactly.
export function particleEncoder(fd,count,mode){
 checkStorage(mode)
 const tag=storageTypes.indexOf(mode),width=tag===2?18:48
 const header=Buffer.alloc(48)
 header.write(tag?'RVP2':'RVP1')
 header.writeUInt32LE(count,4);header.writeUInt32LE(width,8);header.writeUInt32LE(tag,12)
 const sha=fd===undefined?null:createHash('sha256')
 if(tag)sha?.update(header.subarray(0,16))
 const scratch=tag?Buffer.allocUnsafe(Math.min(B,count)*width):null
 const packed=tag===2?Buffer.allocUnsafe(scratch.length):null
 const h=Buffer.allocUnsafe(4)
 let bytes=48,remaining=count
 if(fd!==undefined)fs.writeFileSync(fd,header)
 function put(b){
  bytes+=b.length
  if(sha){sha.update(b);fs.writeFileSync(fd,b)}
 }
 function write(a){
  const size=a.length/12
  if(size>remaining||size!==remaining&&size%B)throw Error('RVP: wrong encoder block length')
  remaining-=size
  if(!tag){put(rawBytes(a));return}
  for(let i=0;i<size;i+=B){
   const n=Math.min(B,size-i),rows=a.subarray(i*12,(i+n)*12)
   const flat=tag===1?rawBytes(rows):quantize(rows,packed.subarray(0,n*width))
   const planes=scratch.subarray(0,n*width)
   toPlanes(flat,planes,n,width)
   const compressed=deflateRawSync(planes,{level:1})
   const data=compressed.length<flat.length?compressed:flat
   h.writeUInt32LE(data.length)
   put(h);put(data)
  }
 }
 function finish(){
  if(remaining)throw Error('RVP: missing encoder rows')
  if(sha){
   sha.digest().copy(header,16)
   if(fs.writeSync(fd,header,0,48,0)!==48)throw Error('RVP: header write failed')
  }
  return bytes
 }
 return {write,finish}
}
export function codecInfo(header,total){
 const n=header.readUInt32LE(4),width=header.readUInt32LE(8),id=header.readUInt32LE(12)
 if(!((id===1&&width===48)||(id===2&&width===18)))throw Error('RVP: unknown format or version')
 const blocks=Math.ceil(n/B)
 if(total>48+n*width+4*blocks||total<48+5*blocks)throw Error('RVP: wrong file length')
 return {storage:storageTypes[id],format:'rvp-2',count:n,bytes:total}
}
// Even when decoding only a prefix, cover the rest of the file with the digest.
export function decodeBlocks(fd,header,total,retained,out,visit,readAll){
 const n=header.readUInt32LE(4),width=header.readUInt32LE(8)
 const sha=createHash('sha256').update(header.subarray(0,16))
 const h=Buffer.allocUnsafe(4),batch=visit?out.length/12:B
 if(!Number.isSafeInteger(batch)||batch<1)throw Error('RVP: invalid destination')
 let position=48,scratch
 for(let i=0;i<n;i+=B){
  const count=Math.min(B,n-i),capacity=count*width
  readAll(fd,h);sha.update(h)
  const length=h.readUInt32LE()
  if(!length||length>capacity||position+4+length>total)throw Error('RVP: wrong block length')
  // The compressed input usually fits in much less than a full block.
  // Compact transposition reuses the same memory after inflation.
  // Reserve the maximum once for files with multiple encoded blocks.
  const k=Math.min(count,retained-i)
  if(!scratch){
   const flat=width===18?Math.min(batch,k)*width:0
   scratch=Buffer.allocUnsafe(n>B?capacity:Math.max(length,flat))
  }
  const b=scratch.subarray(0,length)
  readAll(fd,b);sha.update(b)
  position+=length+4
  if(k<=0)continue
  let planes
  if(length<capacity){
   try{planes=inflateRawSync(b,{maxOutputLength:capacity,chunkSize:Math.max(64,capacity+1)})}catch{throw Error('RVP: damaged compressed block')}
   if(planes.length!==capacity)throw Error('RVP: wrong decoded block length')
  }
  // Slices of a compressed block still use the full plane stride.
  // Uncompressed fallback blocks are already in row order.
  for(let offset=0;offset<k;offset+=batch){
   const size=Math.min(batch,k-offset),start=visit?0:(i+offset)*12
   const rows=out.subarray(start,start+size*12)
   const flat=width===48?Buffer.from(rows.buffer,rows.byteOffset,rows.byteLength):
     planes?scratch.subarray(0,size*width):b.subarray(offset*width,(offset+size)*width)
   if(planes)fromPlanes(offset?planes.subarray(offset):planes,flat,count,width)
   else if(width===48)b.copy(flat,0,offset*width,(offset+size)*width)
   if(width===18)unquantize(flat,rows)
   else if(!LE)flat.swap32()
   visit?.(rows,i+offset)
  }
 }
 if(position!==total||!sha.digest().equals(header.subarray(16)))throw Error('RVP: damaged payload')
}
