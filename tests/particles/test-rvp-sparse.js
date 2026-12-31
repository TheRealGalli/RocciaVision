// Entirely in memory. Small fixtures straddle a probe batch and the first
// encoded block. No project, temporary files or graphics.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {deflateRawSync} from 'node:zlib'
import {readParticles,readPackInto,visitParticlePack} from '../../engine/particle-pack.js'
import {probeParticlePack} from '../../engine/particle-probes.js'

function pack(storage,n,compressed=true,bad=-1){
 const tag=['raw','exact','compact'].indexOf(storage),width=tag===2?18:48
 const header=Buffer.alloc(48),payload=[]
 header.write(tag?'RVP2':'RVP1')
 header.writeUInt32LE(n,4);header.writeUInt32LE(width,8);header.writeUInt32LE(tag,12)
 for(let start=0;start<n;start+=4096){
   const count=Math.min(4096,n-start),b=Buffer.alloc(count*width)
   for(let j=0;j<count;j++){
     const i=start+j,k=j*width,id=i===1024?0xffffff:i===4096?911:i%7
     if(tag===2){
       b.writeInt16LE(i-512,k);b.writeInt16LE(i===bad?-32768:i,k+2)
       b.writeInt16LE(-2300,k+6);b.writeInt16LE(611,k+8)
       b[k+10]=255;b[k+11]=91;b[k+14]=i%256;b.writeUIntLE(id,k+15,3)
     }else{
       const row=[i===bad?901:i%300,-i%500,-0,1,0,1,0,.5,.75,0,i%9/8,id]
       row.forEach((v,f)=>b.writeFloatLE(v,k+4*f))
     }
   }
   if(!tag){payload.push(b);continue}
   let block=b
   if(compressed){
     const planes=Buffer.alloc(b.length)
     for(let j=0;j<b.length;j++)planes[(j%width)*count+Math.floor(j/width)]=b[j]
     const zipped=deflateRawSync(planes)
     if(zipped.length<b.length)block=zipped
   }
   const size=Buffer.alloc(4)
   size.writeUInt32LE(block.length);payload.push(size,block)
 }
 const data=Buffer.concat(payload),hash=createHash('sha256')
 if(tag)hash.update(header.subarray(0,16))
 hash.update(data).digest().copy(header,16)
 return Buffer.concat([header,data])
}

function memory(data,fn,{size=data.length,cap=Infinity}={}){
 const file=Symbol('synthetic'),saved={}
 let pos=0,opens=0,closed=0,largest=0
 for(const name of ['openSync','fstatSync','readSync','closeSync'])saved[name]=fs[name]
 try{
   fs.openSync=(path,mode)=>{assert.equal(path,file);assert.equal(mode,'r');opens++;return file}
   fs.fstatSync=()=>({isFile:()=>true,size})
   fs.readSync=(fd,b,off,len)=>{
     const n=Math.min(len,cap,data.length-pos)
     largest=Math.max(largest,len)
     data.copy(b,off,pos,pos+n);pos+=n
     return n
   }
   fs.closeSync=()=>{closed++}
   const result=fn(file)
   assert.equal(pos,size)
   return {result,largest}
 }finally{
   Object.assign(fs,saved)
   assert.equal(opens,1);assert.equal(closed,1)
 }
}
const bytes=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
const test=(data,fn,opts)=>memory(data,fn,opts).result
const read=(data,n)=>test(data,f=>readParticles(f,n))
function footprint(data,prefix,limit){
 const buffers=new Set()
 const meta=test(data,f=>visitParticlePack(f,limit,rows=>buffers.add(rows.buffer),prefix))
 buffers.add(meta.rows.buffer)
 return [...buffers].reduce((n,b)=>n+b.byteLength,0)
}
for(const storage of ['raw','exact','compact']){
 const n=4099,data=pack(storage,n),all=read(data)
 const stride=storage==='raw'?8192:4096
 const indices=[4098,1025,0,1023,1024,1024,4096,4095,-1,4099,Number.NaN]
 const ranges=[{firstPart:0xffffff},{firstPart:2,lastPart:5},{firstPart:4,lastPart:7},{firstPart:911}]
 const r=test(data,f=>probeParticlePack(f,1050,indices,true,ranges),{cap:511})
 assert.deepEqual(bytes(r.rows),bytes(all.subarray(0,1050*12)))
 assert.deepEqual([...r.samples.keys()],[0,1023,1024,1025,4095,4096,4098])
 for(const [i,s] of r.samples){
   assert.deepEqual(s.position,[...all.subarray(i*12,i*12+3)])
   assert.equal(s.part,all[i*12+11])
 }
 assert.deepEqual([...r.first],[[2,2],[4,4],[6,6],[0xffffff,1024],[911,4096]])
 const one=test(data,f=>probeParticlePack(f,32,[4096],true,[{firstPart:911}]))
 assert.deepEqual([...one.first],[[911,4096]])
 assert.deepEqual(one.samples.get(4096),r.samples.get(4096))
 assert.deepEqual([...test(data,f=>probeParticlePack(f,32,[],true,[{firstPart:911}],4096)).first],[])
 const short=pack(storage,101)
 assert.deepEqual(bytes(test(short,f=>probeParticlePack(f,4096)).rows),bytes(read(short)))
 assert.equal(footprint(short,4096,4096),101*48)
 assert.equal(footprint(data,32,32),32*48)
 assert.equal(footprint(data,32,n),(1024+32)*48)
 const first=memory(data,f=>readParticles(f,1))
 assert.deepEqual(bytes(first.result),bytes(all.subarray(0,12)))
 if(storage==='raw')assert.equal(first.largest,1<<17)
 const normal=[]
 test(data,f=>visitParticlePack(f,n,(rows,i)=>normal.push([i,rows.length/12])))
 assert.deepEqual(normal,storage==='raw'?[[0,n]]:[[0,4096],[4096,3]])
 const dest=new Float32Array(4097*12+2).fill(-11)
 test(data,f=>readPackInto(f,4097,dest.subarray(1,-1)))
 assert.equal(dest[0],-11);assert.equal(dest.at(-1),-11)
 assert.deepEqual(bytes(dest.subarray(1,-1)),bytes(all.subarray(0,4097*12)))
 for(const compressed of storage==='raw'?[false]:[true,false]){
   const small=pack(storage,1051,compressed)
   const sample=test(small,f=>probeParticlePack(f,32,[1035]))
   assert.deepEqual(sample.samples.get(1035).position,[...all.subarray(1035*12,1035*12+3)])
   assert.deepEqual(bytes(read(small,1)),bytes(first.result))
   const bad=pack(storage,1051,compressed,1031)
   assert.throws(()=>test(bad,f=>probeParticlePack(f,32,[1035])),/invalid position at particle 1031$/)
   assert.deepEqual(bytes(read(bad,1)),bytes(first.result))
 }
 const late=pack(storage,n,true,4097)
 assert.throws(()=>test(late,f=>probeParticlePack(f,32,[4098])),new RegExp('invalid position at particle '+4097%stride+'$'))
 const damaged=Buffer.from(data)
 damaged[damaged.length-1]^=1
 assert.throws(()=>read(damaged,1),/damaged payload/)
 assert.throws(()=>test(data.subarray(0,-1),f=>probeParticlePack(f,32),{size:data.length}),/truncated file/)
 const invalid=Buffer.from(data)
 invalid.writeUInt32LE(99,8)
 assert.throws(()=>read(invalid,1),/unknown format or version/)
 if(storage!=='raw'){
   const malformed=Buffer.from(data)
   malformed.writeUInt32LE(0,48)
   assert.throws(()=>read(malformed,1),/wrong block length/)
 }
 console.log(storage,'probe Float32 bytes',(Math.min(n,stride)+32)*48,'->',footprint(data,32,n))
}
console.log('✓ RVP sparse rows, part spans, byte parity, limits and diagnostics')
