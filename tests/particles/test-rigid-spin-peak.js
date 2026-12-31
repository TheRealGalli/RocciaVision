// One sample interval. Measure angular speeds used for rotation, including
// a change during the tick, excluding a launch or spin that starts later.
import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const hz=64,spin=256,angularVelocity=[0,0,spin]
const ball={id:'spin',radius:1/64,position:[0,.046,0],velocity:[0,-2,0],friction:1,restitution:0}
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
async function probe(patch,{fraction=1,start=spin,end,peak=spin}={}){
 const recipe={hz,gravity:[0,0,0],floor:0,bodies:[{...ball,...patch}]}
 const w=createGranular(recipe).prime()
 w.step()
 const [b]=w.bodies
 assert.equal(w.stats.limited,false)
 if(patch.release){
   assert.equal(b.active,false)
   assert.equal(w.events.length,0)
   assert.deepEqual(b.rotation,[0,0,0,1])
 }else{
   assert.equal(w.events.length,1)
   near(w.events[0].time,fraction/hz)
   if(end===undefined)assert(Math.hypot(...b.angularVelocity)<Math.PI*hz)
   else near(b.angularVelocity[2],end)
   const angle=(fraction*start+(1-fraction)*b.angularVelocity[2])/hz
   if(fraction===1&&start===spin)assert(angle>Math.PI)
   near(b.rotation[2],Math.sin(angle/2))
   near(b.rotation[3],Math.cos(angle/2))
 }
 const {report}=await rigidScene({...recipe,seconds:1/hz,fps:hz})
 const warned=report.warnings.some(s=>/half a turn/i.test(s))
 assert.equal(warned,peak>0)
 if(peak){
   assert.equal(report.sampling?.reason,'hz')
   near(report.sampling.peakRadPerSec,peak)
 }else assert.equal(report.sampling,undefined)
 return report.sampling?.peakRadPerSec??0
}

const initial=await probe({angularVelocity})
const kick=await probe({kicks:[{time:0,angularVelocity}]})
const held=await probe({angularVelocity,release:2/hz},{peak:0})

// For a solid sphere I = 2 m r² / 5. With sufficient friction the rolling
// angular velocity about Z is (2 omega_initial - 5 vx/r) / 7.
const height=(speed,fraction)=>[0,ball.radius+speed*fraction/hz,0]
const braked=await probe({angularVelocity,position:height(1.5,.5),velocity:[0,-1.5,0]},
 {fraction:.5,end:2*spin/7})
const rolling=5*5/(7*ball.radius)
const slide=fraction=>({position:height(3.75,fraction),velocity:[5,-3.75,0]})
const acquired=await probe(slide(.5),{fraction:.5,start:0,end:-rolling,peak:rolling})
// The same impulse at the very end changes the stored speed but has not
// rotated the sphere during this interval.
const pending=await probe(slide(1),{start:0,end:-rolling,peak:0})
console.log('✓ First tick spin peaks',{initial,kick,held,braked,acquired,pending})
