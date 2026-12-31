// CPU. The independent, conservative fiberCheck bounds the linear sweep.
// Never use the solver's own distance routine as its only oracle.
import assert from 'node:assert/strict'
import {compileRig,sampleRig,writeRigRows} from '../../engine/core/motion-rig.js'
import {fiberSimulation} from '../../engine/core/motion-rig-physics.js'
import {checkFiberPair} from '../../engine/core/fiber-check.js'
const pairRig=(z,end=z)=>({
   kind:'rig',chains:[
     {name:'a',root:[-100,0,0],target:[100,0,0],pole:[0,50,0],lengths:[200]},
     {name:'b',root:[[0,0,-100,z],[1,0,-100,end]],target:[[0,0,100,z],[1,0,100,end]],pole:[100,0,0],lengths:[200]}],
   fibers:['a','b'].map(id=>({from:id+':0',to:id+':1',spread:0,
     physics:{contacts:true,gravity:[0,0,0],slack:1,segments:5,radius:2,stiffness:0}}))
 })

const check=(spec,ticks=1)=>checkFiberPair(compileRig(spec),{pair:[0,1],ticks})
const clock={from:0,hits:[],progress:t=>Math.min(1,t*120),kick:()=>0,duration:1/120}
const simulation=spec=>fiberSimulation(compileRig(spec),clock,sampleRig)
for(const [z,status] of [[0,'touch'],[3.9,'touch'],[4,'touch'],[4.1,'clear']]){
 const report=check(pairRig(z))
 assert.equal(report.status,status)
 assert(report.lowerBound>=-1e-6)
 if(status==='clear')assert(Math.abs(report.clearance-.1)<1e-8)
}
const before=pairRig(-10,20)
for(const f of before.fibers)delete f.physics.contacts
assert(check(before).clearance< -3.999)
const one=pairRig(0)
delete one.fibers[1].physics.contacts
assert(check(one).clearance< -3.999)
const fast=check(pairRig(-10,20)),slow=check(pairRig(-10,20),120)
assert(fast.lowerBound>0&&slow.lowerBound>=-1e-6)
// Move the entire middle segment from one clear side to the other in
// one tick. The free strand must follow even when both endpoints miss.
const moving=pairRig(-10,10)
moving.fibers[1].physics.pins=[2,3].map(index=>({index,track:[[0,0,index*40-100,-10],[1,0,index*40-100,10]]}))
assert.equal(check(moving).status,'touch')
const sim=simulation(moving)
const final=sim.at(1/120)
assert(final[0].nodes[8]>13.9)
sim.at(0);sim.at(.5/120)
assert.deepEqual(sim.at(1/120),final)
moving.fibers[0].physics.pins=[2,3].map(index=>({index,track:[[0,index*40-100,0,0],[1,index*40-100,0,0]]}))
assert.equal(check(moving).status,'overlap')
const blocked=[]
simulation(moving).at(1/120,null,m=>blocked.push(m.blockedContact))
assert.deepEqual(blocked,[true,true])
// A sphere driven by an unrelated joint must not tunnel through the rope.
const sphere=pairRig(-10,10)
sphere.fibers.pop()
sphere.chains[1].root=[[0,0,0,-10],[1,0,0,10]]
sphere.fibers[0].physics.spheres=[{center:'b:0',radius:2}]
const [rope]=simulation(sphere).at(1/120,null,m=>assert(m.maxPenetration<1e-6))
assert(rope.nodes[8]>13.9)
// The inward-folded free third rod must clear the first one.
const folded=selfContact=>compileRig({kind:'rig',chains:[{name:'q',root:[0,0,0],target:[5,0,0],
 lengths:[40,40,40],pole:[0,120,0],radius:10,links:true,physics:{iterations:32,selfContact,gravity:[0,0,0]}}]})
function endDistance(rig){
 const rows=[]
 writeRigRows(rows,0,rig,()=>0,{...clock,time:0,measure:m=>assert(m.maxPenetration<1e-7&&m.maxEdgeError<1e-8)})
 return Math.hypot(...rows.slice(9,12).map(([a,b,c,x])=>5*a+x))
}
const foldedBefore=endDistance(folded(false)),foldedAfter=endDistance(folded(true))
assert(Math.abs(foldedBefore-5)<1e-7&&foldedAfter>=23.2)
const pin={index:1,track:[[0,0,0,0],[1,1,1,1]]}
const line=Array.from({length:6},(_,k)=>[40*k-100,0,0])
for(const physics of [{contacts:1},{contacts:false,pins:[pin]},{friction:3},{compliance:.01},{radius:0},{radius:21},
 {pins:[pin,pin]},{pins:[{...pin,index:5}]},{pins:[{...pin,to:0}]},{pins:[{...pin,track:[[1,0,0,0],[1,2,2,2]]}]},
 {segments:61},{path:line},{path:line.slice(1),slack:undefined},{path:line.toReversed(),slack:undefined}]){
 const spec=pairRig(50)
 Object.assign(spec.fibers[0].physics,physics)
 assert.throws(()=>compileRig(spec),/motion_rig/)
}
const longest=pairRig(100)
longest.fibers.pop()
Object.assign(longest.fibers[0].physics,{segments:60,radius:1})
const rig=compileRig(longest),rows=[]
writeRigRows(rows,0,rig,()=>0,{...clock,time:0})
assert(rows.length<=rig.length*4&&rows.flat().every(Number.isFinite))
console.log('Contacts CPU OK',{fast:fast.lowerBound,slow:slow.lowerBound,blocked,foldedBefore,foldedAfter})
