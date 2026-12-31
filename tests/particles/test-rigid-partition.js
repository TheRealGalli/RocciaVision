import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {readParticlePack,writeParticleRows} from '../../engine/particle-pack.js'
import {partitionRigid} from '../../engine/rigid-partition.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'rvp-partition-')),base=path.join(root,'work')
fs.mkdirSync(base)
const pose={position:[2,3,1],rotation:[0,0,1,1],size:[4,6,2]}
const cut={grid:[2,3,2],firstPart:40}
const spec={...pose,...cut,units:50,origin:[0,-5,25],part:7}
const world=createBreakWorld({bodies:[pose]},{...cut,body:0,energy:.1})
const points=new Float32Array(132*12)
for(let i=0;i<132;i++){
 const cell=i%12,edge=i>=12
 const x=(cell%2?1:-1)*(edge?2:1),y=(Math.floor(cell/2)%3-1)*(edge?3:2),z=(cell<6?-1:1)*(edge?1:.5)
 // A quarter turn about Z maps (x,y,z) to (-y,x,z).
 const p=[100-50*y,145+50*x,75+50*z]
 if(!edge){
   const b=world.fragments[cell]
   assert.equal(b.firstPart,40+cell)
   b.position.forEach((v,k)=>assert(Math.abs(spec.origin[k]+50*v-p[k])<1e-8))
 }
 points.set([...(i<120?p:[-800,-800,0]),.8,0,1,0,.2,i/132,.1,.2,i<120?7:4],12*i)
}
try{
 for(const storage of ['raw','compact','exact']){
   const file='assets/source-'+storage+'.rvp',name='split-'+storage
   writeParticleRows(base,file,points,{storage})
   const input=path.join(base,file),before=fs.readFileSync(input)
   const {rows}=readParticlePack(input)
   const result=await partitionRigid(base,{...spec,file,name})
   assert.equal(result.file,'assets/'+name+'.rvp')
   assert.equal(result.count,132)
   assert.equal(result.selected,120)
   assert.equal(result.parts,13)
   assert.equal(result.minCount,12)
   assert.equal(result.lastPart,51)
   assert.deepEqual(result.counts,Array(12).fill(10))
   assert.equal(result.notes.length,Number(storage==='compact'))
   const target=path.join(base,result.file),saved=fs.readFileSync(target)
   const out=readParticlePack(target)
   assert.equal(out.storage,'exact')
   for(let i=0;i<120;i++)rows[12*i+11]=40+i%12
   assert.deepEqual(out.rows,rows)
   await assert.rejects(partitionRigid(base,{...spec,file,name}),/already exists/)
   await assert.rejects(partitionRigid(base,{...spec,file,name:'source-'+storage}),/already exists/)
   assert.deepEqual(fs.readFileSync(target),saved)
   assert.deepEqual(fs.readFileSync(input),before)
 }
 // The two internal planes are at local X = -1 and +1. Both planes
 // label their positive-side cell, including after a quarter-turn.
 const originalPath='assets/source-raw.rvp'
 const exactBefore=fs.readFileSync(path.join(base,originalPath))
 const alternate={...spec,grid:undefined,cuts:[[.25,.75],[],[]],file:originalPath,name:'unequal'}
 const unequal=await partitionRigid(base,alternate)
 assert.deepEqual(unequal.counts,[54,6,60])
 const decoded=readParticlePack(path.join(base,originalPath)).rows
 for(let i=0;i<120;i++)decoded[12*i+11]=i%2?42:i<12?41:40
 assert.deepEqual(readParticlePack(path.join(base,unequal.file)).rows,decoded)
 assert.deepEqual(fs.readFileSync(path.join(base,originalPath)),exactBefore)
 await assert.rejects(partitionRigid(base,{...alternate,grid:[2,1,1]}),/exactly one/)
 await assert.rejects(partitionRigid(base,{...alternate,cuts:[[.1,.2],[],[]]}),/empty cell/)
 const args={...spec,file:'assets/source-raw.rvp',name:'invalid'}
 const list=()=>fs.readdirSync(path.join(base,'assets')).sort()
 const before=list()
 for(const [changes,why] of [
   [{position:[3,3,1]},/outside/],[{rotation:[0,0,0,0]},/rotation/],[{rotation:[0,0,0,1]},/outside/],
   [{units:0},/units/],[{units:1000},/outside/],[{origin:[0,0,NaN]},/origin/],[{part:600},/no points/],
   [{size:[4,6]},/size/],[{grid:[2,5,2]},/empty cell/],[{grid:[2,8,3]},/2\.\.32/],
   [{grid:[2,2,1.5]},/grid/],[{firstPart:3},/already belongs/],[{firstPart:0xffffff},/firstPart/],
   [{name:'../out'},/name/],[{file:'assets/../source.rvp'},/assets/],[{file:'/out.rvp'},/assets/],
   [{count:1},/unknown field/]
 ])await assert.rejects(partitionRigid(base,{...args,...changes}),why)
 assert.deepEqual(list(),before)
 // No source read outside the project, even through a local alias.
 fs.symlinkSync(root,path.join(base,'assets','other'),'dir')
 fs.copyFileSync(path.join(base,args.file),path.join(root,'copy.rvp'))
 await assert.rejects(partitionRigid(base,{...args,file:'assets/other/copy.rvp'}),/outside/)
 assert(!fs.existsSync(path.join(base,'assets','invalid.rvp')))

 // Default frame, points on internal and outer faces, and reuse of the
 // selected part ID. The last fragment appears only at row 99.
 const simple=new Float32Array(1200)
 for(let i=0;i<100;i++)simple.set([i===99?1:i===98?0:-1,i===99?1:-1,0,1,1,0,0,.2,.3,.4,.5,0],i*12)
 const file='assets/simple.rvp'
 simple[12*97+1]=0
 writeParticleRows(base,file,simple)
 const report=await partitionRigid(base,{file,name:'faces',part:0,position:[0,0,0],size:[2,2,2],grid:[2,2,1]})
 assert.equal(report.minCount,100)
 assert.deepEqual(report.counts,[97,1,1,1])
 assert.equal(report.firstPart,0)
 const damaged=fs.readFileSync(path.join(base,file))
 damaged[48]^=1
 fs.writeFileSync(path.join(base,'assets','damaged.rvp'),damaged)
 await assert.rejects(partitionRigid(base,{...args,file:'assets/damaged.rvp'}),/damaged/)
 assert(!fs.existsSync(path.join(base,'assets','invalid.rvp')))
}finally{fs.rmSync(root,{recursive:true,force:true})}
console.log('Rigid partition OK · rest frame, fragment order, preserved rows, boundaries and exclusive writes')
