// Isolated off-centre impact, no floor or prescribed bodies. At t=.01 both
// bodies receive linear and angular kicks. The later target kick must cancel.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const zero=[0,0,0],threshold=1.09
const add=(a,b,t=1)=>a.map((x,i)=>x+t*b[i])
const near=(x,y)=>assert(Math.abs(x-y)<1e-11,x+' != '+y)
function vector(a,b){
 assert.equal(a.length,b.length)
 a.forEach((v,i)=>near(v,b[i]))
}
function sample(offset,boost,maxSubsteps=64){
 const cube={id:'target',size:[1,1,1],position:offset.slice(),mass:4,velocity:boost.slice(),
   friction:0,restitution:.25,
   kicks:[{time:.01,velocity:[.2,0,0],angularVelocity:[.07,-.19,.25]},
          {time:.04,velocity:[0,.5,0]}]}
 const ball={id:'striker',position:add(offset,[.612,.22,-.13]),radius:.1,
   velocity:add(boost,[-.5,0,0]),friction:0,restitution:.25,
   kicks:[{time:.01,velocity:[-1.1,0,0],angularVelocity:[0,.2,-.8]}]}
 const w=createBreakWorld({hz:100,gravity:zero,floor:null,bodies:[cube,ball],maxSubsteps},
   {body:'target',grid:[1,2,1],energy:threshold,firstPart:10})
 w.step()
 assert.equal(w.damage.hits,0)
 w.step()
 assert.equal(w.events.length,1)
 assert.equal(w.damage.hits,1)
 const [hit]=w.events
 // One frictionless impulse with restitution .25. Independent of the
 // implementation of free flight and the frame used for kinetic energy.
 near(w.damage.peak,.5*hit.impulse*hit.speed*(1-.25))
 return w
}

const ref=sample(zero,zero)
assert.equal(ref.stats.substeps,1)
assert.equal(ref.breaks.length,1)
const [base]=ref.breaks
assert.deepEqual([base.body,base.on,base.tick,base.cancelledKicks],['target','striker',2,1])
near(base.time,.02)
assert(base.energy>threshold)
near(base.separationEnergy,.25*(base.energy-threshold))
assert(ref.bodies[0].angularVelocity[2]>.25)

function compare(offset,boost,maxSubsteps){
 const w=sample(offset,boost,maxSubsteps)
 assert.equal(w.stats.substeps,ref.stats.substeps)
 assert.equal(w.breaks.length,1)
 const [b]=w.breaks
 for(const key of ['body','on','tick','cancelledKicks'])assert.equal(b[key],base[key])
 for(const key of ['time','detachedAt','energy','impulse','separationEnergy'])near(b[key],base[key])
 for(const key of ['peak','absorbed','remaining'])near(w.damage[key],ref.damage[key])
 vector(b.normal,base.normal)
 vector(b.point,add(add(base.point,offset),boost,b.time))
 assert.deepEqual(w.bodies.map(c=>c.id),ref.bodies.map(c=>c.id))
 for(const [i,c] of w.bodies.entries()){
   const r=ref.bodies[i]
   vector(c.position,add(add(r.position,offset),boost,w.time))
   vector(c.velocity,add(r.velocity,boost))
   vector(c.rotation,r.rotation)
   vector(c.angularVelocity,r.angularVelocity)
 }
 return w
}

const shift=[32,-16,8],slow=[.5,-.5,.25],fast=[0,4,0]
compare(shift,zero)
compare(zero,slow)
compare(shift,slow)
const limited=compare(zero,fast,1)
console.log('✓ Fracture invariant at equal substeps',base.energy)

// Without a collision the sphere centre would move from -.136 to +.064
// relative to the plate in one tick, outside both faces even with its radius.
// The distant body sets the velocity bounds but never touches the pair.
function flight(boost,substepFrame='relative'){
 const plate={id:'plate',size:[.08,1,1],mass:4,position:zero,velocity:add(boost,[-4,0,0])}
 const dart={id:'dart',radius:.01,mass:.04,position:[-.136,0,0],velocity:boost.slice(),
   kicks:[{time:0,velocity:[16,0,0]}]}
 const far={id:'far',radius:.3,position:[10,4,0],velocity:add(boost,[36,4,-2])}
 const w=createBreakWorld({hz:100,floor:null,gravity:zero,substepFrame,bodies:[plate,dart,far]},
   {body:'plate',energy:5,grid:[1,2,1]})
 w.step()
 assert.equal(w.stats.limited,false)
 assert.equal(w.events.length,1)
 assert.equal(w.breaks.length,1)
 const [hit]=w.events,[b]=w.breaks
 assert.deepEqual([b.body,b.on],['plate','dart'])
 const contact=(.136-.04-.01)/20
 assert(hit.time>=contact-1e-12&&hit.time<=contact+1/(w.hz*w.stats.substeps)+1e-12)
 near(b.time,hit.time)
 near(hit.speed,20)
 vector(hit.normal,[1,0,0])
 const reducedMass=1/(1/4+1/.04)
 near(b.impulse,reducedMass*20*1.25)
 near(b.energy,.5*reducedMass*20**2*(1-.25**2))
 return {steps:w.stats.substeps,hit}
}
const fine=flight(zero,'world'),relative=flight(zero),drift=[80,-40,20]
const moving=flight(drift)
// After the kick, centring at [16,2,-1] makes the plate set the step count.
assert.equal(relative.steps,13)
assert(relative.steps<fine.steps)
assert.equal(moving.steps,relative.steps)
near(moving.hit.time,relative.hit.time)
vector(moving.hit.point,add(relative.hit.point,drift,relative.hit.time))
console.log('✓ Fast sphere and moving plate with distant body',relative.steps,fine.steps)

// Diagnostic only. An adaptive step count can move the sampled contact
// across the failure threshold. Do not require this discrepancy to persist.
if(process.argv.includes('--adaptive')){
 const report=w=>({steps:w.stats.substeps,time:w.events[0].time,energy:w.damage.peak,breaks:w.breaks.length})
 console.log({threshold,rest:report(ref),boost:report(sample(zero,fast)),sameStep:report(limited)})
}
