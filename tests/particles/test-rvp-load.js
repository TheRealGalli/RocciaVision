// Synthetic only. Check both RVP2 block layouts, retained prefixes and streaming conversion.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {readParticlePack,readParticles,readPackInto,visitParticlePack,writeParticleRows} from '../../engine/particle-pack.js'
import {particleStorage} from '../../engine/particle-storage.js'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'vision-load-'))
const abs=name=>path.join(root,name)
const binary=name=>fs.readFileSync(abs(name))
const pack=opts=>particleStorage(root,opts)
const n=16385,rows=new Float32Array(n*12),ids=new Set()
for(let i=0;i<n;i++){
 const id=i<8?[0,31,32,4095,4096,0xffffff,0x800000,0][i]:((i%9011)*65537)&0xffffff
 ids.add(id)
 rows.set([i%900,-(i%811),i%13,.875,0,0,i%5?1:-1,.25,.5,.75,1,id],12*i)
}
// Explicit raw fallback blocks (the compressor usually chooses byte planes).
function fallback(file,compact){
 const size=compact?18:48,b=Buffer.alloc(48+4+size*101)
 b.write('RVP2');b.writeUInt32LE(101,4);b.writeUInt32LE(size,8)
 b.writeUInt32LE(compact?2:1,12);b.writeUInt32LE(size*101,48)
 for(let i=0,j=52;i<101;i++,j+=size){
   if(compact){
     b.writeInt16LE(32767,j);b[j+10]=255;b.writeUIntLE(i,j+15,3)
   }else{
     b.writeFloatLE(900,j);b.writeFloatLE(1,j+12);b.writeFloatLE(1,j+24);b.writeFloatLE(i,j+44)
   }
 }
 createHash('sha256').update(b.subarray(0,16)).update(b.subarray(48)).digest().copy(b,16)
 fs.writeFileSync(abs(file),b)
 for(const count of [1,100,101]){
   const decoded=readParticles(abs(file),count)
   for(let i=0;i<count;i++)assert.deepEqual([...decoded.subarray(12*i,12*i+12)],[900,0,0,1,0,0,1,0,0,0,0,i])
 }
}

try{
 const modes=['raw','exact','compact']
 for(const mode of modes){
   const file='assets/'+mode+'.rvp',src=abs(file)
   const written=writeParticleRows(root,file,rows,{storage:mode})
   assert.equal(written.parts,ids.size)
   const full=readParticlePack(src)
   assert.equal(full.parts,ids.size)
   if(mode!=='compact')assert.deepEqual(full.rows,rows)
   for(const count of [1,31,4095,4096,4097,8191,8192,8193,n-1,n]){
     const expected=full.rows.subarray(0,count*12)
     const guard=new Float32Array(count*12+6).fill(-11)
     readPackInto(src,count,guard.subarray(3,-3))
     assert.deepEqual(guard.subarray(3,-3),expected)
     assert(guard.subarray(0,3).every(x=>x===-11)&&guard.subarray(-3).every(x=>x===-11))
     let seen=0,buffer
     const meta=visitParticlePack(src,count,(block,i)=>{
       assert.equal(i,seen)
       buffer??=block.buffer
       assert.equal(block.buffer,buffer)
       assert(buffer.byteLength<=(mode==='raw'?8192:4096)*48)
       assert.deepEqual(block,expected.subarray(i*12,i*12+block.length))
       seen+=block.length/12
     })
     assert.equal(seen,count)
     assert.equal(meta.count,n)
   }
   for(const count of [8193,n]){
     const ref=readParticlePack(src,count)
     const dry=pack({file,count})
     assert.equal(dry.parts,ref.parts)
     for(const storage of modes){
       const name=mode+'-'+storage+'-'+count
       const result=pack({file,name,count,storage})
       assert.equal(result.bytes,dry.sizes[storage])
       assert.equal(result.parts,ref.parts)
       assert.deepEqual(result.bounds,ref.bounds)
       const expected=writeParticleRows(root,'assets/ref-'+name+'.rvp',ref.rows,{storage})
       assert(binary(result.file).equals(binary(expected.file)))
       assert.throws(()=>pack({file,name,storage}),/already exists/)
     }
   }
   const before=fs.readdirSync(abs('assets'))
   const damaged=binary(file)
   damaged[damaged.length-1]^=1
   fs.writeFileSync(src,damaged)
   assert.throws(()=>pack({file,count:100}),/damaged/)
   assert.throws(()=>pack({file,count:100,name:'incomplete'}),/damaged/)
   assert.deepEqual(fs.readdirSync(abs('assets')),before)
 }
 fallback('flat.rvp',false)
 fallback('packed.rvp',true)
 const bad='assets/invalid.rvp'
 writeParticleRows(root,bad,rows)
 const b=binary(bad)
 b.writeFloatLE(NaN,48+8192*48+40)
 createHash('sha256').update(b.subarray(48)).digest().copy(b,16)
 fs.writeFileSync(abs(bad),b)
 assert.throws(()=>pack({file:bad,name:'invalid-output'}),/colour at particle 8192/)
 assert(!fs.existsSync(abs('assets/invalid-output.rvp')))
 console.log('✓ RVP prefixes, fallback blocks, sparse IDs, streamed size/bytes, failed conversion cleanup')
}finally{fs.rmSync(root,{recursive:true,force:true})}
