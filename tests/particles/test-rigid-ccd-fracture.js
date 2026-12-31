import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'

// At 10 Hz the centre jumps from x=-1 to x=+1 across the thin slab.
// A continuous collision must occur before the end of the second tick.
const recipe={hz:10,maxSubsteps:1,floor:null,gravity:[0,0,0],bodies:[
 {id:'ball',radius:.125,position:[-3,0,0],velocity:[20,0,0],mass:1,friction:0,restitution:.5},
 {id:'slab',size:[.25,1,1],position:[0,0,0],mass:3,friction:0,restitution:.5}]}
const fracture={body:'slab',grid:[1,1,2],energy:100,separation:.4,accumulate:true}
const near=(x,y,tol=1e-9)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const kinetic=w=>w.bodies.reduce((sum,b)=>sum+.5*b.mass*Math.hypot(...b.velocity)**2,0)
const impactTime=(3-.125-.125)/20
const mu=1/(1/1+1/3),impulse=mu*20*(1+.5),loss=.5*mu*20**2*(1-.5**2)
const missed=createBreakWorld(recipe,fracture)
for(let i=0;i<3;i++){
 missed.step()
 assert.equal(missed.events.length,0)
}
near(missed.bodies[0].position[0],3)
assert.equal(missed.breaks.length,0)
assert.equal(missed.damage.hits,0)
near(missed.damage.absorbed,0)

for(const energy of [100,120]){
 const breaking=energy<loss,returned=breaking?.4*(loss-energy):0
 const spec={...recipe,linearCCD:true}
 const options={...fracture,energy}
 const w=createBreakWorld(spec,options)
 const initial=kinetic(w)
 w.step()
 assert.equal(w.damage.hits,0)
 assert.equal(w.breaks.length,0)
 w.step()
 assert.equal(w.events.length,1)
 near(w.events[0].time,impactTime)
 near(w.events[0].impulse,impulse)
 near(w.events[0].speed,20)
 assert.equal(w.breaks.length,Number(breaking))
 if(breaking){
   const [cut]=w.breaks
   assert.equal(cut.on,'ball')
   assert.equal(cut.tick,2)
   near(cut.time,impactTime)
   near(cut.detachedAt,.2)
   near(cut.energy,loss)
   near(cut.separationEnergy,returned)
 }
 // The post-impact velocities act for the rest of the tick. Both
 // fragments share the same X velocity because the cut is normal to Z.
 for(const b of w.bodies){
   const ball=b.id==='ball'
   const vx=ball?20-impulse:impulse/3
   near(b.velocity[0],vx)
   near(b.position[0],(ball?-.25:0)+vx*(.2-impactTime),1e-7)
   near(Math.hypot(...b.angularVelocity),0)
 }
 near(initial-kinetic(w),loss-returned)
 const damage=w.damage
 assert.equal(damage.hits,1)
 near(damage.peak,loss)
 near(damage.absorbed,Math.min(energy,loss))
 near(damage.remaining,Math.max(0,energy-loss))
 w.step()
 assert.equal(w.events.length,0)
 assert.deepEqual(w.damage,damage)
 assert.equal(w.breaks.length,Number(breaking))
 near(initial-kinetic(w),loss-returned)

 const {report}=await rigidScene({...spec,seconds:.3,fracture:options})
 assert(report.diagnostics.linearCCD.splits>0)
 assert.equal(report.diagnostics.impacts,1)
 assert.equal(report.events.length,1)
 near(report.events[0].time,impactTime)
 assert.deepEqual(report.damage,damage)
 assert.equal(report.breaks.length,Number(breaking))
}
console.log('Linear CCD fracture OK · one centred impact, work balance, threshold and tick boundary')
