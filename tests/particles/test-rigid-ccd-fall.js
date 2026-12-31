import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const body={mass:1,friction:0,restitution:.5}
const base={floor:null,gravity:[0,0,0],hz:10,linearCCD:true,substepFrame:'relative',maxSubsteps:1}
const gravity=[1,-9.81,2]
const moving={...body,id:'moving',position:[0,.09,0],velocity:[0,-.8,0]}
const other={...body,id:'other',position:[0,0,0],velocity:[0,.2,0],mass:3}
const sphere={radius:.005},box={size:[.2,.01,.3]}
function compare(a,b,g,t){
 for(let k=0;k<3;k++)near(a[k]+.5*g[k]*t*t,b[k])
}

// Relative speed 1 m/s is below the ordinary gravitational noise
// threshold at 10 Hz. In free fall there is no such support noise.
for(const [one,two] of [[sphere,sphere],[sphere,box],[box,box]]){
 const spec={...base,bodies:[{...moving,...one},{...other,...two}]}
 const still=createGranular(spec),fall=createGranular({...spec,gravity})
 for(let i=1;i<=3;i++){
  still.step();fall.step()
  assert.equal(still.stats.substeps,fall.stats.substeps)
  if(i===1){
   assert.equal(fall.events.length,1)
   const hit=fall.events[0]
   near(hit.time,.08)
   near(hit.speed,1)
   near(hit.impulse,1.125)
   compare(still.events[0].point,hit.point,gravity,hit.time)
  }else assert.equal(fall.events.length,0)
  for(const [j,b] of fall.bodies.entries()){
   const a=still.bodies[j]
   compare(a.position,b.position,gravity,fall.time)
   for(let k=0;k<3;k++)near(b.velocity[k],a.velocity[k]+gravity[k]*fall.time)
  }
 }
}

// No support cancels the shared acceleration when two boxes travel
// together in contact. Their centres must follow the same parabola.
const together=createGranular({...base,gravity,bodies:[0,.01].map(y=>({...box,position:[0,y,0]}))})
for(let i=0;i<4;i++){
 together.step()
 for(const b of together.bodies)compare([0,b.index*.01,0],b.position,gravity,together.time)
}
const spec={...base,gravity,bodies:[{...moving,...box},{...other,...box}]}
const fracture={body:'other',grid:[2,1,1],energy:.25,separation:0}
const w=createBreakWorld(spec,fracture)
w.step()
assert.equal(w.breaks.length,1)
near(w.breaks[0].time,.08)
near(w.breaks[0].energy,.28125)
near(w.breaks[0].detachedAt,.1)
const {report}=await rigidScene({...spec,seconds:.2,fracture})
near(report.damage.peak,.28125)
assert.equal(report.damage.hits,1)
assert.throws(()=>createGranular({...spec,substepFrame:'world',bodies:[spec.bodies[0],{...box,position:[0,0,0],fixed:true}]}),/zero gravity/)
console.log('linear CCD free fall OK · common acceleration, all three shape pairs, shared contact and fracture')
