import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {momentum} from '../../engine/core/rigid-box.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidExchange} from '../../engine/rigid-exchange.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const recipe={hz:100,gravity:[0,0,0],floor:null,bodies:[
 {id:'pad',mass:4,size:[1,1,1],position:[0,0,0],rotation:[0,1,0,1]},
 {position:[0,.64,.25],radius:.1,velocity:[0,-1,0]},
 {id:'side',position:[0,.8,-.4],velocity:[0,-1,0],radius:.1}]}
const fracture={body:'pad',mode:'groups',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.3,bonds:{radius:.1}}
const groups=[[10],[11,12]]
const si={metresPerUnit:1,kilogramsPerUnit:1}
const spec={...recipe,seconds:.32,units:100,fracture,exchange:si}
const scene=await rigidScene(spec)
const {report,tracks,motion}=scene
assert.deepEqual(report.breaks[0].groups,groups)
assert.equal(report.breaks[0].partial,true)
assert.equal(report.breaks[0].separationEnergy,0)
assert.equal(report.damage.bonds.diagnostic,false)
assert.equal(report.damage.bonds.groups,undefined)
assert.equal(report.damage.bonds.components,2)
assert.ok(report.damage.remaining>0)
assert.deepEqual(report.exchange.breaks[0].groups,groups)
assert.equal(report.exchange.breaks[0].separationEnergyJ,0)
assert.equal(report.events[1].b,'fragment-12')
assert.deepEqual(report.exchange.events[1].partsB,[12])
assert.equal(tracks.length,4)
assert.equal(motion.find(j=>j.firstPart===11).rigid,motion.find(j=>j.firstPart===12).rigid)
const stamped=await rigidScene({...spec,contactWet:{body:'fragment-12',event:1,radius:.1,depth:.03}})
assert.equal(stamped.report.contact.contactWet.part,12)
near(stamped.report.contact.contactWet.center[1],50,1e-6)
assert.ok(stamped.report.contact.contactWet.center[2]<-30)
assert.deepEqual(stamped.tracks,tracks)
const quiet=await rigidScene({...spec,eventLimit:0})
assert.deepEqual(quiet.report.breaks,report.breaks)
assert.deepEqual(quiet.report.exchange.breaks,report.exchange.breaks)
for(const bad of [{groups:[[10,11],[11]]},{groups:[[10],[11]]},{groups:[[10,11,12]]},
 {partial:false},{separationEnergy:.01}]){
 const r=structuredClone(report)
 Object.assign(r.breaks[0],bad)
 assert.throws(()=>rigidExchange(r,si),/rigid exchange/)
}

// Conservation across the change of colliders. Compare with the intact
// solver *after* the same external impulse, including the off-centre spin.
function totals(bodies){
 const sums=Array(11).fill(0)
 for(const b of bodies){
   const {position:x,mass:m,velocity:v,angularVelocity:w}=b
   const angular=b.box?momentum(b):w.map(q=>q*b.inertia)
   sums[0]+=m
   for(let i=0;i<3;i++){
     const j=(i+1)%3,k=(i+2)%3
     sums[1+i]+=m*x[i]
     sums[4+i]+=m*v[i]
     sums[7+i]+=angular[i]+m*(x[j]*v[k]-x[k]*v[j])
     sums[10]+=.5*(m*v[i]**2+w[i]*angular[i])
   }
 }
 return sums
}
const whole=createGranular(recipe).prime(),partial=createBreakWorld(recipe,fracture)
for(let i=0;i<4;i++){whole.step();partial.step()}
assert.equal(partial.breaks[0].tick,4)
const reference=totals(whole.bodies)
totals(partial.bodies).forEach((v,i)=>near(v,reference[i]))
for(let tick=4;tick<32;tick++){
 partial.step()
 const [left,mid,right]=[10,11,12].map(id=>partial.bodies.find(b=>b.id==='fragment-'+id))
 near(distance(mid.position,right.position),.4)
 assert.deepEqual(mid.rotation,right.rotation)
 if(tick===31)assert.ok(distance(left.rotation,mid.rotation)>.001)
}
const reduce={positionTolerance:.01,angleTolerance:.0001}
const smaller=await rigidScene({...spec,reduce})
assert.equal(smaller.report.reduction.beforeBytes,tracks.reduce((n,t)=>n+JSON.stringify(t).length,0))
for(const s of [scene,smaller]){
 const player=createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(s))))
 for(const t of [.29,.04,.205,.311,.108,0]){
   player.sample(t)
   near(distance(player.transform(11,[0,0,0]),player.transform(12,[0,0,-40])),40)
 }
}
const {data}=await compileParticleVideo('.','.',{rigid:spec,video:{duration:1,fps:30,size:[256,256]},shots:[{count:100},{from:.2,count:100}]})
assert.equal(data.rigidTracks.length,4)
assert.deepEqual(data.acts[0].set.motion,motion)
assert.deepEqual(data.acts[1].set.motion,motion)
for(const patch of [{mode:'unknown'},{bonds:undefined},{cuts:[[.2],[.4],[]]}])
 assert.throws(()=>createBreakWorld(recipe,{...fracture,...patch}),/rigid break/)
const complete=await rigidScene({...spec,fracture:{...fracture,energyPerArea:.01}})
assert.equal(complete.report.damage.remaining,0)
assert.equal(complete.report.breaks[0].partial,undefined)
assert.ok(complete.report.breaks[0].separationEnergy>0)
console.log('Grouped fracture OK · separate colliders, conserved motion, material IDs, shared playback and exchange')
