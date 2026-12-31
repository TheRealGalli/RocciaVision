import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

function scenario(speed,posts,crowded,side){
  const pos=(x,y,z)=>side?[z,y,x]:[x,y,z]
  const elements=[
    {id:'floor',center:pos(0,-.1,-4),dimensions:pos(50,.2,50)},
    {id:'wall',center:pos(0,.3,-5),dimensions:pos(5,.6,.2)}]
  if(posts)for(const x of [-3,3])elements.push({id:x<0?'left':'right',
    center:pos(x,.6,-4.54),dimensions:pos(.75,1.2,.9)})
  if(crowded)for(let i=0;i<64;i++)elements.push({id:'s'+i,
    center:pos((i%8-3.5)*.24,1,1+Math.floor(i/8)*.24),dimensions:[.16,2,.16]})
  return createWorld({elements,player:{position:pos(0,0,-10),health:1e6},actors:[{
    motor:{maxSpeed:speed},ai:{style:'pressure',spacing:.6,reaction:10}}]},{deferRigs:true})
}

for(const posts of [false,true])test(posts?'a detour blocked at both corners expands to the posts':
 'low cover stays in the local route when 64 closer solids are behind the pursuer',()=>{
  for(const speed of [3,8,16,24])for(const side of [false,true]){
    const a=scenario(speed,posts,false,side),b=scenario(speed,posts,true,side)
    let crossed=false
    for(let i=0;i<540;i++){
      a.advance(1/120)
      b.advance(1/120)
      const plain=a.actors[1],dense=b.actors[1]
      assert.deepEqual(dense.input,plain.input)
      assert.deepEqual(dense.center,plain.center)
      assert.equal(dense.motor.stuck,false)
      assert.ok(dense.motor.grounded)
      const z=dense.center[side?0:2],x=dense.center[side?2:0]
      if(posts&&Math.abs(z+4.54)<.77-1e-8)assert.ok(Math.abs(x)>=3.695-1e-8)
      if(Math.abs(z+5)<.42-1e-8){
        assert.ok(Math.abs(x)>=2.82-1e-8)
        crossed=true
      }
      if(z< -8)break
    }
    assert.ok(crossed&&b.actors[1].center[side?0:2]<-8)
  }
})

test('moving an obstacle off the route releases the waypoint on the next step',()=>{
  const w=scenario(8,true,true,false)
  for(let i=0;i<18;i++)w.advance(1/120)
  const a=w.actors[1]
  assert.ok(a.center[0]<0)
  w.editElements([{id:'wall',set:{center:[10,.3,-5]}}],0)
  w.advance(1/120)
  const {x,z,yaw}=a.input
  assert.ok(x*Math.cos(yaw)+z*Math.sin(yaw)>0)
  for(let i=0;i<180;i++)w.advance(1/120)
  assert.ok(a.center[2]<-8)
})
