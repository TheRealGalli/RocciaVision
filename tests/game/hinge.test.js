import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// Analytic planar references in mm, independent of the runtime transforms.
// The nominal hinge is deliberately offset from the actor's local origin.
const {sin,cos,asin,acos,atan2,hypot,PI}=Math
const rad=PI/180,pivot=[7,-4,2],halfWidth=1.5,stopRadius=1.5,gap=.05
const near=(x,y,tol=1e-8)=>assert.ok(Math.abs(x-y)<=tol,x+' vs '+y+' ± '+tol)
const query=[{pin:{actor:1,part:1},seat:{actor:1,part:2}}]
function at(angle,x,y=0){
  return [pivot[0]+x*cos(angle)-y*sin(angle),pivot[1]+x*sin(angle)+y*cos(angle),pivot[2]]
}
function post(id,angle,distance){
  return {id,anchor:at(angle*rad,distance),cylinder:{radius:stopRadius,halfHeight:2,axis:[0,0,1]}}
}
function machine({hz=120,stops=[post(4,60,28)],limited=true,requested=120,aroundX=false}={}){
  const actor={scale:.001,position:[0,0,-1],parts:[
    {id:1,anchor:pivot,cylinder:{radius:2,halfHeight:3,axis:[0,0,1]}},
    {id:2,anchor:pivot,cylinder:{radius:3.3,innerRadius:2.1,halfHeight:2.5,axis:[0,0,1]}},
    {id:3,anchor:at(0,20),box:{halfSize:[16,halfWidth,1]}},
    ...stops
  ],motion:[{firstPart:3,lastPart:3,name:'arm',pivot}],
  poses:[{driver:'cycle',period:2/hz,pose:{arm:{rotate:[0,0,requested]}}}]}
  if(limited)actor.hinge={pin:1,seat:2,arm:3,stops:stops.map(p=>p.id),minDegrees:0,maxDegrees:150,gapMetres:gap*.001}
  if(aroundX){
    // Cyclic coordinate permutation preserves handedness.
    const swap=([x,y,z])=>[z,x,y]
    for(const p of actor.parts){
      p.anchor=swap(p.anchor)
      if(p.cylinder)p.cylinder.axis=swap(p.cylinder.axis)
      if(p.box)p.box.halfSize=swap(p.box.halfSize)
    }
    actor.motion[0].pivot=swap(pivot)
    actor.poses[0].pose.arm.rotate=[requested,0,0]
  }
  return createWorld({clock:{hz},poseInterpolation:true,actors:[actor],
    boxes:[{min:[-10,-1,-10],max:[10,0,10]}]})
}
function ray(angle,x,y=0){
  const [u,v]=at(angle,x,y)
  return {from:[u*.001,.9+v*.001,0],to:[u*.001,.9+v*.001,-2],ignore:0}
}
function report(w){
  const {fits,hinges}=w.mechanics(query)
  assert.equal(fits.length,1)
  assert.equal(fits[0].fits,true)
  near(fits[0].clearance,.0001)
  near(fits[0].overlap,.005)
  assert.equal(hinges.length,1)
  assert.deepEqual([hinges[0].actor,hinges[0].arm],[1,3])
  return hinges[0]
}

test('eccentric hinge arrests at first side contact between two clear poses and returns freely',()=>{
  const arc=asin((halfWidth+stopRadius+gap)/28),limit=60*rad-arc
  const foot=28*cos(arc)
  assert.ok(foot>4&&foot<36)
  // The post is clear of the arm at both endpoints. At the intermediate
  // stop a 50 µm gap separates the two contact surfaces.
  near(28*sin(60*rad)-halfWidth-stopRadius,21.24871130596428)
  const probes=[ray(0,18),ray(limit,18),ray(120*rad,18),
    ray(limit,foot,1.475),ray(limit,foot,1.525),ray(limit,foot,1.575)]
  for(const hz of [30,120,240]){
    const w=machine({hz}),dt=1/hz
    const initial=report(w)
    near(initial.angleDegrees,0)
    assert.equal(initial.stopped,false)
    near(initial.gapMetres,(28*sin(60*rad)-halfWidth-stopRadius)*.001)
    assert.deepEqual(w.trace(probes).slice(0,3).map(h=>h.part),[3,undefined,undefined])
    w.advance(dt)
    const h=report(w)
    assert.deepEqual([h.stopped,h.stop],[true,4])
    near(h.requestedDegrees,120,.0001)
    near(h.angleDegrees,limit/rad,.0002)
    near(h.gapMetres,.00005,5e-7)
    assert.ok(h.gapMetres>0)
    const hits=w.trace(probes)
    assert.deepEqual(hits.map(hit=>hit.part),[undefined,3,undefined,3,undefined,4])
    near(hits[1].distance,.997)
    near(hits[5].distance,.996)
    w.frame(.25)
    assert.deepEqual(report(w),h)
    assert.deepEqual(w.trace(probes),hits)
    w.advance(dt)
    const home=report(w)
    near(home.angleDegrees,0)
    assert.equal(home.stopped,false)
    assert.deepEqual(w.trace(probes).slice(0,3).map(hit=>hit.part),[3,undefined,undefined])
  }
})

test('without the hinge the original 120 degree pose is preserved',()=>{
  const w=machine({limited:false})
  w.advance(1/120)
  const hits=w.trace([ray(120*rad,18),ray(0,18),ray(60*rad,28)])
  assert.deepEqual(hits.map(h=>h.part),[3,undefined,4])
})

test('the first of several stops wins in angular order, independent of list order',()=>{
  const expected=37-asin((halfWidth+stopRadius+gap)/20)/rad
  for(const reverse of [false,true]){
    const stops=[post(4,60,28),post(5,37,20)]
    const w=machine({stops:reverse?stops.reverse():stops})
    w.advance(1/120)
    const h=report(w)
    assert.deepEqual([h.stopped,h.stop],[true,5])
    near(h.angleDegrees,expected,.0002)
    near(h.gapMetres,.00005,5e-7)
  }
})

test('an outer corner reaches the post even when the centre projects beyond the arm',()=>{
  const distance=37,corner=hypot(36,halfWidth),reach=stopRadius+gap
  const angle=60*rad-atan2(halfWidth,36)-acos((distance**2+corner**2-reach**2)/(2*distance*corner))
  const x=distance*cos(60*rad-angle),y=distance*sin(60*rad-angle)
  assert.ok(x>36&&y>halfWidth)
  near(hypot(x-36,y-halfWidth),reach)
  const w=machine({stops:[post(4,60,distance)]})
  w.advance(1/120)
  const h=report(w)
  assert.deepEqual([h.stopped,h.stop],[true,4])
  near(h.angleDegrees,angle/rad,.001)
  near(h.gapMetres,.00005,5e-7)
  assert.equal(w.trace([ray(angle,35,1.4)])[0].part,3)
})

test('the same fit and gap survive a change of pin axis and a shorter free stroke',()=>{
  const moving=machine({aroundX:true,requested:15})
  moving.advance(1/120)
  const free=report(moving)
  assert.equal(free.stopped,false)
  near(free.angleDegrees,15)
  near(free.gapMetres,(28*sin(45*rad)-halfWidth-stopRadius)*.001)
  const limited=machine({aroundX:true})
  limited.advance(1/120)
  const h=report(limited)
  assert.equal(h.stop,4)
  near(h.angleDegrees,60-asin((halfWidth+stopRadius+gap)/28)/rad,.0002)
  near(h.gapMetres,gap*.001,5e-7)
})

test('the mechanism refuses initial intersection, duplicate stops and invalid seat requests',()=>{
  assert.throws(()=>machine({stops:[post(4,0,16)]}),/hinge/)
  assert.throws(()=>machine({stops:[post(4,60,28),post(4,45,20)]}),/hinge|body part/)
  const w=machine()
  const before=report(w)
  for(const seat of [{actor:1,part:999},{actor:7,part:2},{actor:1,part:3}]){
    assert.throws(()=>w.mechanics([{pin:query[0].pin,seat}]))
    assert.deepEqual(report(w),before)
  }
})
