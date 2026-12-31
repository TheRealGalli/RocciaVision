import assert from 'node:assert/strict'
import {createGranular,granularRecipe} from '../../engine/core/granular.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const still=[0,0,0],cfg={gravity:still,floor:null,hz:10,maxSubsteps:1,linearCCD:true}
const a={id:'a',position:[-1,0,0],velocity:[20,0,0],size:[.2,.3,.3],restitution:.5}
const b={id:'b',position:[0,0,0],size:[.1,1,1],mass:3,restitution:.5}

// World-axis and oblique axial hits, including two unequal free boxes
// and tangentially offset patches fully supported by a fixed wall.
for(const q of [[0,0,0,1],[0,0,1,2]])for(const fixed of [true,false]){
 const [c,s]=q[2]?[.6,.8]:[1,0]
 const point=([x,y,z])=>[c*x-s*y,s*x+c*y,z]
 const y=fixed?.25:0
 const mover={...a,rotation:q,position:point([-1,y,0]),velocity:point([20,0,0])}
 const target={...b,rotation:q,fixed}
 for(const iterations of [1,4])for(const bodies of [[mover,target],[target,mover]]){
  const sim=createGranular({...cfg,iterations,bodies}).prime()
  const origin=sim.save()
  sim.step()
  assert.equal(sim.events.length,1)
  const [hit]=sim.events
  near(hit.time,.0425)
  near(hit.impulse,fixed?30:22.5)
  point([-.05,y,0]).forEach((x,k)=>near(hit.point[k],x))
  assert.deepEqual(sim.stats.linearCCD,{splits:1,skipped:0,exhausted:0})
  for(const body of sim.bodies){
   assert.deepEqual(body.angularVelocity,still)
   const vx=body.id==='a'?(fixed?-10:-2.5):(fixed?0:7.5)
   point([vx,0,0]).forEach((v,k)=>near(body.velocity[k],v))
  }
  const after=sim.save()
  sim.load(origin).step()
  assert.deepEqual(sim.save(),after)
 }
}

// Partial support leaves a lever arm. A true spin is never cancelled.
const shot=(y,omega=0)=>createGranular({...cfg,bodies:[
 {...a,position:[-1,y,0],angularVelocity:[0,0,omega]},{...b,fixed:true}]}).step()
const clipped=shot(.61)
assert.equal(clipped.events.length,1)
assert.ok(Math.abs(clipped.bodies[0].angularVelocity[2])>1)
assert.equal(clipped.stats.linearCCD.skipped,1)
for(const y of [.65,.650001]){
 const graze=shot(y)
 assert.equal(graze.events.length,0)
 assert.equal(graze.stats.linearCCD.splits,0)
}
const rotating=shot(0,1e-14)
assert.equal(rotating.stats.linearCCD.skipped,1)
assert.equal(rotating.stats.linearCCD.splits,0)
assert.equal(rotating.bodies[0].angularVelocity[2],1e-14)

// The moving box is long in Y, thin along X. Its smallest half extent
// cannot serve as a broad-phase radius for a laterally offset obstacle.
const wide=createGranular({...cfg,bodies:[{...a,size:[.1,4,.1]},
 {...b,size:[.1,.1,.1],position:[0,1.9,0],fixed:true}]}).step()
near(wide.events[0].time,.045)

// Two normal impulses in one tick. The second flight begins with
// the reflected velocity. No spurious rotation disables that sweep.
const wall={...b,fixed:true,restitution:1}
const bounce=granularRecipe({...cfg,steps:1,bodies:[{...a,size:[.1,.2,.2],velocity:[26,0,0],restitution:1},
 wall,{...wall,id:'c',position:[-1.4,0,0]}]})
assert.equal(bounce.diagnostics.linearCCD.splits,2)
assert.equal(bounce.diagnostics.linearCCD.skipped,0)
near(bounce.events[0].time,.9/26)
near(bounce.events[1].time,2.1/26)
near(bounce.frames[1].bodies[0].position[0],-.8)
console.log('Box CCD OK · symmetric response, partial support, tangency, broad phase, spin and two impacts')
