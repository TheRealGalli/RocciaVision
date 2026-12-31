import assert from 'node:assert/strict'
import {designContact} from '../../engine/design-contact.js'

const origin=[0,0,0],xyz=[[1,0,0],[0,1,0],[0,0,1]]
const box=(center=origin,size=[2,2,2],axes=xyz)=>({size,center,axes})
const ball=(center=origin,radius=1)=>({center,radius,axes:xyz})
const cylinder=(center=origin,radius=1,height=2,innerRadius=0,axes=xyz)=>({center,radius,height,innerRadius,axes})
const mul=(a,s)=>a.map(v=>v*s)
const r=Math.SQRT1_2
const turn=[[r,r,0],[-r,r,0],[0,0,1]]
function check(a,b,gap,method){
 for(const [x,y] of [[a,b],[b,a]]){
  const result=designContact(x,y)
  if(method)assert.equal(result.method,method)
  if(gap===null)assert.equal(result.gap,null)
  else {
   assert(Number.isFinite(result.gap))
   assert(Math.abs(result.gap-gap)<=2e-12*Math.max(1,Math.abs(gap)),JSON.stringify({a,b,result,gap}))
  }
 }
}

// Full versus bored sections, cap corners and entirely enclosed objects.
check(ball(),ball([0,3,4],2),2)
check(ball(),box(),-2)
check(ball([3,3,2],2),box(),1)
check(ball([0,Math.SQRT2+1,0]),box(origin,[2,2,4],turn),0)
check(ball(),cylinder(),-2)
const ring=cylinder(origin,5,4,3)
check(ball(),ring,2)
check(ball([2,0,0]),ring,0)
check(ball([4,0,0]),ring,-2)
check(ball([1,4,0]),ring,Math.sqrt(8)-1)
check(ball([0,2,0]),cylinder(origin,1,2,0,turn),2-Math.SQRT2-1)

check(ring,cylinder(origin,2,6,1),1)
check(ring,cylinder([1,0,0],2),0)
check(ring,cylinder([1.25,0,0],2),-.25)
check(ring,cylinder([4,3,0]),0)
check(ring,cylinder([9,7,0]),5)
check(ring,cylinder([0,4,0],2,2,0,[xyz[0],mul(xyz[1],-1),mul(xyz[2],-1)]),Math.SQRT2)
check(cylinder(origin,3,4,1),cylinder(origin,3,4,1),-2)
check(ring,box(),3-Math.SQRT2)
check(ring,box(origin,[3.6,2,4.8]),0)
check(ring,box([4,3,0]),0)
check(ring,box([9,7,0]),5)
check(ring,box([9,0,9]),Math.hypot(8,8)-5)
check(cylinder(origin,1,2,0,[xyz[2],xyz[0],xyz[1]]),box([3,0,0]),1)

// Diagonal separation exceeds the largest one-axis clearance.
check(box(),box([5,6,0]),5,'aligned-boxes')
check(box(),box([1,1,0]),-1)
check(box(),box([2,0,0]),0)
check(box(),box([5,0,4],[2,2,2],turn),Math.hypot(4-Math.SQRT2,2),'oriented-boxes')
check(box(),box([1+Math.SQRT2,0,0],[2,2,2],turn),0)
check(box(),box([1,0,0],[2,2,2],turn),-Math.SQRT2)

// Long skew beams with overlapping face projections. Only the common
// normal of their long edges detects the gap.
const oblique=[mul([1,1,1],1/Math.sqrt(3)),[r,-r,0],mul([1,1,-2],1/Math.sqrt(6))]
const beam=[8,.2,.2],span=.1*(Math.SQRT2+.5+Math.sqrt(3)/2)
for(const clearance of [-.01,0,1e-8,.41]){
 const d=mul([0,-r,r],span+clearance)
 check(box(origin,beam),box(d,beam,oblique),clearance)
}

// Skew-cylinder bounds never turn an inconclusive test into a collision.
check(cylinder(origin,1,2,0,turn),box(),null,'separation-bound')
check(cylinder(origin,1,2,0,turn),ring,2-r,'separation-bound')
check(cylinder(origin,3,2,0,turn),ring,null,'separation-bound')
check(cylinder(origin,1,2,0,turn),box([0,0,2+Number.EPSILON*2]),null,'separation-bound')
check(cylinder(origin,1,2,0,turn),box([0,0,3]),1,'separation-bound')
check(cylinder(origin,1,2,0,turn),cylinder([0,0,3]),1,'separation-bound')

// Same nominal assembly in metres and millimetres after a rigid rotation.
for(const u of [.001,1,1000]){
 const d=mul(oblique[0],u*7)
 check(cylinder(origin,5*u,4*u,3*u,oblique),box(d,[2*u,2*u,2*u],oblique),u)
 check(cylinder(origin,5*u,4*u,3*u,oblique),cylinder(d,u,2*u,0,oblique),u)
}
console.log('design contact OK · solid and hollow sections, skew edges, aligned boxes and conservative bounds')
