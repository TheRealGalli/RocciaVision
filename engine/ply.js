// Local PLY 1.0 point sets, with Y up. Source vertices are the particles.
// No tessellation, synthetic duplicates or conversion through a mesh.
import fs from 'node:fs'
import {measureParticlePack,publishExclusive} from './particle-pack.js'
import {inside} from './scenefile.js'

const MAX_BYTES=128e6,MAX_INPUT=10e6,MAX_OUTPUT=2e6
const types=new Map()
for(const [names,size,read,min,max] of [
  ['char int8',1,'readInt8',-128,127],['uchar uint8',1,'readUInt8',0,255],
  ['short int16',2,'readInt16LE',-32768,32767],['ushort uint16',2,'readUInt16LE',0,65535],
  ['int int32',4,'readInt32LE',-2147483648,2147483647],['uint uint32',4,'readUInt32LE',0,4294967295],
  ['float float32',4,'readFloatLE'],['double float64',8,'readDoubleLE']
])for(const name of names.split(' '))types.set(name,{size,read,min,max})

function fail(message){throw Error('PLY: '+message)}

// Standard viewer channels first. The scalar extension preserves the RVP
// coordinate frame, point identity and material across sorting and reimport.
const exchange=['rvp_index','rvp_light','rvp_metal','rvp_red','rvp_green','rvp_blue']
const ROW=55,CHUNK=8192
function exchangeHeader(count){
  return Buffer.from(['ply','format binary_little_endian 1.0','comment roccia_rvp 1','element vertex '+count,
    ...['x','y','z','nx','ny','nz'].map(k=>'property float '+k),
    ...['red','green','blue'].map(k=>'property uchar '+k),
    'property uint part_id','property uint rvp_index',...exchange.slice(1).map(k=>'property float '+k),
    'end_header',''].join('\n'),'ascii')
}

export const plyBytes=count=>exchangeHeader(count).length+count*ROW

// Input rows have already been checked by readParticles. Keep the 8-bit
// preview separate so exporting a colour does not quantize the native RVP.
export function writePointPly(base,name,rows){
  if(!(rows instanceof Float32Array))fail('invalid RVP rows')
  return writeBlocks(base,name,rows.length/12,write=>write(rows,0))
}

// A native exchange keeps every row. Do not retain a second full cloud
// just to transfer validated attributes into the PLY layout.
export function writePackPly(base,name,input,count){
  let meta
  const saved=writeBlocks(base,name,count,write=>{
    meta=measureParticlePack(input,write)
  })
  return {...meta,saved}
}

function writeBlocks(base,name,count,produce){
  if(typeof name!=='string'||!/^[a-zA-Z0-9][\w-]{0,59}$/.test(name))fail('choose a new model name')
  if(!Number.isInteger(count)||count<100||count>MAX_OUTPUT)fail('invalid RVP rows')
  const file='assets/'+name+'.ply'
  inside(base,'assets','PLY')
  const target=inside(base,file,'PLY')
  if(fs.existsSync(target))fail('file already exists, choose another name')
  const bytes=plyBytes(count)
  if(fs.statfsSync){
    const disk=fs.statfsSync(inside(base,'assets','PLY'))
    if(disk.bsize*disk.bavail<bytes)fail('insufficient disk space')
  }
  publishExclusive(target,fd=>{
    fs.writeFileSync(fd,exchangeHeader(count))
    const buf=Buffer.allocUnsafe(Math.min(CHUNK,count)*ROW)
    let written=0
    produce((rows,start)=>{
      const length=rows.length/12
      if(start!==written||start+length>count)fail('source count changed during export')
      for(let i=0;i<length;){
        const end=Math.min(i+CHUNK,length)
        let j=0
        for(;i<end;i++){
          const k=i*12
          for(let c=0;c<3;c++)j=buf.writeFloatLE(rows[k+c],j)
          for(let c=4;c<7;c++)j=buf.writeFloatLE(rows[k+c],j)
          for(let c=8;c<11;c++)buf[j++]=Math.round(255*rows[k+c])
          j=buf.writeUInt32LE(rows[k+11],j)
          j=buf.writeUInt32LE(start+i,j)
          j=buf.writeFloatLE(rows[k+3],j)
          for(let c=7;c<11;c++)j=buf.writeFloatLE(rows[k+c],j)
        }
        fs.writeFileSync(fd,buf.subarray(0,j))
      }
      written+=length
    })
    if(written!==count)fail('source count changed during export')
  })
  return file
}

function header(buf){
  const prefix=buf.toString('latin1',0,65536),end=/^end_header[ \t]*\r?\n/m.exec(prefix)
  if(!end)fail('missing end_header within 64 KiB')
  const rows=prefix.slice(0,end.index).split(/\r?\n/)
  if(rows.shift()!=='ply')fail('expected ply signature')
  const columns=[],index=new Map()
  let binary,count,element,stride=0
  for(const row of rows){
    const words=row.trim().split(/\s+/),[op,a,b]=words
    if(!op||op==='comment'||op==='obj_info')continue
    if(op==='format'){
      if(binary!==undefined||words.length!==3||b!=='1.0'||!['ascii','binary_little_endian'].includes(a))
        fail('expected format ascii 1.0 or binary_little_endian 1.0')
      binary=a!=='ascii'
    }else if(op==='element'){
      if(binary===undefined||words.length!==3||!/^\d+$/.test(b))fail('invalid element declaration')
      element=a
      if(a!=='vertex'){
        if(+b)fail('point clouds only. Non-empty '+a+' element found. For a mesh use OBJ or GLB')
        continue
      }
      if(count!==undefined||+b<1||+b>MAX_INPUT)fail('expected one vertex element with 1..10000000 points')
      count=+b
    }else if(op==='property'&&element){
      if(element!=='vertex')continue // e.g. element face 0, with its usual list declaration
      if(a==='list')fail('lists on vertices are unsupported')
      const type=types.get(a)
      if(!type||words.length!==3||index.has(b)||columns.length>=64)
        fail('expected at most 64 distinct scalar vertex properties of standard PLY types')
      if(/^f_(dc|rest)_\d+$/.test(b))fail('Gaussian splats are unsupported. Export a point cloud with RGB')
      index.set(b,columns.length)
      columns.push({...type,name:b,offset:stride})
      stride+=type.size
    }else fail('unexpected header entry '+op)
  }
  if(!count||!['x','y','z'].every(k=>index.has(k)))fail('vertex properties x, y, z required')
  function triple(choices){
    for(const keys of choices){
      const ids=keys.split(' ').map(k=>index.get(k))
      if(ids.every(i=>i===undefined))continue
      if(ids.some(i=>i===undefined))fail('incomplete '+keys+' properties')
      return ids
    }
  }
  const xyz=triple(['x y z']),norm=triple(['nx ny nz','normal_x normal_y normal_z'])
  const color=triple(['red green blue','r g b','diffuse_red diffuse_green diffuse_blue'])
  const rgbMax=color?.map(i=>{
    const col=columns[i]
    if(col.max===undefined)return 1
    if(col.min!==0||col.size>2)fail('RGB requires uchar, ushort or a floating-point value in 0..1')
    return col.max
  })
  const part=index.get('part_id')
  let native
  const tag=rows.find(row=>/^comment\s+roccia_rvp\b/.test(row))
  if(tag||exchange.some(k=>index.has(k))){
    if(tag&&!/^comment\s+roccia_rvp\s+1\s*$/.test(tag))fail('unknown Roccia exchange version')
    if(!norm||!color||part===undefined||!exchange.every(k=>index.has(k)))fail('incomplete Roccia attributes')
    if(count>MAX_OUTPUT)fail('too many Roccia points')
    native=exchange.map(k=>index.get(k))
  }
  return {start:end.index+end[0].length,binary,count,columns,stride,xyz,norm,color,rgbMax,part,native}
}

// A fixed inside-out Fisher–Yates permutation gives each source vertex its
// permanent RVP slot. Even a small prefix spans an ordered scan, independently
// of the chosen budget. Small sets below the RVP minimum keep source order.
function slots(count,limit){
  // Ranks outside the requested prefix can share a sentinel. Swaps move
  // ranks, never compare them, so discarded slots stay indistinguishable.
  const Rank=limit<=255?Uint8Array:limit<=65535?Uint16Array:Uint32Array
  const rank=new Rank(count)
  let seed=42
  for(let i=0;i<count;i++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
    const j=count<100?i:Math.floor((seed>>>0)/4294967296*(i+1))
    rank[i]=rank[j];rank[j]=Math.min(i,limit)
  }
  return rank
}

const numeric=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
function fill(fd,buf,offset,size){
  for(let pos=0;pos<size;){
    const bytes=fs.readSync(fd,buf,pos,size-pos,offset+pos)
    if(!bytes)fail('truncated vertex table')
    pos+=bytes
  }
}
function openTable(file,read){
  const fd=fs.openSync(file,'r')
  try{
    const stat=fs.fstatSync(fd)
    if(!stat.isFile()||stat.size>MAX_BYTES)fail('expected a local file up to 128 MB')
    const prefix=Buffer.allocUnsafe(Math.min(65536,stat.size))
    fill(fd,prefix,0,prefix.length)
    const info=header(prefix),{start,binary,count,stride,columns}=info
    if(binary&&stat.size-start!==count*stride)fail('binary size does not match the vertex table')
    if(!binary&&stat.size-start<count*columns.length*2-1)fail('truncated ASCII vertex table')
    return read(fd,info,prefix,stat.size)
  }finally{fs.closeSync(fd)}
}

// Unlike an arbitrary scan, this is a previously budgeted native pose.
export const plyPoseCount=file=>openTable(file,(_,info)=>info.native?info.count:undefined)

export function plyCloud(file,n=MAX_OUTPUT){
  if(!Number.isSafeInteger(n)||n<1||n>MAX_OUTPUT)fail('expected an integer budget 1..2000000')
  return openTable(file,(fd,info,prefix,size)=>readTable(fd,info,n,prefix,size))
}

// The header read already contains the first vertices. Keep a split line
// at the front when refilling the same buffer, including a split CRLF.
function asciiTable(fd,buf,size,start){
  let at=start,end=buf.length,loaded=end
  function refill(){
    const keep=end-at,n=Math.min(size-loaded,buf.length-keep)
    if(keep)buf.copyWithin(0,at,end)
    fill(fd,buf.subarray(keep),loaded,n)
    at=0;end=keep+n;loaded+=n
  }
  function line(number){
    for(;;){
      const lf=buf.indexOf(10,at),found=lf>=0&&lf<end
      const stop=found?lf:end
      if(stop-at>8192)fail('empty, truncated or oversized vertex row '+number)
      if(!found&&loaded<size){refill();continue}
      if(stop===at)fail('empty, truncated or oversized vertex row '+number)
      const row=buf.toString('latin1',at,stop)
      at=found?stop+1:stop
      return row
    }
  }
  function finish(){
    for(;;){
      if(at<end&&/\S/.test(buf.toString('latin1',at,end)))fail('extra data after the vertex table')
      if(loaded===size)return
      at=end
      refill()
    }
  }
  return {line,finish}
}

function readTable(fd,{start,binary,count,columns,stride,xyz,norm,color,rgbMax,part,native},n,prefix,fileSize){
  const buf=binary?Buffer.allocUnsafe(Math.min(count,CHUNK)*stride):null
  const text=binary?null:asciiTable(fd,prefix,fileSize,start)
  const m=Math.min(n,count),out=new Float32Array(12*m),pos=native?null:new Float64Array(3*m)
  const values=new Float64Array(columns.length),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  const rank=native?new Uint8Array(Math.ceil(count/8)):slots(count,m)
  let at=start
  // Validate and measure every vertex. Framing is independent of budget.
  for(let i=0;i<count;i++){
    let fields
    if(binary){
      if(i%CHUNK===0){
        fill(fd,buf,start+i*stride,Math.min(count-i,CHUNK)*stride)
        at=0
      }
    }else{
      fields=text.line(i+1).trim().split(/\s+/)
      if(fields.length!==columns.length)fail('wrong property count at vertex '+(i+1))
    }
    for(let k=0;k<columns.length;k++){
      const c=columns[k]
      let v
      if(binary)v=buf[c.read](at+c.offset)
      else{
        const s=fields[k]
        v=numeric.test(s)?Number(s):NaN
        if(c.max!==undefined&&(!Number.isInteger(v)||v<c.min||v>c.max))v=NaN
        if(c.read==='readFloatLE')v=Math.fround(v)
      }
      if(!Number.isFinite(v))fail('invalid '+c.name+' at vertex '+(i+1))
      values[k]=v
    }
    if(binary)at+=stride
    for(let k=0;k<3;k++){
      const v=values[xyz[k]]
      lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)
      if(color&&(values[color[k]]<0||values[color[k]]>rgbMax[k]))fail('RGB out of range at vertex '+(i+1))
    }
    const id=part===undefined?0:values[part]
    if(!Number.isInteger(id)||id<0||id>0xffffff)fail('invalid part_id at vertex '+(i+1))
    if(native){
      const j=values[native[0]]
      const byte=j>>>3,bit=1<<(j&7)
      if(!Number.isInteger(j)||j<0||j>=count||(rank[byte]&bit))fail('invalid or duplicate rvp_index at vertex '+(i+1))
      rank[byte]|=bit
      for(let k=1;k<native.length;k++){
        const x=values[native[k]]
        if(x<0||x>1)fail('invalid '+exchange[k]+' at vertex '+(i+1))
      }
      const len=values[norm[0]]**2+values[norm[1]]**2+values[norm[2]]**2
      if(!(len>.98&&len<1.02))fail('non-unit Roccia normal at vertex '+(i+1))
      for(let k=0;k<3;k++){
        if(Math.abs(values[xyz[k]])>900)fail('Roccia position outside model frame at vertex '+(i+1))
        if(j>=m)continue
        out[j*12+k]=values[xyz[k]]
        out[j*12+4+k]=values[norm[k]]
        const precise=values[native[k+3]],visible=values[color[k]]
        // A visible RGB edit wins. Untouched display bytes retain float precision.
        out[j*12+8+k]=(rgbMax[k]===1?precise:Math.round(precise*rgbMax[k]))===visible?precise:visible/rgbMax[k]
      }
      if(j<m){
        out[j*12+3]=values[native[1]]
        out[j*12+7]=values[native[2]]
        out[j*12+11]=id
      }
      continue
    }
    const j=rank[i]
    if(j>=m)continue
    const p=j*12
    for(let k=0;k<3;k++){
      pos[3*j+k]=values[xyz[k]]
      out[p+8+k]=color?values[color[k]]/rgbMax[k]:1
    }
    if(norm){
      const a=values[norm[0]],b=values[norm[1]],c=values[norm[2]],len=Math.hypot(a,b,c)
      if(len&&Number.isFinite(len)){
        out[p+4]=a/len;out[p+5]=b/len;out[p+6]=c/len
      }
    }
    out[p+3]=1;out[p+11]=id
  }
  text?.finish()
  if(native)return out
  // Recenter in double precision before casting, even for georeferenced scans.
  const extent=hi.map((x,k)=>x-lo[k]),size=Math.max(...extent)
  if(!Number.isFinite(size))fail('coordinate range too large')
  for(let i=0,p=0;i<m;i++,p+=12){
    for(let k=0;k<3;k++)out[p+k]=size?((pos[3*i+k]-lo[k])-extent[k]*.5)/size*900:0
    // An estimate only. A thin frontal scan faces +Z. Otherwise normals
    // face away from the bounds centre. Preserve supplied nonzero normals.
    if(!out[p+4]&&!out[p+5]&&!out[p+6]){
      const len=Math.hypot(out[p],out[p+1],out[p+2])
      if(!len||extent[2]<=.01*size)out[p+6]=1
      else for(let k=0;k<3;k++)out[p+4+k]=out[p+k]/len
    }
  }
  return out
}
