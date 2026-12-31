// Bounded numerical probes only. No audio, renderer, GPU or project required.
import assert from 'node:assert/strict'
import {rigidScene,rigidShots} from '../../engine/rigid-scene.js'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openVideo} from '../../engine/video.js'

const block={id:'cube',position:[0,1,0],size:[1,1,1]}
const fracture={body:'cube',grid:[2,2,1],energy:.1}
const spec={seconds:.48,units:240,bodies:[block],fracture,exchange:{metresPerUnit:1,kilogramsPerUnit:1}}
const input=structuredClone(spec)
const scene=await rigidScene(spec)
const {report,tracks,motion}=scene
assert.deepEqual(spec,input)
assert.equal(report.breaks.length,1)
assert.equal(report.exchange.breaks[0].energyJ,report.breaks[0].energy)
assert.equal(report.exchange.truncated,report.events.length<report.diagnostics.impacts)
assert.equal(report.damage.remaining,0)
assert.equal(tracks.length,4)
assert.equal(motion[0].rigid,0)
assert.equal(report.breaks[0].tick,77)
const split=report.breaks[0].detachedAt
for(const track of tracks)assert(track.times.includes(split))
const sample=compileRigidPose(tracks[0],'sample')
const a=rigidPoseMatrix(sample,split)
assert(a[1][3]<-119)
assert.deepEqual(rigidPoseMatrix(sample,0),[[1,0,0,0],[0,1,0,0],[0,0,1,0]])
assert.deepEqual(rigidPoseMatrix(sample,split),a)
assert.notDeepEqual(rigidPoseMatrix(sample,.45),a)
for(const times of [[0,0],[0,-1],[0,Infinity],[0],[1,2]])
 assert.throws(()=>compileRigidPose({fps:10,poses:tracks[0].poses.slice(0,2),times},'bad'),/times/)

const cached=await rigidScene(spec)
cached.tracks[0].poses[0][0]=999
cached.report.events[0].normal[0]=42
assert.deepEqual(await rigidScene(spec),scene)
const hard=await rigidScene({...spec,fracture:{...fracture,energy:100}})
assert.equal(hard.report.breaks.length,0)
assert(hard.report.damage.remaining>90)
assert.deepEqual(hard.source,scene.source)
assert.deepEqual(hard.report.events[0],report.events[0])
const camera={count:128}
const recipe={video:{duration:1,size:[256,256],fps:30},shots:[camera,{...camera,from:.3}],rigid:spec,direction:'cinema'}
const original=structuredClone(recipe)
const {data,report:compiled}=await compileParticleVideo('.','.',recipe)
assert.deepEqual(recipe,original)
assert.deepEqual(compiled.rigid,report)
assert.deepEqual(data.rigidTracks,tracks)
assert.deepEqual(data.acts.map(a=>a.set.motion),[motion,motion])
const stage=await openVideo(JSON.parse(JSON.stringify(data)),'.',{plan:true})
assert.equal(stage.acts[0].layers[0].motion[0].rigid.data,stage.acts[1].layers[0].motion[0].rigid.data)
await assert.rejects(openVideo({...data,rigidTracks:[]},'.',{plan:true}),/missing rigid track/)
assert.deepEqual(rigidShots([{rigid:false,environment:'rain'},{}],scene)[0],{environment:'rain'})
assert.throws(()=>rigidShots([{set:{motion:[]}}],scene),/motion/)
assert.throws(()=>rigidShots([{rigid:false}],scene),/enable/)
const score={start:10,timing:{hits:{kick:[10.3,[10.4,0],10.95]}}}
const sync={seconds:1,at:.25,units:200,bodies:[{...block,position:[0,2,0],release:.1}],
 beat:{body:'cube',track:'kick',supports:[null]},fracture}
const beat=await rigidScene(sync,score)
assert.equal(beat.report.breaks[0].time,.95)
assert(Math.abs(beat.report.beat.landings[0].error)<1e-8)
assert.deepEqual((await rigidScene(sync,score)).report,beat.report)
const later=await rigidScene(sync,{...score,timing:{hits:{kick:[11.05]}}})
assert(Math.abs(later.report.beat.landings[0].actual-1.05)<1e-8)
await assert.rejects(rigidScene(sync),/missing timing/)
await assert.rejects(rigidScene({...sync,beat:{body:'cube',hits:[{time:.32,on:null},{time:.5,on:null}]}}),/one targeted/)
const design={unit:'mm',parts:[{name:'pad',part:3,size:[150,20,150],at:[0,10,0]},
 {name:'box',size:[50,50,50],at:[0,95,0]}]}
const designed={design,seconds:.2,exchange:{},floor:null,properties:{pad:{fixed:true}}}
const plain=await rigidScene(designed)
assert.deepEqual(plain.source,{design})
assert(Math.abs(plain.report.exchange.events[0].pointMetres[1]-.02)<.002)
const part=await rigidScene({...designed,fracture:{body:'box',grid:[2,1,1],energy:.01}})
assert.equal(part.report.breaks.length,1)
assert(part.source.rigidBodies.some(p=>p.firstPart===3))
for(const bad of [{fps:59},{seconds:0},{seconds:600},{bodies:[{...block,part:null}]},
 {bodies:[block,{size:[1,1,1],position:[3,2,0],part:2}]},{origin:[0,0]},{units:NaN},{unknown:1}]){
 await assert.rejects(rigidScene({...spec,...bad}),/rigid|granular/)
}
console.log('Rigid scene OK · contact timing, threshold, SI design, beat, shared cameras, project plan')
