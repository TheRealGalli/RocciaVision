import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {cloud} from '../../engine/cloud.js'
import {particles,inspectPack} from '../../engine/particles.js'
import {readParticles} from '../../engine/particle-pack.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {rigidSource} from '../../engine/rigid-source.js'

const near=(a,b)=>assert(Math.abs(a-b)<.00004,a+' != '+b)
const turn=[0,0,1,1] // 90° about Z, deliberately not normalized
const sample=[
 {firstPart:90,position:[1,2,-1],rotation:turn,size:[2,4,1],color:'#00ff80'},
 {firstPart:0,position:[-2,0,1],radius:1,color:[1,0,0]},
 {firstPart:0xffffff,position:[0,-2,-1],rotation:turn,radius:.5,axis:[2,0,0],length:4}
]
const source=rigidSource(sample,{units:50,origin:[80,20,-90]})
const rows=await cloud(source,32768)
assert.deepEqual(rows.slice(0,1200),await cloud({scene:JSON.parse(JSON.stringify(source))},100))
const counts=[0,0,0],faceCounts=[0,0,0],areas=[28,4*Math.PI,4*Math.PI]
let caps=0
for(let j=0;j<rows.length;j+=12){
 const [x,y,z,,nx,ny,nz,,r,g,b,id]=rows.subarray(j,j+12)
 near(Math.hypot(nx,ny,nz),1)
 if(id===90){
   counts[0]++
   near(r,0);near(g,1);near(b,128/255)
   const d=[x-130,y-120,z+140],h=[100,50,25],normal=[nx,ny,nz]
   const axis=normal.findIndex(v=>Math.abs(v)>.999)
   assert(axis>=0)
   faceCounts[axis]++
   near(d[axis],h[axis]*normal[axis])
   for(let k=0;k<3;k++)assert(Math.abs(d[k])<=h[k]+.00004)
 }else if(id===0){
   counts[1]++
   assert.deepEqual([r,g,b],[1,0,0])
   near(x+20,nx*50);near(y-20,ny*50);near(z+40,nz*50)
 }else{
   assert.equal(id,0xffffff)
   counts[2]++
   const along=Math.min(75,Math.max(-75,y+80))
   if(Math.abs(y+80)>75)caps++
   near(x-80,nx*25);near(y+80-along,ny*25);near(z+140,nz*25)
 }
}
for(let i=0;i<3;i++){
 assert(Math.abs(counts[i]/32768-areas[i]/(28+8*Math.PI))<.001)
 assert(Math.abs(faceCounts[i]/counts[0]-[4,8,16][i]/28)<.003)
}
assert(Math.abs(caps/counts[2]-.25)<.003)

// Tiny pieces still have stable IDs at the smallest allowed count.
const pieces=Array.from({length:32},(_,i)=>({firstPart:i+5,position:[(i-16)*4,0,0],size:[4,4,i?4:.001]}))
const broken=rigidSource(pieces),preview=await cloud(broken,100)
assert.deepEqual(pieces.map(p=>p.firstPart),pieces.map((_,i)=>preview[12*i+11]))
const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-rigid-'))
try{
 const {file}=await particles(home,home,{source:broken,name:'pieces',count:100,storage:'exact'})
 assert.deepEqual(readParticles(path.join(home,file)),preview)
 assert.equal(inspectPack(home,file,{limit:32}).parts.length,32)
 const {data}=await compileParticleVideo(home,home,{video:{duration:1,fps:24,size:[256,256]},
   shots:[{source:broken,effect:'still',camera:'locked',count:100}]})
 assert.deepEqual(data.acts[0].set.scene,broken)
}finally{fs.rmSync(home,{recursive:true,force:true})}
for(const bad of [{rotation:[0,0,0,0]},{size:[2,-1,1]},{radius:1},{color:'#ggffff'},{firstPart:-1},{position:[899,0,0]}])
 assert.throws(()=>rigidSource([{...sample[0],...bad}]),/rigidBodies/)
assert.throws(()=>rigidSource([sample[0],sample[0]]),/unique/)
assert.throws(()=>rigidSource([sample[0]],{units:0}),/units/)
assert.throws(()=>rigidSource([{...sample[2],length:.2}]),/length/)
await assert.rejects(cloud({...source,strokes:[]},100),/separate layers/)
await assert.rejects(cloud({rigidBodies:[{...sample[0],typo:true}]},100),/property/)
console.log('Rigid surfaces OK · oriented boxes, spheres, capsules, area, stable prefixes, 32 parts, exact RVP and video')
