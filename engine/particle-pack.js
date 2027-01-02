// RVP1. Little endian, 48-byte header, followed by the actual model GPU rows.
// Header = magic (4), particle count, bytes/particle, reserved zero, SHA-256(payload).
// The index of a row is its permanent ID. Smaller LODs are exact prefixes.
import fs from 'node:fs'
import {blockRows,particleEncoder,codecInfo,decodeBlocks,encodeBlocks,checkStorage} from './rvp-codec.js'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {endianness} from 'node:os'
import {inside} from './scenefile.js'

const HEADER=48, ROW=48, MAX=2_000_000, little=endianness()==='LE'
function validCount(n,min=100){
  if(!Number.isSafeInteger(n)||n<min||n>MAX)throw Error(`RVP: count must be an integer from ${min} to ${MAX}`)
}

const unit=v=>v>=0&&v<=1
function measurements(){
  return {min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],pages:[],parts:0}
}
function inspect(a,stats,offset=0){
  // Sparse pages of 4096 IDs. At most 2 MiB of bits even with millions
  // of different parts. Readers requesting only rows need no index.
  const {min,max,pages}=stats??{}
  for(let i=0;i<a.length;i+=12){
    for(let k=0;k<3;k++){
      const v=a[i+k]
      if(!(Math.abs(v)<=900))throw Error(`RVP: invalid position at particle ${offset+i/12}`)
      if(stats){
        min[k]=Math.min(min[k],v)
        max[k]=Math.max(max[k],v)
      }
    }
    const l=a[i+4]**2+a[i+5]**2+a[i+6]**2
    if(!(l>.98&&l<1.02))throw Error(`RVP: invalid normal at particle ${offset+i/12}`)
    if(!(unit(a[i+3])&&unit(a[i+7])&&unit(a[i+8])&&unit(a[i+9])&&unit(a[i+10])))
      throw Error(`RVP: invalid light, metal or colour at particle ${offset+i/12}`)
    const id=a[i+11]
    if(!Number.isInteger(id)||id<0||id>0xffffff)throw Error(`RVP: invalid part at particle ${offset+i/12}`)
    if(stats){
      const page=pages[id>>>12]??=new Uint32Array(128)
      const word=(id>>>5)&127,bit=1<<(id&31)
      if(!(page[word]&bit)){page[word]|=bit;stats.parts++}
    }
  }
  if(stats)return {parts:stats.parts,bounds:{min,max}}
}

function readAll(fd,b){
  for(let pos=0;pos<b.length;){
    const n=fs.readSync(fd,b,pos,b.length-pos)
    if(!n)throw Error('RVP: truncated file')
    pos+=n
  }
}

// Verify the entire payload even if only loading a small preview into RAM.
export function readParticles(file,count){
  return readPayload(file,count).rows
}

// Expose the metadata already checked on the retained rows, including for
// full-size exchange where no part allocation table should be necessary.
export function readParticlePack(file,count){
  return readPayload(file,count,{stats:measurements()})
}

// As with visitParticlePack, the callback borrows a reusable block and
// must wait for successful return before publishing the measurements.
export function measureParticlePack(file,visit=()=>{},{includeIdentity=false}={}){
  if(typeof visit!=='function')throw Error('RVP: invalid visitor')
  const stats=measurements()
  const {identity,...meta}=readPayload(file,undefined,{stats,sink:visit})
  return {parts:stats.parts,bounds:{min:stats.min,max:stats.max},...meta,...(includeIdentity?{identity}:{})}
}

// Renderer only. Fill an exact range in the unpublished model buffer or
// visit a temporary block, reused on the next read. Never upload anything
// until this call returns: the digest covers the unused suffix as well.
export function readPackInto(file,count,sink){
  validCount(count,1)
  if(typeof sink!=='function'&&(!(sink instanceof Float32Array)||sink.length!==12*count))
    throw Error('RVP: invalid destination')
  readPayload(file,count,{sink})
}

// Inspect up to limit rows (all when omitted), tolerating a shorter model.
// The callback borrows a reusable block. Only trust results after return.
// Probes can request an owned prefix in the result and smaller blocks
// for the rest of the scan. Normal visitors retain their block boundaries.
export function visitParticlePack(file,limit,visit,prefix=0){
  if(limit!==undefined&&(!Number.isSafeInteger(limit)||limit<1))throw Error('RVP: invalid visit limit')
  if(typeof visit!=='function')throw Error('RVP: invalid visitor')
  if(!Number.isInteger(prefix)||prefix<0||prefix>4096||limit!==undefined&&prefix>limit)throw Error('RVP: invalid probe prefix')
  return readPayload(file,undefined,{sink:visit,limit,prefix})
}

function headerInfo(h,bytes){
 const count=h.readUInt32LE(4),magic=h.toString('latin1',0,4)
 validCount(count)
 if(magic==='RVP2')return codecInfo(h,bytes)
 if(magic!=='RVP1'||h.readUInt32LE(8)!==ROW||h.readUInt32LE(12)!==0)
  throw Error('RVP: unknown format or version')
 if(bytes!==HEADER+count*ROW)throw Error('RVP: wrong file length')
 return {format:'rvp-1',storage:'raw',count,bytes}
}
// Header-only estimate. Use readParticles or readPackInto before trusting contents.
export function packHeader(file){
 const fd=fs.openSync(file,'r')
 try{
  const stat=fs.fstatSync(fd)
  if(!stat.isFile()||stat.size<HEADER)throw Error('RVP: missing header')
  const h=Buffer.alloc(HEADER)
  readAll(fd,h)
  return headerInfo(h,stat.size)
 }finally{fs.closeSync(fd)}
}

function readPayload(file,count,{sink,limit,stats,convert,prefix=0}={}){
  if(count!==undefined)validCount(count,1)
  const fd=fs.openSync(file,'r')
  try{
    const stat=fs.fstatSync(fd)
    if(!stat.isFile()||stat.size<HEADER)throw Error('RVP: missing header')
    const h=Buffer.alloc(HEADER)
    readAll(fd,h)
    const meta=headerInfo(h,stat.size),n=meta.count
    if(sink&&count!==undefined&&n<count)throw Error('RVP: different counts or model changed during rendering')
    const retained=Math.min(n,count??limit??n)
    if(convert){
      if(count!==undefined&&count!==retained)throw Error('particle_pack: count exceeds the original')
      sink=convert(retained)
    }
    const stride=meta.format==='rvp-2'?blockRows:8192
    const batchRows=prefix&&retained>prefix?1024:stride
    const visiting=typeof sink==='function'
    const out=visiting?new Float32Array(Math.min(batchRows,retained)*12):sink??new Float32Array(retained*12)
    if(prefix)meta.rows=retained<=prefix?out:new Float32Array(prefix*12)
    const visit=visiting?(rows,i)=>{
      // Keep diagnostic indices relative to the original visitor block.
      inspect(rows,stats,stats?i:i%stride)
      if(i<prefix&&meta.rows!==out)meta.rows.set(rows.subarray(0,(prefix-i)*12),i*12)
      sink(rows,i)
    }:null
    // Multi-pass inspections can reject a replacement between passes,
    // including valid files of the same size, format and row count. The
    // stored digest is verified before this metadata leaves readPayload.
    if(visit&&!convert&&count===undefined)meta.identity=h.toString('hex')
    if(meta.format==='rvp-2'){
      decodeBlocks(fd,h,stat.size,retained,out,visit,readAll)
      if(!sink)return {rows:out,...inspect(out,stats),...meta}
      if(!visit)inspect(out)
      return meta
    }
    const raw=Buffer.from(out.buffer,out.byteOffset,out.byteLength),hash=createHash('sha256')
    for(let i=0;i<retained;i+=out.length/12){
      const block=raw.subarray(0,(retained-i)*ROW)
      readAll(fd,block)
      hash.update(block)
      if(!little)block.swap32()
      if(visit)visit(out.subarray(0,block.length/4),i)
    }
    let rest=(n-retained)*ROW
    if(rest){
      // Short previews still hash every discarded byte. Trade additional
      // sequential reads for a smaller temporary buffer in that case.
      const temp=Buffer.allocUnsafe(Math.min(rest,retained<=4096?1<<17:1<<20))
      while(rest){
        const chunk=temp.subarray(0,rest)
        readAll(fd,chunk)
        hash.update(chunk)
        rest-=chunk.length
      }
    }
    if(!hash.digest().equals(h.subarray(16)))throw Error('RVP: damaged payload')
    if(!sink)return {rows:out,...inspect(out,stats),...meta}
    if(!visit)inspect(out)
    return meta
  }finally{fs.closeSync(fd)}
}

function destination(base,file){
  if(typeof file!=='string'||!/^.+\.rvp$/i.test(file)||path.isAbsolute(file)||file.split(/[\\/]/).includes('..'))
    throw Error('RVP: file must be a project-relative .rvp path')
  const target=inside(base,file,'RVP')
  if(fs.existsSync(target))throw Error(`RVP: "${file}" already exists, choose another name`)
  // A new leaf does not yet have a realpath. Also check each ancestor before mkdir.
  let dir=path.resolve(base)
  for(const name of path.relative(dir,path.dirname(target)).split(path.sep).filter(Boolean)){
    dir=inside(base,path.join(dir,name),'RVP')
    if(!fs.existsSync(dir))fs.mkdirSync(dir)
  }
  return target
}

export async function bakeParticles(scene,{base='.',file,count=1<<18,time=0,storage='raw'}={}){
  validCount(count)
  if(!Number.isFinite(time)||time<0)throw Error('RVP: time must be in seconds, zero or greater')
  const target=destination(base,file)
  const {cloud}=await import('./cloud.js')
  const points=await cloud(scene,count,{base,time:{t:time,T:time},cache:false})
  return publishRows(target,file,points,storage)
}

export function writeParticleRows(base,file,points,{storage='raw'}={}){
  if(!(points instanceof Float32Array))throw Error('RVP: expected float32 particle rows')
  validCount(points.length/12)
  return publishRows(destination(base,file),file,points,storage)
}

function format(storage){
  return storage==='raw'?{format:'rvp-1'}:{format:'rvp-2',storage}
}

function publishRows(target,file,points,storage){
  checkStorage(storage)
  const meta=inspect(points,measurements()),count=points.length/12
  validCount(count)
  let bytes
  publishExclusive(target,fd=>{bytes=encodeBlocks(fd,points,storage)})
  return {file,count,...format(storage),bytes,...meta}
}

// Measure or convert an existing RVP without retaining the whole source.
// Only publish after the source digest (including discarded rows) passes.
export function repackParticles(base,input,count,file,storage){
  const stats=measurements()
  let source,n,encoders,result
  function run(fd){
    source=readPayload(input,count,{stats,convert(retained){
      n=retained
      validCount(n)
      encoders=(file?[storage]:['exact','compact']).map(mode=>particleEncoder(fd,n,mode))
      return rows=>{for(const encoder of encoders)encoder.write(rows)}
    }})
    if(file){
      result={file,count:n,...format(storage),bytes:encoders[0].finish(),
        parts:stats.parts,bounds:{min:stats.min,max:stats.max}}
    }else{
      result={raw:HEADER+n*ROW,exact:encoders[0].finish(),compact:encoders[1].finish()}
    }
  }
  if(file)publishExclusive(destination(base,file),run)
  else run()
  return {source,count:n,parts:stats.parts,result}
}

export function publishExclusive(target,write){
  // Publish only a complete file. linkSync also refuses races with a second writer.
  const tmp=path.join(path.dirname(target),'.'+randomUUID()+'.tmp')
  const fd=fs.openSync(tmp,'wx')
  try{
    try{write(fd)}finally{fs.closeSync(fd)}
    fs.linkSync(tmp,target)
  }finally{fs.unlinkSync(tmp)}
}
