import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {prepareCreature} from '../../engine/line-creature.js'
import {strokeCloud} from '../../engine/stroke-cloud.js'
import {compileParticleMotion,writeParticleMotion,motionRows,MAX_JOINTS} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'
import {fn} from '../../engine/formula.js'
import {particles,particleCatalog,inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {visionPreview} from '../../engine/vision-preview.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {closeChip} from '../../engine/video.js'

const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const recipe=creature=>({source:{creature},count:16384})
const other={source:{figure:{}}}
assert.equal(prepareCreature(other),other)
for(const spec of [null,[],{kind:'bird'},{height:1},{width:0},{at:[1,2]},{tentacles:11},{tentacles:3.1},
 {period:0},{phase:''},{pulse:[]},{color:'#fff'},{accent:null},{other:0}])
 assert.throws(()=>prepareCreature(recipe(spec)),/creature/)
assert.throws(()=>prepareCreature({...recipe({}),set:{motion:[]}}),/creature/)
assert.throws(()=>prepareCreature({source:{creature:{},strokes:[]}}),/creature/)
let gap=0,stretch=0,volume=0,poses=0
for(let n=3;n<=10;n++){
 const input=recipe({at:[123.3,-60.25,92.01],tentacles:n,pulse:'kick',period:2})
 const saved=structuredClone(input)
 const shot=prepareCreature(input)
 assert.deepEqual(input,saved)
 const {strokes}=shot.source
 const joints=compileParticleMotion(shot.set.motion)
 assert.ok(joints.length<=MAX_JOINTS)
 const prefix=strokeCloud(shot.source,100)
 assert.deepEqual(prefix,strokeCloud(shot.source,2048).slice(0,prefix.length))
 assert.deepEqual(new Set(prefix.filter((_,k)=>k%12===11)),new Set(joints.map(j=>j.first)))
 const table=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 const formulas=new Map()
 const pose=(beat,kick)=>{
   writeParticleMotion(table,34,joints,x=>{
     if(typeof x==='number')return x
     if(!formulas.has(x))formulas.set(x,fn(x,['beat','kick']))
     return formulas.get(x)(beat,kick)
   })
   const start=table[NR][1]
   const rows=id=>table.slice(start+4*id+1,start+4*id+4)
   const transform=(id,p)=>rows(id).map(r=>r[3]+r[0]*p[0]+r[1]*p[1]+r[2]*p[2])
   const [a,b,c]=rows(1)
   const det=a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0])
   volume=Math.max(volume,Math.abs(det-1))
   for(const {first:id,parentId,pivot} of joints.slice(2)){
     const parent=parentId===0?1:parentId
     const start=transform(id,pivot)
     gap=Math.max(gap,distance(start,transform(parent,pivot)))
     const p=strokes.find(s=>s.part===id).points
     const end=p.at(-1)
     stretch=Math.max(stretch,Math.abs(distance(start,transform(id,end))-distance(pivot,end)))
   }
   poses++
   return [Math.hypot(a[0],b[0],c[0]),transform(2,joints[3].pivot)]
 }
 for(let i=-48;i<=240;i++)pose(i/48,.5+.5*Math.sin(i/8))
 const [wide,q]=pose(1,0),[narrow,r]=pose(1,1)
 assert.ok(narrow<wide&&distance(q,r)>1)
 assert.ok(distance(q,pose(5,0)[1])<1e-8)
}
assert.ok(gap<1e-7&&stretch<1e-8&&volume<1e-10)
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-creature-'))
try{
 const base=path.join(home,'study')
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const input=recipe({height:660,pulse:'kick'})
 const video={duration:3,size:[320,400],fps:24,hold:0,music:{bpm:120,timing:{hits:{kick:[0,1,2]}}}}
 const made=await particles(home,base,{...input,storage:'exact',name:'bell'})
 assert.equal(inspectPack(base,made.file).totalParts,32)
 assert.equal(particleCatalog(home,{kind:'material',query:'line'}).material.line.set.twoSided,1)
 assert.equal(made.partsByName.arm6_5,31)
 const direct=shots=>compileParticleVideo(home,base,{video,shots,direction:'cinema'})
 const {data}=await direct([input,{...made.shot,from:1.5,travel:{cut:true}}])
 assert.deepEqual(data.acts[0].set.motion,data.acts[1].set.motion)
 assert.equal(data.acts[0].set.own,1)
 const layered=await direct([{source:{street:{blocks:2}},layers:[{source:input.source}]}])
 assert.equal(layered.data.acts[0].world[1].set.motion.length,32)
 if(!process.env.VISION_RIG_CPU_ONLY)await withHeavyJob('line creature',async()=>{
   try{
     const p=await visionPreview(base,{recipe:{video,shots:[made.shot]},times:[0,.5,1.25,0],side:320})
     assert.equal(p.written,false)
     assert.ok(p.frames.every(f=>f.clipped<.025&&f.coverage>.005))
     assert.ok(p.frames[1].delta>.003)
     assert.equal(p.frames[0].coverage,p.frames[3].coverage)
   }finally{closeChip()}
 })
 console.log('Creature OK',{poses,gap,stretch,volume})
}finally{fs.rmSync(home,{recursive:true,force:true})}
