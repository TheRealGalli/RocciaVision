import assert from 'node:assert/strict'
import {textCloud} from '../../engine/particle-text.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {cloud} from '../../engine/cloud.js'
import {bakeParticles} from '../../engine/particle-pack.js'

const spec={text:'ROCCIA',depth:60,color:'#80ff20',metal:.4}
const points=textCloud(spec,16384)
assert(points instanceof Float32Array)
assert.equal(points.length,12*16384)
assert.deepEqual(points.subarray(0,12*1024),textCloud(spec,1024))
assert.deepEqual(await cloud({scene:spec},1024),points.subarray(0,12*1024))
assert.deepEqual(await cloud(spec,256),points.subarray(0,12*256))
const base=fs.mkdtempSync(path.join(os.tmpdir(),'vision-test-text3d-'))
try{
  const file='assets/letter.rvp'
  const meta=await bakeParticles(spec,{base,file,count:1024})
  assert.equal(meta.parts,6)
  assert.deepEqual(await cloud(file,1024,{base}),points.subarray(0,12*1024))
}finally{fs.rmSync(base,{recursive:true,force:true})}
const parts=new Set()
let front=0,back=0,side=0,left=450,right=-450
for(let k=0;k<points.length;k+=12){
  const [x,y,z,light,nx,ny,nz,metal,r,g,b,id]=points.subarray(k,k+12)
  assert(Math.abs(x)<=450&&Math.abs(y)<=450&&Math.abs(z)<=30)
  left=Math.min(left,x);right=Math.max(right,x)
  assert(light>=0&&light<=1)
  assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6)
  assert.equal(metal,Math.fround(.4))
  assert.equal(r,Math.fround(128/255));assert.equal(g,1);assert.equal(b,Math.fround(32/255))
  parts.add(id)
  if(nz===1){assert.equal(z,30);front++}
  else if(nz===-1){assert.equal(z,-30);back++}
  else {assert.equal(nz,0);side++}
}
assert.deepEqual([...parts].sort(),[0,1,2,3,4,5])
assert(left<-445&&right>445)
assert(front>3000&&back>3000&&side>1000)

// A hole stays empty on both caps, and its side normals point into the void.
const ring=textCloud({text:'O',depth:120,font:'manrope'},8192)
let inner=0,outer=0
for(let k=0;k<ring.length;k+=12){
  const [x,y,,,nx,ny,nz]=ring.subarray(k,k+7)
  const radius=Math.hypot(x,y)
  assert(radius>220)
  if(nz===0&&Math.abs(y)<70){
    if(radius<360&&nx*x+ny*y<0)inner++
    if(radius>365&&nx*x+ny*y>0)outer++
  }
}
assert(inner>50&&outer>50)

// Normalised text shares geometry. In world coordinates line one is above two.
const flat={text:'È\nR',font:'mono',depth:0}
const two=textCloud(flat,512)
assert.deepEqual(two,textCloud({...flat,text:'E\u0300\r\nR'},512))
for(let k=0;k<two.length;k+=12){
  assert.equal(two[k+2],0)
  assert.equal(two[k+6],1)
  assert(two[k+11]===0?two[k+1]>0:two[k+1]<0)
}
for(const text of ['',null,'    ','a\tb','a'.repeat(65),'1\n2\n3\n4\n5','\u200b']){
  assert.throws(()=>textCloud({text},100),/particle text/)
}
for(const q of [{font:'../bad'},{depth:-1},{depth:901},{depth:NaN},{metal:2},{color:'red'},{spacing:Infinity}]){
  assert.throws(()=>textCloud({...spec,...q},100),/particle text/)
}
for(const n of [99,100.5,NaN,2000001])assert.throws(()=>textCloud(spec,n),/count/)
console.log('✓ Particle text: stable glyphs, caps, hollow walls, normals, accents, colours and limits')
