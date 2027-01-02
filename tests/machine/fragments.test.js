import test from 'node:test'
import assert from 'node:assert/strict'
import {fragments} from '../../engine/machine/fragments.js'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
import {compileParticleMotion} from '../../engine/core/particle-motion.js'

const eq=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
function near(a,b,tol){assert.equal(a.length,b.length); a.forEach((v,i)=>eq(v,b[i],tol))}
function transform(track,t,p){return rigidPoseMatrix(track,t).map(([a,b,c,d])=>a*p[0]+b*p[1]+c*p[2]+d)}
const trackOf=(result,i=0)=>compileRigidPose(result.set.motion[i].rigid,'fragments')
const pair={
 groups:[[0,1],[2]], positions:[[-1,0,0],[1,0,0],[0,2,0]],
 velocities:[[1,-2,0],[1,2,0],[1,3,4]], masses:[2,2,3],partIds:[9,10,1],
 gravity:[0,-10,0],scale:100,seconds:1,fps:24
}
test('native player replays a rod and a point including reverse seeks, even after JSON serialization',()=>{
 const original=structuredClone(pair)
 const r=JSON.parse(JSON.stringify(fragments(pair)))
 assert.deepEqual(pair,original)
 assert.equal(compileParticleMotion(r.set.motion).length,2)
 const [rod,point]=r.bodies
 near(rod.center,[0,0,0])
 near(rod.omega,[0,0,2])
 near(rod.momentum,[4,0,0])
 near(rod.angularMomentum,[0,0,8])
 eq(rod.rigidEnergy,10)
 near(point.omega,[0,0,0])
 const a=trackOf(r),b=trackOf(r,1)
 for(const t of [1,.25,.5,0]){
  near(transform(a,t,[100,0,0]),[100*(t+Math.cos(2*t)),100*(Math.sin(2*t)-5*t*t),0])
  near(transform(b,t,[0,200,0]),[100*t,100*(2+3*t-5*t*t),400*t])
 }
})
test('point masses at the same location and axial stretch lose only nonrigid energy',()=>{
 for(const positions of [[[2,0,0],[2,0,0]],[[1,0,0],[3,0,0]]]){
  const {bodies:[body]}=fragments({groups:[[0,1]],positions,masses:[2,1],partIds:[0,1],
    velocities:[[-1,0,0],[5,0,0]]})
  near(body.omega,[0,0,0])
  near(body.velocity,[1,0,0])
  eq(body.rigidEnergy,1.5)
  eq(body.discardedEnergy,12)
  eq(body.inputEnergy,13.5)
 }
})
test('inclined line of unequal masses removes the unobservable spin along its axis',()=>{
 const {bodies:[body]}=fragments({groups:[[0,1,2]],positions:[[4,4,0],[6,6,0],[7,7,0]],
  masses:[3,1,2],velocities:[[0,0,0],[0,0,4],[0,0,6]],partIds:[5,4,9]})
 near(body.omega,[1,-1,0])
 eq(body.discardedEnergy,0)
})
test('asymmetric top precesses while conserving measured angular momentum and energy',()=>{
 const x=[[-1,0,0],[1,0,0],[0,2,0],[0,0,3]], m=[1,2,3,4]
 // Generate a known rigid velocity at release, w = [1,2,-1].
 const velocities=x.map(([a,b,c])=>[2*c+b,-a-c,b-2*a])
 const r=fragments({positions:x,velocities,masses:m,groups:[[0,1,2,3]],partIds:[0,1,2,3],
   gravity:[0,0,0],fps:480,seconds:.5})
 const tr=trackOf(r),body=r.bodies[0]
 near(body.omega,[1,2,-1])
 eq(body.discardedEnergy,0)
 const h=1/480
 for(const t of [.125,.25,.375]){
  const p=[0,0,0],L=[0,0,0]
  let energy=0
  for(const [i,point] of x.entries()){
   const x0=transform(tr,t,point),right=transform(tr,t+h,point),left=transform(tr,t-h,point)
   const v=right.map((n,k)=>(n-left[k])/(2*h))
   for(let j=0;j<3;j++){
    const a=(j+1)%3,b=(j+2)%3
    p[j]+=m[i]*v[j]
    L[j]+=m[i]*(x0[a]*v[b]-x0[b]*v[a])
    energy+=.5*m[i]*v[j]**2
   }
  }
  near(p,body.momentum)
  near(L,[12+36,2+4+72,-1-2-12],.003)
  eq(energy,body.inputEnergy,.003)
 }
})
test('non-consecutive IDs do not animate unrelated parts and sample times end exactly once',()=>{
 const r=fragments({...pair,partIds:[3,6,5],fps:100,seconds:.14})
 assert.deepEqual(r.set.motion.map(x=>[x.firstPart,x.lastPart]),[[3,3],[6,6],[5,5]])
 assert.equal(compileParticleMotion(r.set.motion).length,3)
 assert.equal(trackOf(r).times.length,15)
 assert.equal(trackOf(r).times.at(-1),.14)
 const partial=fragments({...pair,seconds:.017,fps:30})
 assert.deepEqual([...trackOf(partial).times],[0,.017])
})
test('invalid inputs, undersampling and oversized outputs fail explicitly',()=>{
 for(const patch of [{groups:[[0,1]]},{groups:[[0,2],[2]]},{groups:[[-1,1,2]]},
   {masses:[1,0,3]},{scale:0},{partIds:[1,1,2]},{gravity:[0,Infinity,0]},
   {fps:0},{fps:481},{seconds:0},{seconds:900,fps:480},{extra:1},
   {positions:[,pair.positions[1],pair.positions[2]]},{gravity:null}]){
  assert.throws(()=>fragments({...pair,...patch}),/fragments/)
 }
 assert.throws(()=>fragments({...pair,velocities:[[0,-90,0],[0,90,0],[0,0,0]]}),/fps/)
 assert.throws(()=>fragments({...pair,get scale(){assert.fail()}}),/invalid/)
})
