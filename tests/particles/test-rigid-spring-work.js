// One centred, perfectly inelastic impact. The support starts at home.
// No drive, damping, gravity or friction can supply or remove extra work.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const norm2=v=>v.reduce((sum,c)=>sum+c*c,0)
function world(elastic,hz,rest=false,reverse=false){
 const cube={id:'cube',size:[1,1,1],position:[0,rest ? .5 : .51,0],velocity:[0,rest?0:-2,0],
   mass:1,friction:0,restitution:0}
 const base={id:'base',size:[2,1,2],position:[0,-.5,0],fixed:true,mass:4,friction:0,restitution:0}
 if(elastic)base.spring={hz:10,damping:0}
 return createBreakWorld({hz,iterations:12,gravity:[0,rest?-9.81:0,0],floor:null,minImpactSpeed:0,
   bodies:reverse?[base,cube]:[cube,base]},{body:'cube',grid:[1,2,1],energy:5,accumulate:true})
}
function impact(elastic,hz,reverse=false){
 const w=world(elastic,hz,false,reverse)
 let before
 w.observeImpact=(hit,a,b)=>{
   const base=a.id==='base'?a:b
   before=base.position[1]
 }
 w.step()
 assert.equal(w.stats.substeps,1)
 assert.equal(w.events.length,1)
 assert.equal(w.damage.hits,1)
 assert.equal(w.breaks.length,0)
 near(before,-.5)
 const [hit]=w.events
 assert.deepEqual([hit.a,hit.b],reverse?['base','cube']:['cube','base'])
 const mu=elastic?1/(1+1/4):1
 near(hit.speed,2)
 near(hit.impulse,2*mu)
 // Uniform material cells reconstruct the intact cube's kinetic energy.
 // At this first step all principal axes still coincide with the lab axes.
 let kinetic=0
 for(const b of w.bodies){
   kinetic+=.5*b.mass*norm2(b.velocity)
   b.moments.forEach((m,k)=>{kinetic+=.5*m*b.angularVelocity[k]**2})
 }
 const base=w.bodies.find(b=>b.id==='base')
 const shift=base.position[1]-before
 const potential=elastic ? .5*base.mass*(2*Math.PI*10)**2*shift**2 : 0
 const damage=w.damage.absorbed
 near(kinetic,2-2*mu)
 const excess=kinetic+potential+damage-2
 near(shift,0)
 near(damage,2*mu)
 near(excess,0)
 return {w,base,damage,excess}
}

// Only motion on subsequent ticks should compress the spring. Follow the
// rebound until the bottom of the lower cell clears the top of the support.
function rebound({w,base,damage}){
 const lower=w.bodies.find(b=>b.id==='fragment-0')
 const trace=[]
 near(base.velocity[1],-.4)
 for(let tick=2;tick<=10;tick++){
   w.step()
   assert.equal(w.damage.hits,1)
   assert.equal(w.damage.absorbed,damage)
   assert.equal(w.breaks.length,0)
   const compression=-.5-base.position[1]
   if(tick===2)near(compression,.4/w.hz)
   trace.push(compression,base.velocity[1],lower.position[1],lower.velocity[1])
 }
 assert(base.position[1]>-.5&&base.velocity[1]<0)
 assert(lower.velocity[1]>0)
 assert(lower.lo[1]>base.hi[1])
 assert.equal(w.events.length,0)
 return trace
}

for(const elastic of [false,true]){
 const w=world(elastic,100,true)
 for(let i=0;i<6;i++)w.step()
 assert(w.events.some(e=>e.impulse>0))
 assert.equal(w.damage.hits,0)
 assert.equal(w.damage.absorbed,0)
}
// The same initial gap closes in 5 ms, exactly one step at 200 Hz.
const rigid=impact(false,200),spring=impact(true,200)
near(rigid.damage-spring.damage,.4)
impact(false,100)
console.log('✓ Loaded supports and aligned impact',rigid.damage,spring.damage)

// At 100 Hz the impact falls halfway through the step. Exercise both
// orders of the contact normal and compare the entire release trajectory.
const late=impact(true,100),reversed=impact(true,100,true)
const forward=rebound(late),backward=rebound(reversed)
forward.forEach((v,i)=>near(v,backward[i]))
console.log('✓ Spring balance and release in both orders',late.excess,reversed.excess)
