import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
// Rods along X and Y, each rolled 45 degrees. Tilt the entire setup
// around Y and then Z so X cross Y becomes (12,9,20)/25 in world space.
const angle=Math.atan2(3,4)*180/Math.PI
const world=(x,z)=>[(16*x+12*z)/25,(12*x+9*z)/25,(-15*x+20*z)/25]
const drift=[1,-2,3]
const joints=[
 {part:'rail',drive:'p',shift:drift},
 {part:'slider',drive:'p',shift:world(10,0).map((v,i)=>v+drift[i])}
]
function surface(parts,name,id,point,local,p){
 const part=parts[id]
 assert.equal(part.name,name)
 assert.equal(local.length,3)
 assert.equal(point.length,3)
 // Undo the translation, common tilt and individual 45-degree roll.
 const [u,v,w]=point.map((t,i)=>t-part.at[i]-p*joints[id].shift[i])
 const x=(16*u+12*v-15*w)/25,y=(-15*u+20*v)/25,z=(12*u+9*v+20*w)/25
 const k=Math.SQRT1_2
 const expected=name==='rail'?[x,(y+z)*k,(z-y)*k]:[(x-z)*k,y,(x+z)*k]
 expected.forEach((value,i)=>near(local[i],value))
 // All coordinates inside the box and at least one on a face.
 near(Math.max(...local.map((t,i)=>Math.abs(t)-part.size[i]/2)),0)
}
function verify(gap,p,status){
 const dz=.4*Math.SQRT2+gap
 const design={unit:'mm',parts:[
  {name:'rail',size:[4,.4,.4],rotate:[45,angle,angle],at:[0,0,0]},
  {name:'slider',size:[.4,4,.4],rotate:[0,45+angle,angle],at:world(-4,dz)}
 ]}
 for(const [a,b] of [['rail','slider'],['slider','rail']]){
  const motionCheck={pairs:[{a,b}],samples:2,sweep:true,witness:true}
  const check=design3d({design,joints,motionCheck}).motionCheck
  assert.equal(check.status,'sampledClear')
  const {sweep}=check
  assert.equal(sweep.tested,1)
  assert.equal(sweep.unresolved,0)
  assert.equal(sweep.status,status)
  assert.deepEqual([sweep.minimum.a,sweep.minimum.b],[a,b])
  near(sweep.minimum.gap,gap)
  near(sweep.minimum.p,p)
  assert.ok(sweep.witness)
  const {pointA,pointB,normal,localA,localB,partA,partB}=sweep.witness
  surface(design.parts,a,partA,pointA,localA,p)
  surface(design.parts,b,partB,pointB,localB,p)
  // At a tie either separating normal may be returned.
  assert.equal(normal.length,3)
  near(Math.hypot(...normal),1)
  normal.forEach((n,i)=>near(pointB[i]-pointA[i],gap*n))
 }
}

// In the common frame x = -4 + 10p. The two nearest long edges have
// vertical gap g = dz - .4*sqrt(2). All six face projections overlap at
// x=0, yet the cross axis Z separates the rods when g is positive.
// The Euclidean gap first equals g at x=-2, where the edge spans meet.
verify(.125,.2,'clear')

// For g<0 the signed minimum starts later. Near x=-2 the only competing
// axis is the slider face (-1,0,1)/sqrt(2), with gap (-x-2+g)/sqrt(2).
// The other faces and the remaining cross axes overlap more deeply.
// Equating that face gap to g gives x = -2 - (sqrt(2)-1)*g.
verify(-.125,(2+.125*(Math.SQRT2-1))/10,'interference')
