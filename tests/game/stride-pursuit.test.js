import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

function near(actual,expected,eps=1e-8){
 if(Math.abs(actual-expected)>eps||!Number.isFinite(actual))assert.fail(actual+' vs '+expected)
}

// Run XYZ pursuit along Z, with a lateral approach. XY stays at Z=0.25.
// The 2 m wave drives a local lift and a corresponding collision sphere.
function pursuit(hz,dimension,down=false,low=-1.42,high=5.52){
 const xy=dimension===2,k=xy?0:2
 const place=(along,y,across=0)=>xy?[along,y,.25]:[across,y,along]
 const size=(along,height)=>xy?[along,height,3]:[3,height,along]
 const elements=[
  {id:'flight',center:place(1.92,1.2),dimensions:size(3.84,2.4),stairs:{count:12,axis:xy?'x':'z'}},
  {id:'floor',center:place(-3,-.1),dimensions:size(6,.2),attach:{to:'flight',anchor:'stairsStart'}},
  {id:'top',center:place(6.84,2.3),dimensions:size(6,.2),attach:{to:'flight',anchor:'stairsEnd'}}
 ]
 const start=down?place(high,2.4,.25):place(low,0,.25)
 const end=down?place(low,0):place(high,2.4)
 const w=createWorld({dimension,clock:{hz},bodyContacts:true,elements,
  player:{position:end,health:1e6},actors:[{
   position:start,ai:{style:'pressure',spacing:0},strideFade:0,
   recovery:{below:-3,points:[start]},scale:.01,
   motion:[{name:'foot',firstPart:4}],parts:[{id:4,anchor:[0,0,0],radius:7}],
   poses:[{driver:'stride',length:2,phase:0,pose:{foot:{shift:[0,20,0]}}}]
  }]})
 const a=w.actors[1],m=a.motor
 let metres=0,guided=0,rises=0,peak=0
 function verify(moving){
  const weight=moving ? .5-.5*Math.cos(Math.PI*metres) : 0
  near(a.stride.distance,metres)
  assert.equal(a.stride.amount,Number(moving))
  near(a.poses[0].weight,weight)
  near(a.rig.point(4,[0,0,0])[1],weight*20,2e-6)
  near(a.parts[0].center[1]-a.center[1],weight*.2,2e-8)
  peak=Math.max(peak,weight)
 }
 verify(false)
 function tick(){
  // Reconstruct from the actual endpoints, independent of desired velocity,
  // motor scratch state, riser height, steering and the stride implementation.
  const [x,y,z]=m.position
  w.advance(1/hz)
  if(a.input.stairs==='flight')guided++
  if(w.events.some(e=>e.type==='recover'&&e.actor===a.id)){
   metres=0
   verify(false)
   return
  }
  assert.ok(m.grounded&&!m.jumped&&!m.landed&&!m.stuck,
   'support lost at tick '+w.clock.tick+', feet '+m.position+', clips '+w.contacts.clips)
  if(xy)assert.equal(m.position[2],.25)
  if(Math.abs(m.position[1]-y)>.1)rises++
  const delta=Math.hypot(m.position[0]-x,m.position[2]-z)
  if(delta>1e-9)metres+=delta
  verify(delta>1e-9)
 }
 return {w,a,m,k,tick,place,size,start,report:()=>({metres,guided,rises,peak})}
}

test('AI stride tracks the horizontal projection of every tread through actor contact',()=>{
 for(const hz of [60,120])for(const dimension of [2,3])for(const down of [true,false]){
  const {w,a,m,k,tick,report}=pursuit(hz,dimension,down)
  while(!w.contacts.entered&&w.clock.tick<3*hz)tick()
  assert.equal(w.contacts.entered,1)
  const {metres,peak,guided,rises}=report()
  assert.ok(peak>.98&&guided>0)
  assert.equal(rises,12)
  near(m.position[1],down?0:2.4)
  near(Math.abs(m.position[k]-w.player.center[k]),.64)
  if(dimension===2){
   // The final contact clips the step to exactly 6.30 m, with a nonzero
   // cycle phase. Ongoing pressure must not advance the cycle.
   near(metres,6.3)
   assert.ok(a.poses[0].weight>.1)
   for(let i=0;i<hz;i++){
    tick()
    assert.ok(Math.abs(a.input.x)>0)
    near(a.stride.distance,6.3)
    assert.equal(a.stride.amount,0)
   }
  }else{
   // Lateral motion along a body is real travel, even when forward is clipped.
   assert.ok(metres>6.3)
   for(let i=0;i<12;i++)tick()
  }
 }
})

test('inserting a wall clips the current stride, reopening resumes the saved phase',()=>{
 for(const hz of [60,120])for(const dimension of [2,3]){
  const {w,a,m,k,tick,report,place,size}=pursuit(hz,dimension)
  while(m.position[k]<1.55&&w.clock.tick<2*hz)tick()
  assert.equal(a.input.stairs,'flight')
  const before=report().metres,wall=m.position[k]+.55
  w.editElements([{id:'wall',add:{center:place(wall,3),dimensions:size(.1,6)}}])
  for(let i=0;i<hz;i++)tick()
  near(m.position[k],wall-.05-m.radius)
  near(a.stride.distance,before+.18)
  assert.equal(a.stride.amount,0)
  assert.equal(a.poses[0].weight,0)
  const stopped=a.stride.distance
  w.editElements([{id:'wall',remove:true}])
  for(let i=0;i<6;i++)tick()
  assert.ok(a.stride.distance>stopped)
  assert.equal(a.stride.amount,1)
 }
})

test('AI recovery resets the odometer, joint and volume before pursuit restarts',()=>{
 for(const hz of [60,120])for(const dimension of [2,3]){
  const {w,a,m,k,tick,start}=pursuit(hz,dimension)
  while(m.position[k]<1&&w.clock.tick<2*hz)tick()
  assert.ok(a.stride.distance>2&&a.stride.amount===1)
  m.position[1]=-5
  tick()
  assert.equal(a.recoveries,1)
  assert.deepEqual(m.position,start)
  assert.equal(a.stride.distance,0)
  assert.equal(a.stride.amount,0)
  tick()
  assert.ok(a.stride.distance>0&&a.stride.distance<.05)
 }
})

// A horizontal body contact and the final 20 cm step down occur within
// the same tick. The resolved feet clear the last riser by 9 cm or 1 cm.
for(const [hz,low] of [[60,-1.05],[120,-.97]]){
 test('XY descent keeps support through a clipped final step at '+hz+' Hz',()=>{
  const {w,a,m,tick}=pursuit(hz,2,true,low,5.14)
  let height
  while(!w.contacts.entered&&w.clock.tick<hz*2){
   height=m.position[1]
   tick()
  }
  assert.equal(w.contacts.entered,1)
  near(height,.2)
  near(m.position[0],low+.64)
  near(m.position[1],0)
  assert.equal(w.boxes.find(b=>b.id===m.groundId)?.elementId,'floor')
  near(a.stride.distance,5.14-(low+.64))
  assert.equal(a.stride.amount,1)
  for(let i=0;i<20;i++){
   tick()
   near(m.position[1],0)
   assert.equal(a.stride.amount,0)
  }
 })
}
