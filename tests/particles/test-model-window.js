import assert from 'node:assert/strict'
import {modelWindow} from '../../engine/core/model-window.js'
import {openStage} from '../../engine/core/stage.js'
import {envOf,closeChip} from '../../engine/video.js'
import {linkage} from '../studio/test-rig-arc.js'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const acts=Array.from({length:40},(_,i)=>({layers:[{B:{name:'model'},given:{scene:i+'.rvp'}}],tr:{seconds:1}}))
const planned=modelWindow(acts)
assert.equal(planned.totalBytes,40*(48*262144+16))
assert.equal(planned.bytes,2*(48*262144+16))
assert.equal(planned.stream,true)
for(const a of acts)a.tr.cut=true
assert.equal(modelWindow(acts).bytes,planned.bytes/2)
const model=(key,count=600)=>({name:'model',set:{scene:key,count,spin:0,dust:0}})
const test={size:[256,256],duration:6,acts:[
 {world:[model('a')]},
 {from:1.5,world:[model('b',900),model('a')],travel:{seconds:.8}},
 {from:3,world:[model('c',300),model('d',800)],travel:{seconds:.8}},
 {from:4.5,world:[model('e',1600)],travel:{cut:true}}
]}
async function start(modelThreshold,video=test){
 const env=envOf('.')
 env.modelThreshold=modelThreshold
 env.build.cloud=({scene},n)=>{
   const a=new Float32Array(12*n),k=scene.charCodeAt(0)-99
   for(let i=0;i<n;i++)a.set([k*125+(i%13)*7,Math.floor(i/13)*4-160,0,1,0,0,1,0,.7,.5,.5,0],i*12)
   return a
 }
 return openStage(video,env)
}
const times=[0,1.3,1.5,2.1,2.78,3.2,3.49,4.5,5.6,2.8,.4,4.9,1.33]
async function run(threshold){
 const v=await start(threshold)
 try{
   assert.equal(v.modelMemory.stream,threshold===0)
   const frames=[]
   for(const t of times)frames.push(Buffer.from(await v.pixels(t)))
   assert(!frames[0].equals(frames[5]))
   return frames
 }finally{await v.free()}
}
// When the shutter straddles the last instant of travel, its previous
// sample must not mix a stale world with the incoming world in slot zero.
// An earlier end provides a reference with exactly the same camera and
// elastic history. Check both memory layouts and a reverse seek.
async function shutterEdges(){
 const subject=model('c',2000)
 Object.assign(subject.set,{turn:'8*sqrt(T-1.5)',elastic:{clock:'film',pressure:680}})
 const scene=seconds=>({size:[288,360],duration:6,fps:24,hold:0,
   music:{timing:{hits:{kick:[1,2.4,3.8]}}},
   acts:[
    {world:[model('a')]},
    {from:2,world:[subject,model('d',800)],travel:{seconds,before:.5},
     camera:{turn:'20*sqrt(T-1.5)',distance:'1700-50*T'},light:{exposure:'1+.2*sqrt(T-1.5)'}},
    {from:4,world:[model('e',1600)],travel:{seconds,before:.5},camera:{tilt:'15*T'}}
   ]})
 const samples=[2.5,2.51,2.5249,2.5251,4.5,4.52,4.55,2.5]
 async function capture(seconds,threshold){
  const v=await start(threshold,scene(seconds))
  try{
   assert.equal(v.modelMemory.stream,threshold===0)
   if(seconds===1){
    // The incoming camera/lighting formulas are valid only from 1.5 s.
    await v.pixels(1.501)
    await v.pixels(2.499)
   }
   const frames=[]
   for(const t of samples)frames.push(Buffer.from(await v.pixels(t)))
   assert.ok(frames.at(-1).equals(frames[0]))
   assert.ok(!frames[0].equals(frames[4]))
   return frames
  }finally{await v.free()}
 }
 const ref=await capture(.5,Infinity)
 for(const threshold of [Infinity,0]){
  const actual=await capture(1,threshold)
  for(const [i,t] of samples.entries())
   assert.ok(actual[i].equals(ref[i]),'transition shutter mismatch at '+t+' threshold '+threshold)
 }
}
// Exercise the actual on-disk poses across cuts and reverse seeks. A static
// bloom uses its own data before the model window and tests its base offset.
async function native(base){
 const {pair:{shot}}=await linkage(base,8301)
 const subject=model(shot.source,8227)
 const moving={name:'model',set:{...subject.set,...shot.set,target:shot.target,morph:.5}}
 const video={size:[256,256],duration:6,acts:[
   {world:[subject,{name:'bloom',share:.1}]},
   {from:1.5,world:[moving],travel:{seconds:.8}},
   {from:3,world:[model(shot.target,8227)],travel:{seconds:.8}},
   {from:4.5,world:[moving],travel:{cut:true}}
 ]}
 async function capture(stream){
   const env=envOf(base)
   env.modelThreshold=stream?0:Infinity
   if(!stream)delete env.build.readPack
   const stage=await openStage(video,env)
   try{
     assert.equal(stage.modelMemory.stream,stream)
     const frames=[]
     for(const t of [0,1.44,2,3.2,4.1,4.6,.2,2,1.44])frames.push(Buffer.from(await stage.pixels(t)))
     assert(!frames[0].equals(frames[2]))
     assert(frames[2].equals(frames[7])&&frames[1].equals(frames[8]))
     return frames
   }finally{await stage.free()}
 }
 const reference=await capture(false),actual=await capture(true)
 assert(actual.every((f,i)=>f.equals(reference[i])))
}
const base=fs.mkdtempSync(path.join(os.tmpdir(),'rv-window-'))
try{
 const expected=await run(Infinity),actual=await run(0)
 for(const [i,t] of times.entries())assert.ok(actual[i].equals(expected[i]),'streaming mismatch at '+t)
 await shutterEdges()
 await native(base)
 console.log('Model window OK · 40 unique models, transition peak, shutter edges, cuts, GPU equality after seeks and on-disk midPose')
}finally{closeChip();fs.rmSync(base,{recursive:true,force:true})}
