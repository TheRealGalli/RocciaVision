import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const angle=(y,x)=>Math.atan2(y,x)*180/Math.PI
const A={name:'a',at:[3,-7,11],size:[6,10,14],rotate:[angle(3,4),angle(4,3),angle(5,12)]}
const B={name:'b',size:[4,6,8],rotate:[angle(-4,3),angle(-5,12),angle(-3,4)]}
// Local axes in the assembly frame, scaled by 325. These are exact
// products of rotations from the 3-4-5 and 5-12-13 triangles.
const U=[[180,75,-260],[44,300,117],[267,-100,156]]
const V=[[240,-180,125],[197,96,-240],[96,253,180]]
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const world=(basis,local)=>[0,1,2].map(k=>basis.reduce((s,u,i)=>s+local[i]*u[k],0)/325)

// The witness points are on supporting planes normal to n. Set their
// difference to n at p0. For a tangential relative velocity the planes
// stay |n| apart throughout. Thus p0 attains the global lower bound,
// without relying on the engine's static clearance or time sampling.
function check(localA,localB,n,v,p0){
 const a=world(U,localA),b=world(V,localB),drift=[1,2,-3]
 assert(dot(n,v)===0||p0===1&&dot(n,v)<0)
 for(let i=0;i<3;i++){
   assert.equal(localA[i],Math.sign(dot(n,U[i]))*A.size[i]/2)
   assert.equal(localB[i],dot(n,V[i])?-Math.sign(dot(n,V[i]))*B.size[i]/2:0)
 }
 const at=A.at.map((x,i)=>x+a[i]-b[i]+n[i]-p0*v[i])
 const design={unit:'mm',parts:[A,{...B,at}]}
 const joints=[{part:'a',shift:drift},{part:'b',shift:drift.map((x,i)=>x+v[i])}]
 for(const [a,b] of [['a','b'],['b','a']]){
   const motionCheck={pairs:[{a,b}],samples:2,sweep:true}
   const {sweep}=design3d({design,joints,motionCheck}).motionCheck
   assert.equal(sweep.status,'clear')
   assert.equal(sweep.tested,1)
   assert.equal(sweep.unresolved,0)
   assert(Math.abs(sweep.minimum.gap-Math.hypot(...n))<1e-8,JSON.stringify(sweep.minimum))
   assert(Math.abs(sweep.minimum.p-p0)<1e-8,JSON.stringify(sweep.minimum))
 }
}

// Two unique supporting vertices, minimum separation 7 mm.
check([-3,-5,7],[-2,3,-4],[2,-3,6],[3,4,1],.37)
// A vertex against the midpoint of the B.X edge. The tangential
// velocity is not parallel to that edge, so the minimum is unique.
check([3,5,7],[0,-3,-4],[3,4,0],[4,-3,1],.61)
// A closing normal component keeps the support planes farther apart
// until the last instant, where the corner distance reaches 7 mm.
check([-3,-5,7],[-2,3,-4],[2,-3,6],[1,7,-5],1)
console.log('Oblique box clearance OK · vertex pair, vertex-edge and endpoint minima')
