// CPU only. Independent measurements on the resulting joint coordinates.
import assert from 'node:assert/strict'
import {chainConfig,chainDynamics} from '../../engine/core/rig-chain-dynamics.js'
import {compileRig,sampleRig,writeRigRows} from '../../engine/core/motion-rig.js'
import {FIBER_HZ} from '../../engine/core/motion-rig-physics.js'

const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const base={name:'a',root:[0,0,0],target:[120,0,0],pole:[0,100,0],radius:3,lengths:[40,40,40]}
const zero=[0,0,0]
const spec=(physics,fields={})=>({kind:'rig',chains:[{...base,...fields,physics}]})
const clock={from:0,hits:[],duration:4,progress:t=>Math.min(1,t/4),kick:()=>0}
function exercise(physics={},fields={},hits=[]){
 const rig=compileRig(spec(physics,fields))
 assert.equal(rig.physical,true)
 const timing={...clock,hits}
 const sim=chainDynamics(rig,timing,sampleRig)
 function pose(t,measure){
   const p=sampleRig(rig,clock.progress(t),0)
   sim.at(t,p,measure)
   return p.poses.get('a')
 }
 return {pose,cacheInfo:sim.cacheInfo,rig,timing}
}

assert.equal(FIBER_HZ,120)
assert.equal(chainConfig(undefined),undefined)
assert.equal(compileRig(spec(undefined)).physical,false)
for(const invalid of [null,false,[],{wrong:0},{damping:-1},{damping:Infinity},{mass:0},
  {floor:NaN},{iterations:3.5},{iterations:1},{stiffness:1.1},{pinTip:1},{impulse:[0,0,3001]},
  {gravity:[0,1]},{gravity:[0,0,5001]},{gravity:[1,,2]},{maxBend:9},{maxBend:176},{maxBend:null}]){
 assert.throws(()=>chainConfig(invalid),/chain physics/)
}
assert.throws(()=>exercise({pinTip:true},{target:[130,0,0]}),/unreachable/)
const conflict=exercise({floor:0})
let blocked
conflict.pose(0,m=>blocked=m.maxPenetration)
assert.equal(blocked,1.32*base.radius)

// Small-angle single mass pendulum with a fixed pin. Analytical period
// provides an independent time and gravity check separate from the rig.
const L=150,theta=.04,period=2*Math.PI*Math.sqrt(L/680)
const pendulum=exercise({damping:0},{lengths:[L],target:[L*Math.sin(theta),-L*Math.cos(theta),0]})
let left,right
for(let i=1;i<=360;i++){
 const x=pendulum.pose(i/120).joints[1][0]
 if(!left&&x<=0)left=i/120
 if(left&&x>0){right=i/120;break}
}
const observed=2*(right-left)
assert(Math.abs(observed-period)<2/120)

const falling=exercise()
assert(falling.pose(1).joints[3][1]<-90)
assert(falling.pose(4).joints[3][1]<-115)
const damped=exercise({damping:30})
assert(damped.pose(.25).joints[3][1]>falling.pose(.25).joints[3][1])
const impulse=mass=>exercise({gravity:zero,mass,impulse:[0,0,200]}, {}, [[.2,1]])
const light=impulse(.5),heavy=impulse(2)
assert.deepEqual(light.pose(.2).joints[3],base.target)
assert(light.pose(.25).joints[3][2]>3*heavy.pose(.25).joints[3][2])
const bend=stiffness=>exercise({stiffness,gravity:zero},{target:[80,0,0]}).pose(.5).joints[3][0]
assert(bend(.9)>bend(0)+10)

const moving={root:[[0,0,20,0],[.5,50,45,20],[1,-10,0,-15]],target:[[0,80,40,20],[.5,110,15,-20],[1,80,0,0]],lengths:[25,35,18,22,32]}
const free={...moving,target:moving.target[0].slice(1)}
const options={gravity:[0,-680,25],floor:-30,stiffness:.1,impulse:[15,-30,20]}
const hits=[[.8,1],[1.5,.9]]
let edge=0,penetration=0,orthogonal=0,normalStep=0
for(const pinTip of [false,true]){
 const {pose,cacheInfo,rig}=exercise({...options,pinTip},pinTip?moving:free,hits)
 let prev
 for(let i=0;i<=680;i++){
   const t=i/170
   const frame=pose(t,m=>{
     assert.equal(m.chain,'a')
     assert(m.maxEdgeError<1e-8&&m.maxPenetration<1e-8)
   })
   const {joints,axesZ}=frame
   const original=sampleRig(rig,t/4).poses.get('a')
   assert(distance(joints[0],original.joints[0])<1e-10)
   if(pinTip)assert(distance(joints.at(-1),original.tip)<1e-9)
   for(let k=0;k<joints.length;k++){
     const p=joints[k]
     assert(p.every(Number.isFinite))
     penetration=Math.max(penetration,options.floor+base.radius*1.32-p[1])
     assert(Math.abs(Math.hypot(...axesZ[k])-1)<1e-10)
     if(prev)normalStep=Math.max(normalStep,distance(axesZ[k],prev.axesZ[k]))
     if(k===moving.lengths.length)continue
     edge=Math.max(edge,Math.abs(distance(p,joints[k+1])-moving.lengths[k]))
     const dot=axesZ[k].reduce((s,z,j)=>s+z*(joints[k+1][j]-p[j]),0)
     orthogonal=Math.max(orthogonal,Math.abs(dot))
   }
   prev=frame
 }
 const info=cacheInfo()
 assert(info.checkpoints<=64&&info.recent<=16&&info.arrayBytes<16384)
 // Multiple seeks, including an off-grid sample and a repeated frame after a
 // reverse seek. Mutating a returned pose must not corrupt a checkpoint.
 const expected=pose(3.127)
 pose(3.127).joints[1][0]=123456
 pose(.01);pose(1.035)
 assert.deepEqual(pose(3.127),expected)
 const exact=Array.from({length:24},(_,k)=>pose(k/6))
 for(const fps of [24,30,60]){
   const fresh=exercise({...options,pinTip},pinTip?moving:free,hits)
   for(let i=0;i<4*fps;i++){
     const frame=fresh.pose(i/fps)
     if(i%(fps/6)===0)assert.deepEqual(frame,exact[i/(fps/6)])
   }
 }
}
assert(edge<1e-8&&penetration<1e-8&&orthogonal<1e-8&&normalStep<.1)

// Check angular constraints from chord lengths by the cosine rule, including
// the reversal of a 3D pin and the middle of interpolated shutter samples.
function worstBend(joints){
 let worst=0
 for(let i=1;i<joints.length-1;i++){
   const a=distance(joints[i-1],joints[i]),b=distance(joints[i],joints[i+1]),c=distance(joints[i-1],joints[i+1])
   const cosine=(c*c-a*a-b*b)/(2*a*b)
   worst=Math.max(worst,Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI)
 }
 return worst
}
const folded={lengths:[40,40],target:[0,0,0]}
assert(worstBend(exercise({gravity:zero},folded).pose(0).joints)>179)
for(const maxBend of [10,175]){
 const {pose}=exercise({maxBend,gravity:zero},folded)
 assert(worstBend(pose(0).joints)<=maxBend+1e-8)
}
const impossible=exercise({maxBend:45,pinTip:true},{...folded,target:[40,0,0]})
let residual
const fixed=impossible.pose(.51,m=>residual=m.maxBendError)
assert(Math.abs(residual-75)<1e-8)
assert(distance(fixed.joints.at(-1),[40,0,0])<1e-10)
assert(Math.abs(worstBend(fixed.joints)-120)<1e-8)
let angularError=0
for(const [pinTip,maxBend] of [[false,30],[true,90]]){
 const {pose}=exercise({...options,pinTip,maxBend},{...(pinTip?moving:free),links:true},hits)
 let reached=0
 for(let k=0;k<=400;k++){
   const t=k/100
   let metrics
   const {joints}=pose(t,m=>metrics=m)
   const angle=worstBend(joints)
   reached=Math.max(reached,angle)
   assert(Math.abs(Math.max(0,angle-maxBend)-metrics.maxBendError)<1e-7)
   assert(metrics.maxPenetration<1e-8&&metrics.maxEdgeError<1e-8)
   angularError=Math.max(angularError,angle-maxBend)
 }
 assert(reached>maxBend-.1)
}
assert(angularError<1e-7)

// Verify the matrices used by the renderer. The rows for a static shape
// map points and directions in the bind pose into the simulated pose.
const rig=compileRig(spec(options,free))
const sim=exercise(options,free,hits)
for(const t of [0,.5,2,3.127,.5,1.5]){
 const rows=[]
 writeRigRows(rows,0,rig,key=>key==='p'?t/4:0,{...clock,time:t,hits})
 const p=sim.pose(t)
 for(const part of rig.parts.filter(o=>o.type==='joint')){
   const offset=4*part.id
   const rest=rig.rest.frames[part.id]
   const transform=(v,w)=>[1,2,3].map(k=>{
     const [a,b,c,d]=rows[offset+k]
     return a*v[0]+b*v[1]+c*v[2]+d*w
   })
   const center=transform(rest.center,1)
   assert(distance(center,p.joints[part.index])<1e-8)
   const z=transform(rest.axes[2],0)
   assert(distance(z,p.axesZ[part.index])<1e-8)
 }
}
console.log('Rigid chain dynamics CPU', {period,observed,edge,penetration,orthogonal,normalStep,angularError,residual})

// Last two links can still need to turn after the floor projection. Check
// the whole bend cone even at a currently feasible downward inclination.
const floorStudy=exercise({floor:-160,maxBend:48,selfContact:true,iterations:16,gravity:[0,-760,0],damping:1.1},{
 links:true,root:[[0,-100,130,0],[.2,45,95,20],[.46,-30,42,-55],[.72,35,135,0],[1,35,135,0]],
 lengths:Array(8).fill(42),target:[236,130,0],pole:[0,420,0],radius:10
})
for(let i=0;i<=960;i++){
 const p=floorStudy.pose(i/240,m=>assert(m.maxPenetration<1e-8&&m.maxEdgeError<1e-8))
 assert(worstBend(p.joints)<48+1e-8)
}
