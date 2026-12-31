import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const recipe={hz:10,iterations:32,maxSubsteps:1,floor:null,gravity:[0,0,0],bodies:[
 {id:'hammer',size:[.5,.5,.5],mass:2,position:[-3,0,0],velocity:[21,0,0],restitution:.25,friction:0},
 {id:'plate',size:[.25,2,2],mass:6,position:[.75,0,0],velocity:[-3,0,0],restitution:.25,friction:0}]}
const fracture={body:'plate',grid:[1,2,1],accumulate:true,separation:.4,energy:390}
const near=(x,y,tol=1e-9)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const momentum=(bodies,k)=>bodies.reduce((s,b)=>s+b.mass*b.velocity[k],0)
const kinetic=bodies=>bodies.reduce((s,b)=>s+.5*b.mass*Math.hypot(...b.velocity)**2,0)

// The initial face gap is 3.375. Both bodies are moving. In the centre
// of mass frame their normal velocities reverse with restitution 1/4.
const time=(.75-(-3)-.25-.125)/(21-(-3)),contact=-3+.25+21*time
const p=2*21+6*(-3),centre=p/(2+6)
const hammer=centre-.25*(21-centre),plate=centre-.25*(-3-centre)
const impulse=6*(plate-(-3))
const initial=.5*(2*21**2+6*(-3)**2)
const loss=initial-.5*(2*hammer**2+6*plate**2)

// At the ordinary 10 Hz samples the boxes have passed through each other.
const missed=createBreakWorld(recipe,fracture)
missed.step();missed.step()
assert.equal(missed.damage.hits,0)
assert.equal(missed.breaks.length,0)
near(missed.bodies[0].position[0],-3+.2*21)

for(const reverse of [false,true])for(const energy of [390,420]){
 const spec={...recipe,linearCCD:true,bodies:reverse?recipe.bodies.slice().reverse():recipe.bodies}
 const w=createBreakWorld(spec,{...fracture,energy})
 const broken=loss>energy,returned=fracture.separation*Math.max(0,loss-energy)
 w.step()
 assert.equal(w.events.length,0)
 w.step()
 assert.equal(w.stats.linearCCD.splits,1)
 assert.equal(w.events.length,1)
 const [hit]=w.events
 near(hit.time,time)
 near(hit.point[0],contact)
 near(hit.speed,24)
 near(hit.impulse,impulse)
 assert.equal(w.breaks.length,Number(broken))
 assert.equal(w.damage.hits,1)
 near(w.damage.peak,loss)
 near(w.damage.absorbed,Math.min(energy,loss))
 near(w.damage.remaining,Math.max(0,energy-loss))
 if(broken){
   const [cut]=w.breaks
   assert.equal(cut.tick,2)
   assert.equal(cut.on,'hammer')
   near(cut.time,time)
   near(cut.detachedAt,.2)
   near(cut.normal[0],1)
   near(cut.energy,loss)
   near(cut.separationEnergy,returned)
 }
 const striker=w.bodies.find(b=>b.id==='hammer')
 const cells=w.bodies.filter(b=>b!==striker)
 assert.equal(cells.length,2)
 // The Y cut allows separation in Y only. X transfer is independent of it.
 near(2*21-momentum([striker],0),impulse)
 near(momentum(cells,0)-6*(-3),impulse)
 near(striker.velocity[0],hammer)
 near(striker.position[0],contact-.25+hammer*(.2-time))
 for(const b of cells){
   near(b.velocity[0],plate)
   near(b.position[0],contact+.125+plate*(.2-time))
 }
 for(const b of w.bodies)near(Math.hypot(...b.angularVelocity),0)
 for(let k=0;k<3;k++)near(momentum(w.bodies,k),k===0?p:0)
 near(kinetic(w.bodies),initial-loss+returned)
 w.step()
 assert.equal(w.events.length,0)
 assert.equal(w.damage.hits,1)
 assert.equal(w.breaks.length,Number(broken))
 near(kinetic(w.bodies),initial-loss+returned)
}
console.log('Box CCD fracture OK · two moving boxes, centred impulse, work and both body orders')
