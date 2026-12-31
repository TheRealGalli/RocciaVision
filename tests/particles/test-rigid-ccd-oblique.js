// One coarse tick crosses the entire fixed box. All reference geometry
// is specified in box coordinates, independent of the sweep implementation.
import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'

const near=(x,y,tol=1e-7)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const box={id:'box',size:[1,1.5,1.2],position:[1,-2,.5],rotation:[0,0,1,2],
 fixed:true,friction:0,restitution:.5}
// Normalizing (0,0,1,2) gives cos(theta)=3/5 and sin(theta)=4/5.
const rotate=([x,y,z])=>[.6*x-.8*y,.8*x+.6*y,z]
const point=v=>rotate(v).map((x,i)=>x+box.position[i])
const speed=40,radius=.25,mass=1.5
function shot(y,vy,reverse=false,continuous=true){
 const ball={id:'ball',position:point([-2,y,.1]),velocity:rotate([speed,vy,0]),
   radius,mass,restitution:.5,friction:0}
 const w=createGranular({hz:10,gravity:[0,0,0],floor:null,maxSubsteps:1,
   ...(continuous?{linearCCD:true}:{}),bodies:reverse?[box,ball]:[ball,box]}).prime()
 w.step()
 return {events:w.events,ball:w.bodies.find(b=>b.id==='ball')}
}

function impact({events,ball},time,normal,normalSpeed){
 assert.equal(events.length,1)
 const [hit]=events
 assert.deepEqual([hit.a,hit.b].sort(),['ball','box'])
 near(hit.time,time,1e-8)
 near(hit.speed,normalSpeed,1e-5)
 const impulse=mass*(1+.5)*normalSpeed
 near(hit.impulse,impulse,2e-5)
 const outward=rotate(normal)
 for(let i=0;i<3;i++){
   near(hit.normal[i]*(hit.a==='ball'?1:-1),outward[i],1e-6)
   near(ball.angularVelocity[i],0)
 }
}

// Discrete sampling misses both crossings, with the centre at x=+2.
for(const [y,vy] of [[0,4],[.9,0]])assert.equal(shot(y,vy,false,false).events.length,0)
const face=shot(0,4)
impact(face,(2-.5-radius)/speed,[-1,0,0],speed)
rotate([-20,4,0]).forEach((v,i)=>near(face.ball.velocity[i],v))

// The horizontal chord to the leading edge is .2, not the full radius.
// The closest point lies on the edge x=-.5, y=.75, inside the Z span.
const dy=.9-.75,dx=Math.sqrt(radius**2-dy**2)
const edge=shot(.9,0,true)
impact(edge,(2-.5-dx)/speed,[-dx/radius,dy/radius,0],speed*dx/radius)

// Clearance is positive throughout even though world-axis bounds overlap.
const miss=shot(.75+radius+1e-6,0)
assert.equal(miss.events.length,0)
rotate([speed,0,0]).forEach((v,i)=>near(miss.ball.velocity[i],v))
point([2,1+1e-6,.1]).forEach((v,i)=>near(miss.ball.position[i],v))
console.log('✓ Oblique CCD face and edge times',face.events[0].time,edge.events[0].time,'and near miss')
