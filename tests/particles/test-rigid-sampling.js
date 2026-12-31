import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'
import {rotationSampling} from '../../engine/core/rigid-sampling.js'

// Probe the limits arithmetically, without running a long simulation.
const plan=(w,hz=120,fps=20,n=12,m=1,t=[])=>rotationSampling(w,hz,fps,n,m,t)
assert.equal(plan(Math.PI*20-1e-8),undefined)
assert.equal(plan(Math.PI*20).recommendedFps,24)
assert.equal(plan(Math.PI*24).recommendedFps,30)
assert.equal(plan(Math.PI*480).reason,'speed')
assert.equal(plan(Math.PI*300,500).reason,'hz')
assert.equal(plan(Math.PI*480-1e-8,960).recommendedFps,480)
assert.equal(plan(80,120,20,1248,32).reason,'poses')
assert.equal(plan(80,120,20,1244,32).poses,9984)
assert.equal(plan(80,120,20,1244,32,[1]).reason,'poses')
// At stride 200 the extra two contact knots exceed the cap. The slightly
// faster grid at stride 199 already includes both and fits the budget.
assert.deepEqual(plan(15.7,1000,4,61850,32,[199,398]),{
 peakRadPerSec:15.7,recommendedFps:1000/199,poses:9984})
assert.equal(plan(80,120,20,18,4,[4,9,18]).poses,28)

const recipe={hz:100,gravity:[0,0,0],floor:null,seconds:.25,fps:10,bodies:[
 {id:'cube',position:[0,0,0],size:[1,1,1],mass:4,angularVelocity:[0,0,35],friction:0},
 {id:'ball',position:[0,0,.7],radius:.1,velocity:[0,0,-2],friction:0}],
 fracture:{body:'cube',mode:'all',grid:[2,1,1],energy:.2,firstPart:10,separation:.8}}
const options={reduce:{angleTolerance:.0001,positionTolerance:.01},motionInfo:true,
 exchange:{metresPerUnit:1,kilogramsPerUnit:1},contactWet:{body:'cube',radius:.1,depth:.01}}
const before=rigidCacheInfo()
const a=await rigidScene({...recipe,eventLimit:0})
assert.deepEqual(a.report.sampling,{peakRadPerSec:35,recommendedFps:12.5,poses:18})
assert.equal(a.report.breaks[0].tick,5)
const corrected={...recipe,fps:a.report.sampling.recommendedFps}
a.report.sampling.recommendedFps=0
a.tracks[0].poses[0][0]=42
const b=await rigidScene(corrected)
assert.equal(b.report.sampling,undefined)
assert.deepEqual(b.report.warnings,[])
assert.deepEqual(b.tracks[0].times,[0,.05,.08,.16,.24,.25])
const reduced=await rigidScene({...corrected,...options})
assert.equal(reduced.report.exchange.fps,12.5)
assert.equal(reduced.report.contact.body,'cube')
const pristine=structuredClone(reduced)
reduced.tracks[0].pivots[0][1]=100
assert.deepEqual(await rigidScene({...corrected,...options}),pristine)
assert.equal((await rigidScene(recipe)).report.sampling.recommendedFps,12.5)
assert.deepEqual(rigidCacheInfo(),{runs:before.runs+1,hits:before.hits+4})

// Force an independent run at the recommended rate. Both projected views
// must be identical, including the times of the split and reduction locks.
const free={hz:120,fps:20,gravity:[0,0,0],floor:null,seconds:.1}
const ball={position:[0,0,0],radius:.1,angularVelocity:[0,0,80]}
const hidden=await rigidScene({...free,bodies:[{...ball,part:null},{position:[1,0,0],radius:.1}]})
assert.equal(hidden.report.sampling,undefined)
assert.deepEqual(await rigidScene(corrected),b)
assert.deepEqual(await rigidScene({...corrected,...options}),pristine)

// Later acceleration invalidates the first forecast. Never serve a
// partially observed grid as a corrected scene.
const kick={...free,bodies:[{...ball,kicks:[{time:.05,angularVelocity:[0,0,25]}]}]}
const changed=await rigidScene(kick)
assert.equal(changed.report.sampling.recommendedFps,40)
const mark=rigidCacheInfo()
const fresh=await rigidScene({...kick,fps:40})
assert.equal(rigidCacheInfo().runs,mark.runs+1)
assert.equal(fresh.report.sampling,undefined)
assert.equal(fresh.report.poses,5)
console.log('Rotation sampling OK · strict half-turn, fractional rates, budgets, cached split and replacement')
