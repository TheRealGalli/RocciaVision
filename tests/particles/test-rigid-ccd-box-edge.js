import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
const vector=(actual,expected)=>expected.forEach((v,i)=>near(actual[i],v))

// Two square rods along X and Y, each rolled 45 degrees around its length.
// Apply the same extra rotation (1,2,3,4)/sqrt(30) to the entire experiment
// so the separating axis X cross Y is oblique in world coordinates.
const rotate=([x,y,z])=>[(2*x-10*y+11*z)/15,(14*x+5*y+2*z)/15,(-5*x+10*y+10*z)/15]
const transform=o=>({...o,position:rotate(o.position),velocity:rotate(o.velocity)})
const s=Math.sin(Math.PI/8),c=Math.cos(Math.PI/8)
const common={mass:1,friction:0,restitution:.5}
const a={...common,id:'a',size:[4,.4,.4],rotation:[c+4*s,2*c+3*s,3*c-2*s,4*c-s].map(v=>v/Math.sqrt(30))}
const b={...common,id:'b',size:[.4,4,.4],rotation:[c-3*s,2*c+4*s,3*c+s,4*c-2*s].map(v=>v/Math.sqrt(30))}
function run(A,B,reverse,linearCCD=true){
 const bodies=(reverse?[B,A]:[A,B]).map(transform)
 return createGranular({bodies,hz:10,gravity:[0,0,0],floor:null,maxSubsteps:1,linearCCD}).prime().step()
}

// In the original frame, each rod reaches .2*sqrt(2) along Z.
// The two closest edges meet at their midpoints under a common XY drift.
const span=.4*Math.SQRT2
const lower={...a,position:[0,0,-2],velocity:[1,-2,40]}
const upper={...b,position:[0,0,2],velocity:[1,-2,-40]}
const time=(4-span)/80
assert.equal(run(lower,upper,false,false).events.length,0)
for(const reverse of [false,true]){
 const w=run(lower,upper,reverse)
 assert.equal(w.stats.linearCCD.splits,1)
 assert.equal(w.stats.linearCCD.skipped,0)
 for(const body of w.bodies)assert.deepEqual(body.angularVelocity,[0,0,0])
 assert.equal(w.events.length,1)
 const [hit]=w.events
 assert.deepEqual([hit.a,hit.b],reverse?['b','a']:['a','b'])
 near(hit.time,time)
 vector(hit.normal,rotate([0,0,reverse?1:-1]))
 vector(hit.point,rotate([time,-2*time,0]))
 near(hit.speed,80)
 near(hit.impulse,60) // reduced mass .5 times (1 + restitution) times speed
}

// At t=.05 the XY offsets vanish. X and Y projections overlap and each
// diagonal face normal sees |dz|/sqrt(2) against .2 + 2/sqrt(2) + .2.
// Even the long axes alone ensure overlapping world AABBs at that time.
// Yet the gap on X cross Y remains strictly positive throughout the step.
const X=rotate([1,0,0]),Y=rotate([0,1,0])
for(const [axis,dz] of [[0,span+1e-5],[1,-1.5]]){
 assert.ok(Math.abs(dz)/Math.SQRT2 < .4+2/Math.SQRT2)
 assert.ok(Math.abs(dz)>span)
 rotate([0,0,dz]).forEach((v,i)=>assert.ok(Math.abs(v)<2*(Math.abs(X[i])+Math.abs(Y[i]))))
 const A={...a,position:[0,0,-dz/2],velocity:[0,0,0]}
 const B={...b,position:[0,0,dz/2],velocity:[0,0,0]}
 A.position[axis]=-2
 B.position[axis]=2
 A.velocity[axis]=40
 B.velocity[axis]=-40
 for(const reverse of [false,true]){
  const w=run(A,B,reverse)
  assert.equal(w.events.length,0)
  assert.equal(w.stats.linearCCD.splits,0)
  assert.equal(w.stats.linearCCD.skipped,0)
 }
}
