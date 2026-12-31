// Two projectiles on a common axis. At 10 Hz the solver runs 16 substeps,
// at 160 Hz it exposes the same contacts one at a time. Compare an
// independent sequence of 1D collisions to both and to the public report.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {createGranular} from '../../engine/core/granular.js'
import {simultaneousImpacts} from '../../engine/core/rigid-impacts.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-11,x+' != '+y)
const kinetic=bs=>bs.reduce((s,b)=>s+.5*b.mass*b.velocity[0]**2,0)
const fracture={body:'B',grid:[2,1,1],mode:'groups',accumulate:true,progressive:true,
 bonds:{radius:.01,detail:true},energy:.38,separation:1}
function recipe(rehit,reverse,shift){
 const body=(id,x,v,shape)=>({id,position:[x,0,0],velocity:[v+shift,0,0],restitution:.25,friction:0,...shape})
 const ball={radius:.008,mass:2}
 const bodies=[body('A',-.514,.5,ball),body('B',0,-.5,{size:[1,1,1],mass:1}),body('C',rehit ? .511 : .522,-.1,ball)]
 return {hz:10,gravity:[0,0,0],floor:null,substepFrame:'relative',bodies:reverse?bodies.reverse():bodies}
}
for(const rehit of [true,false]){
 const v=[.5,-.5,-.1],m=[2,1,2],work=[],sequence=rehit?[0,1,0]:[0,1]
 for(const i of sequence){
   const j=i+1,u=v[i]-v[j],mu=1/(1/m[i]+1/m[j])
   assert(u>0)
   work.push(.5*mu*u*u*(1-.25**2))
   const impulse=mu*u*1.25
   v[i]-=impulse/m[i];v[j]+=impulse/m[j]
 }
 const total=work.reduce((s,x)=>s+x,0)
 for(const reverse of [false,true])for(const shift of [0,2]){
   const r=recipe(rehit,reverse,shift),w=createBreakWorld(r,fracture)
   const initial=kinetic(w.bodies)
   w.step()
   assert.equal(w.stats.substeps,16)
   assert.equal(w.events.length,sequence.length)
   assert(w.events[0].time<w.events[1].time)
   assert.equal(w.breaks.length,0)
   assert.equal(w.damage.hits,sequence.length)
   near(initial-kinetic(w.bodies),total)
   near(w.damage.absorbed,total)
   near(w.damage.bonds.faces[0].absorbed,total)
   near(w.damage.peak,work[0])
   near(w.damage.remaining,.38-total)
   for(const b of w.bodies){
     near(b.velocity[0]-shift,v[b.id==='A'?0:b.id==='C'?2:1])
     near(Math.hypot(...b.angularVelocity),0)
   }
   const ref=createGranular({...r,hz:160}).prime(),times=[]
   let measured=0
   for(let i=1;i<=16;i++){
     ref.step()
     assert.equal(ref.stats.substeps,1)
     for(const hit of ref.events){
       measured+=.5*hit.impulse*hit.speed*.75
       times.push(i)
     }
   }
   assert.deepEqual(times,rehit?[1,4,10]:[1,8])
   assert.deepEqual(w.events.map(h=>h.time),times.map(t=>t/160))
   near(measured,total)
   near(kinetic(ref.bodies),kinetic(w.bodies))
   // Lowering the threshold just below total must still trigger a cut.
   // Only the last contact's excess can accelerate the two pieces.
   const cut=createBreakWorld(r,{...fracture,energy:total-.001})
   cut.step()
   assert.equal(cut.breaks.length,1)
   const [event]=cut.breaks
   assert.equal(event.on,rehit?'A':'C')
   near(event.time,times.at(-1)/160)
   near(event.detachedAt,.1)
   near(event.energy,work.at(-1))
   near(event.separationEnergy,.001)
   near(kinetic(cut.bodies),initial-total+.001)
   const legacy=createBreakWorld(r,{...fracture,progressive:false})
   legacy.step()
   assert.equal(legacy.events.length,2)
   assert(legacy.damage.absorbed<=total+1e-12)
   assert.equal(legacy.breaks.length,0)
 }
 const r=recipe(rehit,false,0)
 const {report}=await rigidScene({...r,seconds:.1,fracture,eventLimit:0,exchange:{metresPerUnit:1,kilogramsPerUnit:1}})
 near(report.damage.absorbed,total)
 assert.equal(report.breaks.length,0)
 assert.deepEqual(report.exchange.events,[])
 const spec={...r,seconds:.1,fracture:{...fracture,energy:total-.001},exchange:{metresPerUnit:1,kilogramsPerUnit:1}}
 const visible=(await rigidScene(spec)).report
 const hidden=(await rigidScene({...spec,eventLimit:1})).report
 assert.equal(visible.events.length,sequence.length)
 assert.deepEqual(hidden.exchange.breaks,visible.exchange.breaks)
 const [split]=visible.exchange.breaks
 near(split.energyJ,work.at(-1))
 near(split.impulseNs,visible.exchange.events.at(-1).impulseNs)
 assert.equal(split.on,rehit?'A':'C')
 if(rehit){
   const contactWet={body:'B',event:2,radius:.01,depth:.005}
   const mark=(await rigidScene({...spec,contactWet})).report.contact.contactWet
   near(mark.from,.0625)
   near(mark.center[0],-.5)
   assert.equal(mark.part,0)
   const earlier=(await rigidScene({...spec,fracture:{...fracture,energy:.35}})).report
   assert.equal(earlier.breaks[0].on,'C')
   near(earlier.breaks[0].time,.025)
   near(earlier.breaks[0].separationEnergy,work[0]+work[1]-.35)
 }
 console.log('Substep work OK',{rehit,work,total})
}

// A striker touches two different islands in different substeps. The
// disconnected pair must not subsidize their work. Only accounting joins
// the earlier and later hits, never their damage fields or timestamps.
const bodies=Array.from({length:5},(_,index)=>({index,mass:1,active:true,velocity:[0,0,0]}))
const initial=bodies.map(({index})=>({v:[index===2?1:index===4?3:0,0,0],spin:0}))
const blow=(i,j,t,bound)=>({target:bodies[i],other:bodies[j],hit:{time:t},group:{start:i},
 point:[0,0,0],bound,energy:bound})
const rows=simultaneousImpacts([blow(1,2,.02,.75),blow(0,2,.01,.25),blow(3,4,.02,1)],initial,()=>0)
assert.deepEqual(rows.map(b=>b.available),[.125,.375,1])
assert.deepEqual(rows.map(b=>b.samples.length),[1,1,1])

// Off-centre blows generate Z spin. The first pair remains in contact
// through several substeps with decreasing closing speed. Applying the
// initial speed to its whole impulse would falsely pass the threshold.
const common={restitution:0,friction:0}
const side={hz:100,iterations:12,gravity:[0,0,0],floor:null,bodies:[
 {...common,id:'A',position:[-.4,.601,0],radius:.1,velocity:[0,-10,0]},
 {...common,id:'C',position:[.4,.66,0],radius:.1,velocity:[0,-8,0]},
 {...common,id:'B',position:[0,0,0],mass:.5,size:[1,1,1]}
]}
const spinning=createBreakWorld(side,{...fracture,energy:16.6})
spinning.step()
assert.equal(spinning.stats.substeps,3)
assert.equal(spinning.events.length,2)
assert.equal(spinning.damage.hits,2)
assert.equal(spinning.breaks.length,0)
const final=spinning.bodies.reduce((sum,b)=>{
 const [x,y,z]=b.velocity,[a,c,d]=b.angularVelocity
 near(z,0);near(a,0);near(c,0)
 return sum+.5*(b.mass*(x*x+y*y)+(b.box?b.moments[2]:b.inertia)*d*d)
},0)
const loss=82-final
near(loss,16.51134136335844)
assert(spinning.damage.absorbed>16.5&&spinning.damage.absorbed<=loss)
console.log('Spin and sustained contact OK',{loss,used:spinning.damage.absorbed})
