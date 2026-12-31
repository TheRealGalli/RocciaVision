import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {prepareStrokeLayers} from '../../engine/stroke-layers.js'
import {strokeCloud} from '../../engine/stroke-cloud.js'
import {compileParticleMotion,motionRows,writeParticleMotion} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'
import {particles,particleCatalog} from '../../engine/particles.js'
import {readParticles} from '../../engine/particle-pack.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const line={points:[[-20,0,45],[20,0,45]]}
const base={name:'core',strokes:[line]}
const recipe=(...groups)=>({source:{strokeLayers:groups}})
const subject=recipe(
 {...base,width:0,color:'#336699',motion:{shift:['kick',0,0]}},
 {name:'rim',strokes:[{ellipse:{center:[0,0,45],radii:[25,25]}}],motion:{parent:'core',shift:[0,'bass',0]}},
 {name:'spark',strokes:[{...line,repeat:{count:5,step:[0,10,0]}}],motion:{parent:'rim',shift:[0,0,'hat']}},
 {name:'plates',visible:false,strokes:[line]},
 {name:'stars',strokes:[line],motion:{rotate:[0,'beat',0]}}
)
const original=structuredClone(subject)
const report={}
const full=prepareStrokeLayers(subject,report)
assert.deepEqual(subject,original)
assert.deepEqual(report.partsByName,{core:0,rim:1,spark:2,plates:3,stars:4})
assert.deepEqual(report.strokeLayers.map(l=>l.visible),[true,true,true,false,true])
assert.equal(report.strokeLayers[0].width,0)
assert.equal(full.source.strokes[0].color,'#336699')
const solo={...subject,source:{...subject.source,solo:['spark']}}
const isolated=prepareStrokeLayers(solo)
assert.equal(isolated.source.strokes.length,1)
assert.equal(isolated.source.strokes[0].part,2)
assert.deepEqual(isolated.set.motion.map(j=>j.name),['core','rim','spark'])
for(const shot of [full,isolated]){
 const spec=compileParticleMotion(shot.set.motion)
 const table=Array.from({length:motionRows(spec.length)},()=>[0,0,0,0])
 writeParticleMotion(table,34,spec,k=>typeof k==='string'?({kick:5,bass:7,hat:-2,beat:3})[k]:k)
 const start=table[NR][1]+2*4
 assert.deepEqual(table.slice(start+1,start+4).map(r=>r[3]),[5,7,-2])
}
const dense=prepareStrokeLayers(recipe(base,{...base,name:'highlight',density:4}))
const points=strokeCloud(dense.source,16384)
const count=points.filter((_,i)=>i%12===11).reduce((a,b)=>a+b,0)
assert.ok(Math.abs(count/16384-.8)<.001)
const stack=Array.from({length:64},(_,i)=>({...base,name:'L'+i}))
stack[0].strokes=[{...line,repeat:{count:512,step:[0,1,0]}}]
const rich=prepareStrokeLayers(recipe(...stack))
const preview=strokeCloud(rich.source,100)
assert.deepEqual(preview,strokeCloud(rich.source,16384).slice(0,1200))
assert.deepEqual([...preview].filter((_,i)=>i%12===11).slice(0,64),stack.map((_,i)=>i))
assert.equal(prepareStrokeLayers(full),full)
const wrong=v=>assert.throws(()=>prepareStrokeLayers(v),/strokeLayers|strokes:/)
for(const extra of [{name:''},{name:'foo '},{color:'red'},{density:0},{width:91},{visible:'yes'},{visible:false},
 {strokes:[]},{strokes:[{...line,part:2}]},{motion:{firstPart:9}},{motion:{parent:'x'}},{motion:{parent:'core'}},
 {motion:{shift:[0,0]}},{wrong:1}])wrong(recipe({...base,...extra}))
wrong(recipe(base,base))
wrong({...subject,set:{motion:[]}})
wrong({source:{...subject.source,solo:['unknown']}})
wrong({source:{...subject.source,solo:['plates']}})
wrong(recipe(...stack,{...base,name:'overflow'}))
wrong(recipe(...stack.slice(0,33).map(g=>({...g,motion:{scale:1}}))))

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-layers-'))
try{
 const folder=path.join(home,'study')
 fs.mkdirSync(path.join(folder,'assets'),{recursive:true})
 const fullPoints=strokeCloud(full.source,8192)
 const p=await particles(home,folder,{...subject,name:'subject',count:8192,storage:'exact'})
 assert.deepEqual(p.partsByName,report.partsByName)
 assert.deepEqual(p.strokeLayers,report.strokeLayers)
 assert.deepEqual(p.shot.set.motion,full.set.motion)
 assert.deepEqual(readParticles(path.join(folder,p.file)),fullPoints)
 assert.equal(particleCatalog(home,{kind:'material',query:'line'}).material.line.set.twoSided,1)
 const video={duration:3,size:[256,320],music:{timing:{hits:{kick:[1],hat:[.5]}}}}
 const {data}=await compileParticleVideo(home,folder,{direction:'cinema',video,shots:[
   {...subject,count:8192},{...p.shot,from:1,travel:{cut:true}},
   {source:{strokes:[line]},layers:[solo],from:2,travel:{cut:true}}]})
 for(const a of data.acts.slice(0,2)){
   assert.equal(a.world,'model')
   assert.equal(a.set.own,1)
   assert.deepEqual(a.set.motion,full.set.motion)
 }
 assert.deepEqual(data.acts[2].world[1].set.motion,isolated.set.motion)
 assert.deepEqual(subject,original)
}finally{fs.rmSync(home,{recursive:true,force:true})}
console.log('Stroke layers OK · 64 parts in 100 samples, exact prefix, density',count,'/ 16384, inherited motion, solo, RVP, Cinema')
