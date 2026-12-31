import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {cloud} from '../../engine/cloud.js'
import {particles,inspectPack} from '../../engine/particles.js'
import {lineStreet} from '../../engine/line-street.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {visionPreview} from '../../engine/vision-preview.js'
import {NR} from '../../engine/core/gpu.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {walkBones,walkTiming,walkPhase,compileWalk} from '../../engine/core/line-figure.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {readParticles} from '../../engine/particle-pack.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-street-'))
try{
 const base=path.join(home,'study')
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 for(const blocks of [2,5,8]){
   const street={blocks,seed:8,width:660,ground:-100,floors:Array(2*blocks).fill(12)}
   const {layout,partsByName}=lineStreet(street)
   const a=await cloud({street},65536),b=await cloud({street},100)
   assert.deepEqual(a.slice(0,b.length),b)
   assert.deepEqual(new Set(b.filter((_,i)=>i%12===11)),new Set(Object.values(partsByName)))
   assert.equal(layout.buildings.length,blocks*2)
   for(const building of layout.buildings){
     assert.ok(building.roof>layout.ground&&building.end<building.base[2])
     assert.equal(building.floors,12)
   }
   assert.notDeepEqual(await cloud({street:{...street,seed:7}},100),b)
 }
 const video={duration:4,size:[320,400],music:{bpm:120}}
 for(const facing of [1,-1]){
   const shot={source:{street:{width:420,crossing:320,ground:-160,seed:21}},count:8192,
     layers:[{source:{figure:{facing}},set:{motion:{kind:'walk',crossing:8}}}]}
   const saved=structuredClone(shot)
   const p=await particles(home,base,{...shot,name:'street'+(facing+1),storage:'exact'})
   assert.equal(inspectPack(base,p.file).totalParts,24)
   assert.deepEqual(readParticles(path.join(base,p.file)),await cloud(shot.source,8192))
   assert.deepEqual(shot,saved)
   const {data,report}=await compileParticleVideo(home,base,{direction:'cinema',video,shots:[shot,{...p.shot,from:2,travel:{cut:true}}]})
   assert.ok(!report.warnings.some(w=>w.includes('kick')))
   const [first,second]=data.acts
   assert.deepEqual(first.camera,second.camera)
   assert.deepEqual(first.world[1],second.world[1])
   assert.equal(first.world[0].set.bright,second.world[0].set.bright)
   const {figure,step}=second.world[1].set.motion
   const c=p.layout.crossing
   assert.deepEqual(figure.at,facing===1?c.from:c.to)
   const [x,,z]=walkBones(figure,8,step)[0][0]
   assert.ok(Math.abs(x-210*facing)<1e-8)
   assert.equal(z,320)
   await assert.rejects(particles(home,base,{...shot,source:{street:{crossing:false}}}),/crossing/)
 }
 // A late entrance over a song excerpt starts at the curb. Playback
 // holds on the other side, including after a camera cut and random seek.
 const street={source:{street:{width:420,crossing:320,blocks:2}},count:4096}
 const enter=phase=>({...street,travel:{cut:true},layers:[{source:{figure:{}},set:{motion:{
   kind:'walk',crossing:8,...(phase===undefined?{}:{phase})}}}]})
 const late=(phase,duration=8)=>compileParticleVideo(home,base,{direction:'cinema',
   video:{...video,duration,music:{bpm:120,start:16,offset:.25}},
   shots:[street,{...enter(phase),from:2},{...enter(phase),from:4.5}]})
 const {data,report}=await late()
 const expected={layer:1,start:2.25,end:6.25,secondsPerStep:.5,steps:8,complete:true}
 for(const i of [1,2])assert.deepEqual(report.timeline[i].walks,[expected])
 assert.equal((await late('beat')).report.timeline[1].walks,undefined)
 const short=await late(undefined,5)
 assert.equal(short.report.timeline[1].walks[0].complete,false)
 assert.equal(short.report.warnings.filter(w=>w.includes('walk ends')).length,1)
 const quick=await late({delayBeats:1,beatsPerStep:.5,align:'entry'})
 assert.equal(quick.report.timeline[1].walks[0].start,2.5)
 assert.equal(quick.report.timeline[1].walks[0].end,4.5)
 await assert.rejects(late({steps:9}),/match crossing/)
 for(const phase of [{steps:0},{steps:2.5},{steps:1,align:'bad'},{steps:2,delayBeats:-1},{steps:2,beatsPerStep:0},{steps:3,no:3}])
   assert.throws(()=>compileWalk({figure:{},phase}),/figure:/)
 for(const steps of [1,2,7,8,64])for(const bpm of [30,107,120,300]){
   const w=walkTiming(compileWalk({figure:{},phase:{steps}}).phase,2,-15.75,60/bpm)
   for(let n=0;n<=steps;n++)assert.ok(Math.abs(walkPhase(w,w.start+n*w.secondsPerStep)-n)<1e-10)
   let last=0
   for(let i=-1;i<=steps*100+1;i++){
     const x=walkPhase(w,w.start+i*w.secondsPerStep/100)
     assert.ok(x>=last&&x<=steps)
     last=x
   }
   assert.equal(last,steps)
   for(const t of [w.start,w.end])assert.ok(walkPhase(w,t+1e-6)-walkPhase(w,t-1e-6)<1e-10)
 }
 if(!process.env.VISION_RIG_CPU_ONLY)await withHeavyJob('street crossing',async()=>{
   let v
   try{
     v=await openVideo(data,base)
     for(const [t,x] of [[7.99,210],[2,-210],[2.25,-210],[6.25,210],[2.75,-157.5],[4.5,26.25],[4.25,0]]){
       const rows=v.sheet(t),start=rows[NR+1][1]
       assert.ok(Math.abs(-210+rows[start+1][3]-x)<1e-9)
     }
     await v.free();v=null
     const recipe={video:{...video,duration:7,fps:24,hold:0,music:{bpm:120,start:16,offset:.25}},
       shots:[enter({delayBeats:1})]}
     const proof=await visionPreview(base,{recipe,side:320})
     assert.equal(proof.written,false)
     assert.equal(proof.walks[0].start,.75)
     assert.equal(proof.walks[0].end,4.75)
     const ticks=proof.frames.map(f=>Math.round(f.time*24))
     for(const frame of [24,66,114])assert.ok(ticks.includes(frame))
     assert.ok(ticks.length<=9)
   }finally{await v?.free();closeChip()}
 })
 for(const bad of [{seed:1.2},{blocks:9},{ground:-20},{crossing:null},{floors:[9]},{unknown:true}])
   assert.throws(()=>lineStreet(bad),/street:/)
 console.log('Street OK · 36 parts in 100 samples, exact prefixes, camera, two walking directions, inline and saved')
}finally{fs.rmSync(home,{recursive:true,force:true})}
