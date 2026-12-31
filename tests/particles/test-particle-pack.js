import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {writeGlb} from '../../engine/glb.js'
import {cloud} from '../../engine/cloud.js'
import {bakeParticles,readParticles,readPackInto} from '../../engine/particle-pack.js'
import model from '../../engine/core/worlds/model.js'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'vision-rvp-'))
const base=path.join(root,'p'),file='assets/body.rvp',out=path.join(base,file)
fs.mkdirSync(base)
try{
  const body={objects:[
    {shape:'box',size:[.8,.5,.5],at:[-.6,0,0],material:{color:'#ff0000',metal:1}},
    {shape:'sphere',r:.4,at:[.6,0,0],material:{color:'#00ff00',metal:0}}
  ]}
  const options={base,file,count:2000}
  const info=await bakeParticles(body,options)
  assert.equal(info.file,file)
  assert.equal(info.format,'rvp-1')
  assert.equal(info.parts,2)
  assert.equal(info.bytes,fs.statSync(out).size)
  assert.equal(info.count,2000)
  assert.ok(info.bounds.min[0]<-440&&info.bounds.max[0]>440)
  const full=readParticles(out)
  assert.equal(full.length,2000*12)
  const guarded=new Float32Array(200*12+16).fill(-7)
  const rows=guarded.subarray(8,-8)
  readPackInto(out,200,rows)
  assert.deepEqual(rows,full.subarray(0,200*12))
  assert(guarded.subarray(0,8).every(v=>v===-7)&&guarded.subarray(-8).every(v=>v===-7))
  assert.throws(()=>readPackInto(out,199,rows),/destination/)
  assert.throws(()=>readPackInto(out,2001,()=>{}),/counts/)
  assert.deepEqual(readParticles(out,200),full.slice(0,200*12))
  assert.deepEqual(await cloud(file,65536,{base}),full)
  assert.deepEqual(await cloud({scene:file},200,{base}),full.slice(0,200*12))
  const data=await model.data({set:{scene:file},build:{cloud:(s,n)=>cloud(s,n,{base})}})
  assert.equal(data[0],2000)
  assert.deepEqual(data.slice(4),full)
  for(let i=0;i<full.length;i+=12){
    const red=full[i]<0
    assert.equal(full[i+11],red?0:1)
    assert.equal(full[i+7],red?1:0)
    assert.ok(full[i+(red?8:9)]>.98)
    assert.ok(full[i+(red?9:8)]<.01)
  }

  // A non-uniformly scaled GLB must keep its normals perpendicular to its skin.
  const a=Math.SQRT1_2
  const glb=writeGlb({
    nodes:[{mesh:0,s:[2,1,1],t:[0,0,0],parent:-1}],
    materials:[{name:'blue',color:[0,0,1,1],metal:.5}],
    meshes:[{name:'plane',prims:[{pos:new Float32Array([0,0,0,1,0,1,0,1,0]),
      nor:new Float32Array([-a,0,a,-a,0,a,-a,0,a]),tri:[0,1,2],material:0}]}]
  })
  fs.writeFileSync(path.join(base,'test.glb'),glb)
  await bakeParticles('test.glb',{base,file:'test.rvp',count:128})
  assert.deepEqual(await cloud('test.glb',128,{base,cache:false}),readParticles(path.join(base,'test.rvp')))
  fs.unlinkSync(path.join(base,'test.glb'))
  const tri=await cloud('test.rvp',512,{base})
  assert.equal(tri.length,128*12)
  for(let i=0;i<tri.length;i+=12){
    assert.ok(Math.abs(tri[i+4]*2+tri[i+6])<1e-5)
    assert.equal(tri[i+7],.5)
    assert.equal(tri[i+10],1)
  }

  const bytes=fs.readFileSync(out)
  await assert.rejects(bakeParticles(body,options),/already exists/)
  assert.deepEqual(fs.readFileSync(out),bytes)
  for(const count of [NaN,10,100.5,2_000_001])await assert.rejects(bakeParticles(body,{...options,count}),/count/)
  await assert.rejects(bakeParticles(body,{...options,time:-1}),/time/)
  await assert.rejects(bakeParticles(body,{base,file:'../bad.rvp'}),/project-relative/)
  if(process.platform!=='win32'){
    fs.symlinkSync(root,path.join(base,'away'))
    await assert.rejects(bakeParticles(body,{base,file:'away/new/bad.rvp'}),/outside/)
    assert.equal(fs.existsSync(path.join(root,'new')),false)
  }

  // Reject partial writes and version mismatches before trusting a particle count.
  const corrupt=(b,re)=>{
    fs.writeFileSync(out,b)
    assert.throws(()=>readParticles(out,1),re)
  }
  corrupt(bytes.subarray(0,100),/length/)
  const bad=Buffer.from(bytes)
  bad[3]=50
  corrupt(bad,/version/)
  bytes[bytes.length-1]^=1
  corrupt(bytes,/damaged/)
  assert.throws(()=>readPackInto(out,200,rows),/damaged/)
  assert.throws(()=>readPackInto(out,200,()=>{}),/damaged/)
  bytes.writeFloatLE(NaN,48)
  createHash('sha256').update(bytes.subarray(48)).digest().copy(bytes,16)
  corrupt(bytes,/position/)
  assert.throws(()=>readPackInto(out,200,rows),/position/)
  console.log('✓ RVP model, colour, normals, parts, stable IDs, GLB, LODs, bounds, integrity and safe writes')
}finally{fs.rmSync(root,{recursive:true,force:true})}
