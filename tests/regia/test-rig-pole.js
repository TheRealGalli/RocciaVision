import assert from 'node:assert/strict'
import {nearPole,stableNormal} from '../../engine/core/rig-pole.js'
import {compileRig,sampleRig,solveRigChain} from '../../engine/core/motion-rig.js'

const len=v=>Math.hypot(...v)
const gap=(a,b)=>len(a.map((x,k)=>x-b[k]))
const unit=v=>v.map(x=>x*(1/len(v)))
const dot=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const O=[0,0,0]
const checkFrame=(axis,z)=>{
 assert.ok(z.every(Number.isFinite))
 assert.ok(Math.abs(len(z)-1)<1e-12)
 assert.ok(Math.abs(dot(z,axis))<1e-12)
}
for(const v of [[1,0,0],[0,1,0],[0,0,1],[2,3,7],[-2,3,7],[-2,-3,-7]]){
 const axis=unit(v)
 for(const g of [O,[1e-12,0,0],[0,1e-12,0],v,v.map(x=>-x),[2,-3,7],[1,1,0],[5,7,3]]){
  const n=stableNormal(axis,g)
  checkFrame(axis,n)
  if(!nearPole(axis,g))assert.deepEqual(n,unit(cross(axis,g)))
 }
}
// Regression. A 0.0002-unit offset around the pole flipped a pair of
// length-100 links by almost 160 units, with zero measured tip error.
const solve=(y,s=1,sign=1)=>solveRigChain(O,[100*s,100*s],[120*sign*s,y*s,0],[250*s,0,0])
const jump=gap(solve(-.0001).joints[1],solve(.0001).joints[1])
assert.ok(jump<.0003,'unexpected elbow displacement '+jump)
let maxStep=0,maxError=0
for(const sign of [-1,1])for(const scale of [.01,1,3]){
 let last
 for(let k=-800;k<=800;k++){
  const y=k/100
  const pose=solve(y,scale,sign)
  const [a,b,c]=pose.joints
  checkFrame(unit(c),pose.z)
  maxError=Math.max(maxError,Math.abs(gap(a,b)-100*scale),Math.abs(gap(b,c)-100*scale),pose.error)
  if(last)maxStep=Math.max(maxStep,gap(b,last)/scale)
  last=b
  if(Math.abs(y)<.1)assert.ok(pose.singular)
  if(Math.abs(y)>6.1){
   assert.ok(!pose.singular)
   assert.deepEqual(pose.z,unit(cross(unit([120*sign*scale,y*scale,0]),[250*scale,0,0])))
  }
 }
}
assert.ok(maxStep<.7,'secondary flip '+maxStep)
assert.ok(maxError<1e-9)
for(const [lengths,d,want] of [[[140,60],0,80],[[140,60],.1,79.9],[[100,100],201,1],[[100,100],200,0]]){
 const q=solveRigChain(O,lengths,[d,0,0],O)
 assert.ok(q.singular)
 assert.ok(Math.abs(q.error-want)<1e-10)
 for(const [k,l] of lengths.entries())assert.ok(Math.abs(gap(q.joints[k],q.joints[k+1])-l)<1e-10)
}
// A world-up projection varies slightly with tilt. Its angle can cross
// the seam halfway through a straight oblique motion. Test both sides.
let obliqueStep=0
for(const sign of [-1,1])for(const offset of [-.0003,0,.0003]){
 const theta=Math.PI/4+offset
 let last
 for(let k=-700;k<=700;k++){
  const y=k*.01
  const {joints}=solveRigChain(O,[100,100],[120*sign,y*Math.cos(theta),y*Math.sin(theta)],[250,0,0])
  if(last)obliqueStep=Math.max(obliqueStep,gap(joints[1],last))
  last=joints[1]
 }
}
assert.ok(obliqueStep<.85,'oblique flip '+obliqueStep)
const spec={kind:'rig',chains:[{name:'elbow',root:O,lengths:[100,100],target:[[0,120,-.0001,0],[1,120,.0001,0]],pole:[250,0,0]}]}
const rig=compileRig(spec)
const poses=Array.from({length:121},(_,i)=>sampleRig(rig,i/120))
const reopened=compileRig(JSON.parse(JSON.stringify({...spec,bind:rig.rest.frames})))
for(let k=0;k<121;k++){
 const i=k*31%121
 assert.deepEqual(sampleRig(reopened,i/120),poses[i])
 assert.ok(gap(poses[i].poses.get('elbow').joints[1],poses[0].poses.get('elbow').joints[1])<.0003)
}
console.log('IK pole', {jump,maxStep,obliqueStep,maxError,seek:poses.length})
