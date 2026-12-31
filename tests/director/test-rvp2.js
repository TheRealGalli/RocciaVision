import {reduceCloud} from '../../engine/bozza.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {particleStorage} from '../../engine/particle-storage.js'
import {readParticlePack,readParticles,packHeader,readPackInto,writeParticleRows,bakeParticles} from '../../engine/particle-pack.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {importParticles} from '../../engine/particle-import.js'
import {visionDir} from '../../engine/shared.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {particles,particleCatalog} from '../../engine/particles.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rvp2-')),root=path.join(home,'project')
const p=f=>path.join(root,f)
try{
 fs.mkdirSync(p('assets'),{recursive:true})
 const n=10583,file='assets/arch.rvp'
 const a=new Float32Array(12*n)
 for(let i=0;i<n;i++){
  const t=2*Math.PI*i/n
  const phi=t*29,z=Math.sin(phi),c=Math.cos(phi)
  a.set([900*Math.sin(t),450*c,450*z,.743,c*Math.sin(t),c*Math.cos(t),z,.82,.04,.32,.94,i%7?23:0xffffff],i*12)
 }
 a.set([-900,0,900,1,0,0,-1,0,0,1,1,0])
 writeParticleRows(root,file,a)
 const measure=particleStorage(root,{file})
 assert.equal(measure.written,false)
 assert.deepEqual(fs.readdirSync(p('assets')),['arch.rvp'])
 for(const storage of ['exact','compact']){
  const saved=particleStorage(root,{file,name:storage,storage}),q=p(saved.file)
  assert.equal(saved.bytes,measure.sizes[storage])
  assert.equal(saved.bytes,fs.statSync(q).size)
  assert.equal(packHeader(q).count,n)
  assert.equal(saved.format,'rvp-2')
  assert.ok(saved.bytes<n*48)
  const b=readParticles(q)
  if(storage==='exact')assert.deepEqual(Buffer.from(a.buffer),Buffer.from(b.buffer))
  let err=0,angle=0
  for(let i=0;i<n*12;i+=12){
   err=Math.max(err,Math.hypot(...[0,1,2].map(k=>a[i+k]-b[i+k])))
   const dot=[4,5,6].reduce((s,k)=>s+a[i+k]*b[i+k],0)
   const len=x=>Math.hypot(x[i+4],x[i+5],x[i+6])
   angle=Math.max(angle,Math.acos(Math.min(1,dot/(len(a)*len(b)))))
   assert.equal(a[i+11],b[i+11])
   for(const k of [3,7,8,9,10])assert.ok(Math.abs(a[i+k]-b[i+k])<=saved.attributeErrorLimit)
  }
  assert.ok(err<=saved.positionErrorLimit&&angle<.00008)
  for(const size of [1,100,4095,4096,4097,8201,n]){
   const rows=new Float32Array(size*12)
   readPackInto(q,size,(block,offset)=>rows.set(block,offset*12))
   assert.deepEqual(rows,b.slice(0,size*12))
   const guard=new Float32Array(rows.length+14).fill(-1)
   readPackInto(q,size,guard.subarray(7,-7))
   assert.deepEqual(guard.subarray(7,-7),rows)
   assert.equal(guard.at(-7),-1)
   assert.equal(readParticlePack(q,size).count,n)
  }
  assert.throws(()=>particleStorage(root,{file,name:storage,storage}),/already exists/)
  const bytes=fs.readFileSync(q)
  bytes[bytes.length-1]^=1
  fs.writeFileSync(p('assets/bad.rvp'),bytes)
  assert.throws(()=>readParticles(p('assets/bad.rvp'),1),/damaged/)
  fs.writeFileSync(p('assets/bad.rvp'),bytes.subarray(0,55))
  assert.throws(()=>readParticles(p('assets/bad.rvp')),/length|truncated/)
  console.log({storage,bytes:saved.bytes,raw:a.byteLength+48,err,angle})
 }
 assert.throws(()=>particleStorage(root,{file,count:n+1}),/count/)
 const source=await importParticles(root,path.join(visionDir(),'examples/models/corona.glb'),{count:65536})
 const m=particleStorage(root,{file:source.file})
 console.log('corona',m.sizes)
 assert.ok(m.sizes.compact<m.sizes.raw*.4&&m.sizes.exact<m.sizes.raw)
 const opts={file:source.file,count:4096,storage:'exact'}
 const dry=reduceCloud(root,opts),lod=reduceCloud(root,{...opts,saveAs:'reduced'})
 assert.equal(dry.bytes,lod.bytes)
 assert.equal(packHeader(p(lod.saved)).count,4096)
 assert.equal(packHeader(p(lod.saved)).storage,'exact')
 assert.throws(()=>reduceCloud(root,{...opts,format:'ply'}),/only/)
 const exact=particleStorage(root,{file:source.file,storage:'exact',name:'corona-exact'})
 const light=await particles(home,root,{name:'corona-light',source:source.file,count:65536,storage:'compact'})
 assert.equal(light.format,'rvp-2')
 assert.ok(particleCatalog(home,{kind:'camera'}).camera.orbit)
 const config=f=>compileParticleVideo(home,root,{video:{size:[384,480],duration:2,fps:24},shots:[{source:f,count:65536,effect:'still',camera:'orbit'}]})
 await withHeavyJob('rvp2-test',async()=>{
  const results=[]
  for(const f of [source.file,exact.file,light.file]){
   const {data,report}=await config(f)
   assert.equal(report.packs[f],65536)
   const stage=await openVideo(data,root)
   try{results.push(Buffer.from((await stage.frame(.75)).data()))}finally{await stage.free()}
  }
  assert.ok(results[0].equals(results[1]))
  let total=0
  for(let i=0;i<results[0].length;i++)total+=Math.abs(results[0][i]-results[2][i])
  const mae=total/results[0].length
  assert.ok(mae<1.5)
  console.log('GPU exact identical, compact MAE',mae)
 })
}finally{closeChip();fs.rmSync(home,{recursive:true,force:true})}
