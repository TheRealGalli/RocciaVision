import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {cloud as modelCloud} from '../../engine/cloud.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {sampleSolids, saveCloud} from '../../engine/solids/cloud.js'
import {readParticlePack, readParticles} from '../../engine/particle-pack.js'
import {buildWorld} from '../../engine/solids/geometry.js'

const materials={
  gold:{color:'#Fb8A21',roughness:.2,metalness:.94,emission:.2},
  stone:{color:'#5d94df',roughness:.7,metalness:0,emission:0}
}
const object=(shape,size,extra={})=>({id:shape,shape,size,material:'gold',
  rotation:[0,0,0],center:[0,0,0],round:0,...extra})
const scene=(...objects)=>({schema:'roccia.solids/1',seed:42,objects,materials})
const close=(a,b,tol=2e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
const smooth=object('box',[4,3,2],{id:'bevel',round:.5})
const globe=object('sphere',[2,2,2])
const objects=[
  object('box',[2,1,3]), smooth, globe, object('sphere',[4,2,3],{id:'oval'}),
  object('cylinder',[3,1,2]), object('capsule',[1,3,1]), object('torus',[4,1,4])
]
const assembly=scene(...objects.map((o,i)=>({...o,center:[i*6-18,.5,-2],
  rotation:[23,-127,42],material:i%2?'gold':'stone'})))
const before=structuredClone(assembly)
const rows=sampleSolids(assembly,8192,42)
assert.ok(rows instanceof Float32Array)
assert.equal(rows.length,12*8192)
assert.deepEqual(assembly,before)
assert.deepEqual(rows,sampleSolids(assembly,8192,42))
assert.deepEqual(rows.subarray(0,12*250),sampleSolids(assembly,250,42))
assert.notDeepEqual(rows.subarray(0,12*250),sampleSolids(assembly,250,0))
for(let i=0;i<objects.length;i++) assert.equal(rows[12*i+11],i+1)

// Check both the renderer's hit and the native pack attributes against the
// sample. This catches transforms of normals by translation and axis swaps.
const world=buildWorld(assembly.objects)
for(let j=0;j<rows.length;j+=12) {
  const index=rows[j+11]-1, m=materials[assembly.objects[index].material]
  const n=Array.from(rows.subarray(j+4,j+7))
  close(Math.hypot(...n),1,1e-7)
  const hit=world.hit(n.map((v,k)=>rows[j+k]+v*.01),n.map(v=>-v),1e-6,.02)
  assert.ok(hit,assembly.objects[index].id)
  assert.equal(hit.index,index)
  close(hit.t,.01)
  close(hit.normal.reduce((sum,v,k)=>sum+v*n[k],0),1,1e-5)
  assert.equal(rows[j+3],1)
  assert.equal(rows[j+7],Math.fround(m.metalness))
  for(let k=0;k<3;k++) {
    assert.equal(rows[j+8+k],Math.fround(parseInt(m.color.slice(1+2*k,3+2*k),16)/255))
  }
}

// Reusing the assembly at another pose preserves each row's attachment.
// A quarter turn about Z maps X to Y, Y to -X and leaves Z fixed.
const base=sampleSolids(scene(...objects),500)
const moved=sampleSolids(scene(...objects.map(o=>({...o,rotation:[0,0,90],center:[1,2,3]}))),500)
for(let j=0;j<base.length;j+=12) {
  close(moved[j],1-base[j+1]);close(moved[j+1],2+base[j]);close(moved[j+2],3+base[j+2])
  close(moved[j+4],-base[j+5]);close(moved[j+5],base[j+4]);close(moved[j+6],base[j+6])
  assert.equal(moved[j+11],base[j+11])
}

// The normalized motion snapshot can be passed in without losing row IDs.
const keyframed=normalizeScene({...scene(globe),tracks:[
  {path:'objects.sphere.center',keys:[[0,[0,0,0]],[1,[0,0,2]]],ease:'linear'}
]})
const start=sampleSolids(keyframed,100)
const halfway=sampleSolids(sceneAt(keyframed,.5),100)
for(let j=0;j<start.length;j+=12) {
  close(start[j+2]+1,halfway[j+2])
  assert.deepEqual(start.subarray(j+3,j+12),halfway.subarray(j+3,j+12))
}

// Independently known areas, including the oblate spheroid with radii 2,1,2.
const pi=Math.PI, e=Math.sqrt(.75)
const surfaces=scene(globe,object('box',[1,1,1]),smooth,object('capsule',[2,5,2]),
  object('cylinder',[2,2,2]),object('torus',[6,2,6]),object('sphere',[4,2,4],{id:'flat'}))
const areas=[4*pi,6,22+7*pi,10*pi,6*pi,8*pi*pi,8*pi*(1+.25*Math.atanh(e)/e)]
const sum=areas.reduce((s,v)=>s+v,0)
const cloud=sampleSolids(surfaces,16000,1)
const seen=areas.map(()=>0)
for(let j=11;j<cloud.length;j+=12) seen[cloud[j]-1]++
seen.forEach((v,i)=>close(v/16000,areas[i]/sum,.0006))

// Uniform angles on the tube would put too few points on its outer half.
const ring=sampleSolids(scene(object('torus',[6,2,6])),16000)
let outer=0
for(let j=0;j<ring.length;j+=12) if(Math.hypot(ring[j],ring[j+2])>2) outer++
close(outer/16000,.5+1/(2*pi),.013)
// Distorted sphere: for an oblate spheroid, integrate sqrt(1+3*y^2).
const oblate=sampleSolids(scene(object('sphere',[4,2,4])),16000)
const integral=y=>(y*Math.sqrt(1+3*y*y)+Math.asinh(Math.sqrt(3)*y)/Math.sqrt(3))/2
let belt=0
for(let j=1;j<oblate.length;j+=12) if(Math.abs(oblate[j])<.5) belt++
close(belt/16000,integral(.5)/integral(1),.013)

for(const count of [NaN,99,100.1,1_000_001]) assert.throws(()=>sampleSolids(assembly,count))
for(const seed of [-1,2**32,1.3,'4']) assert.throws(()=>sampleSolids(assembly,100,seed))
assert.throws(()=>sampleSolids(scene(),100))
assert.throws(()=>sampleSolids(scene(globe,globe),100),/duplicate/)
assert.throws(()=>sampleSolids(scene({...globe,center:[899.00001,0,0]}),100),/exceeds/)
assert.throws(()=>sampleSolids(scene({...globe,material:'__proto__'}),100),/material/)
assert.throws(()=>sampleSolids(scene({...globe,shape:'unknown'}),100),/shape/)
assert.throws(()=>sampleSolids(scene({...globe,rotation:[0,0,NaN]}),100),/transform/)
assert.throws(()=>sampleSolids(scene(object('capsule',[2,1,2])),100),/capsule/)
assert.throws(()=>sampleSolids(scene(object('torus',[2,1,2])),100),/torus/)
assert.throws(()=>sampleSolids(scene({...smooth,round:2}),100),/bevel/)

const tmp=fs.mkdtempSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'.cloud-test-'))
try {
  const file=path.join(tmp,'assembly.rvp')
  for(const name of ['relative.rvp',tmp+'/../escape.rvp',tmp+'/model.json']) {
    await assert.rejects(saveCloud(assembly,8192,name),/absolute/)
  }
  const meta=await saveCloud(assembly,8192,file)
  assert.equal(meta.count,8192)
  assert.equal(meta.parts,objects.length)
  assert.deepEqual(meta.partIds,objects.map(o=>o.id))
  assert.equal(meta.file,'assembly.rvp')
  assert.equal(meta.format,'rvp-2')
  assert.equal(meta.storage,'exact')
  assert.equal(meta.bytes,fs.statSync(file).size)
  assert.deepEqual(readParticlePack(file).rows,rows)
  assert.deepEqual(await modelCloud(meta.file,8192,{base:tmp,cache:false}),rows)
  await assert.rejects(saveCloud(assembly,100,file),/already exists/)
  assert.deepEqual(readParticles(file,200),rows.subarray(0,200*12))
  assert.deepEqual(fs.readdirSync(tmp),['assembly.rvp'])
} finally { fs.rmSync(tmp,{recursive:true,force:true}) }
