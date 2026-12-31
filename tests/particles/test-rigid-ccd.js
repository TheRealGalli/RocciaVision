import assert from 'node:assert/strict'
import {createGranular,granularRecipe} from '../../engine/core/granular.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'

const near=(x,y,e=1e-9)=>assert.ok(Math.abs(x-y)<e,x+' != '+y)
const ball={id:'a',position:[-1,0,0],velocity:[20,0,0],radius:.05,friction:0,restitution:1}
const wall={id:'b',position:[0,0,0],size:[.1,1,1],fixed:true,friction:0,restitution:1}
const base={gravity:[0,0,0],floor:null,hz:10,maxSubsteps:1,bodies:[ball,wall]}
const spec={...base,linearCCD:true}
const test=(opts={})=>granularRecipe({...spec,steps:1,...opts})
const miss=granularRecipe({...base,steps:1})
assert.equal(miss.events.length,0)
assert.deepEqual(miss,test({linearCCD:false}))
const hit=test()
near(hit.events[0].time,.045)
near(hit.events[0].impulse,40)
near(hit.frames[1].bodies[0].position[0],-1.2)
assert.equal(hit.diagnostics.maxSubsteps,2)
assert.deepEqual(hit.diagnostics.linearCCD,{splits:1,skipped:0,exhausted:0})
const dynamic={...spec,seconds:.1,at:1.5,units:100}
const scene=await rigidScene(dynamic)
const t=scene.report.events[0].time
near(t,1.545)
near(scene.tracks[0].times[1],t-1.5)
near(scene.tracks[0].poses[1][0],-10)
const runs=rigidCacheInfo().runs
const reduced=await rigidScene({...dynamic,eventLimit:0,reduce:{positionTolerance:1000,angleTolerance:3}})
assert.equal(rigidCacheInfo().runs,runs)
assert.equal(reduced.report.events.length,0)
assert.deepEqual(reduced.tracks,scene.tracks)
const player=createRigidPlayer(rigidMotion(reduced))
for(const [time,x] of [[1.5,0],[1.545,90],[1.55,80],[1.6,-20],[1.53,60]])
 near(player.sample(time)[3],x,1e-5)

// A second independent impact samples the fractured cells inside
// the very first tick following the separation decision.
const pieces=await rigidScene({...spec,seconds:.3,bodies:[
 {...wall,id:'slab',fixed:false,size:[.25,1,1],mass:3,restitution:.5},
 {...ball,position:[-3,0,0],radius:.125,restitution:.5},
 {...ball,id:'other',position:[0,3,2],radius:.1,velocity:[0,-10,0]},
 {...wall,id:'table',position:[0,0,2],size:[.3,.2,.3]}],
 fracture:{body:'slab',grid:[1,1,2],energy:100,separation:.4,accumulate:true}})
near(pieces.report.breaks[0].detachedAt,.2)
const second=pieces.report.events[1].time
near(second,.28)
for(const part of [0,1]){
 const tr=pieces.tracks[pieces.motion.find(m=>m.firstPart===part).rigid]
 const row=tr.poses[tr.times.indexOf(second)]
 near(row[0],7.5*(second-.1375))
 near(row[2],(part?1:-1)*Math.sqrt(10/3)*(second-.2),1e-7)
}

// Opposing spheres exchange velocities. A common drift or a restart
// from a snapshot cannot change their relative approach.
for(const drift of [0,97]){
 const bodies=[{...ball,velocity:[20+drift,0,0]},
  {...ball,id:'b',position:[1,0,0],velocity:[drift-20,0,0]}]
 const w=createGranular({...spec,bodies,substepFrame:'relative'}).prime()
 const state=w.save()
 w.step()
 near(w.events[0].time,.0475)
 near(w.bodies[0].velocity[0],drift-20)
 near(w.bodies[1].velocity[0],drift+20)
 const after=w.save()
 w.load(state).step()
 assert.deepEqual(w.save(),after)
 assert.equal(w.stats.linearCCD.splits,1)
}

// After the first impulse a second sweep in the opposite direction
// finds the left wall. A fifth crossing must trigger a budget warning.
const left={...wall,id:'c',position:[-1.4,0,0]}
const bounce=speed=>test({bodies:[{...ball,velocity:[speed,0,0]},left,wall]})
const two=bounce(26)
assert.equal(two.events.length,2)
near(two.events[0].time,.9/26)
near(two.events[1].time,2.1/26)
near(two.frames[1].bodies[0].position[0],-.8)
const capped=bounce(130)
assert.equal(capped.diagnostics.linearCCD.splits,4)
assert.equal(capped.diagnostics.linearCCD.exhausted,1)
assert.ok(capped.warnings.some(s=>s.includes('split limit')))

const angle=.6
const slide=test({bodies:[{...ball,position:[-2,0,0],velocity:[40,0,0],radius:.25,restitution:0},
 {...wall,size:[.5,1.5,1.2],rotation:[0,0,Math.sin(angle/2),Math.cos(angle/2)]}]})
assert.equal(slide.diagnostics.linearCCD.splits,1)
assert.equal(slide.diagnostics.linearCCD.exhausted,0)
const turning=test({bodies:[ball,{...wall,fixed:false,angularVelocity:[0,0,1]}]})
assert.equal(turning.diagnostics.linearCCD.skipped,1)
assert.ok(turning.warnings.some(s=>s.includes('rotating')))
for(const option of [{linearCCD:1},{gravity:[0,-1,0]},{floor:0},{contacts:false},
 {bodies:[{...ball,length:.3}]},{bodies:[{...ball,release:.1}]},{bodies:[{...wall,spring:{hz:1}}]},
 {bodies:[{...wall,track:[[0,0,0,0]]}]},{bodies:[{...wall,heldVelocity:[1,0,0]}]}])
 assert.throws(()=>test(option),/linearCCD/)
console.log('linear CCD OK · conservation, replay, sub-tick poses, multiple impacts, limits and slide')
