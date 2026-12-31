import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt = 1/120
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-6,x+' vs '+y)
const setup = () => ({
  elements:[{id:'door',center:[0,1.5,0],dimensions:[6,3,.2],
    opening:{width:1,height:2.2,offset:0}}],
  boxes:[{id:0,min:[-20,-1,-20],max:[20,0,20]}],
  player:{position:[0,0,2]},comfort:{intensity:0}
})
const edit = (world,opening) => world.editElements([{id:'door',set:{opening}}])
function walk(world,ticks,crouch=false) {
  for (let i=0;i<ticks;i++) world.advance(dt,()=>({z:1,crouch}))
  assert.equal(world.player.motor.stuck,false)
  assert.equal(world.player.motor.grounded,true)
  return world.player.motor.position[2]
}

// Use the public render packet and world colliders independently.
function inspect(world) {
  const shapes = world.frame().instances.filter(v=>v.elementId==='door')
  const boxes = world.boxes.filter(b=>b.elementId==='door')
  assert.equal(boxes.length,3)
  assert.equal(shapes.length,boxes.length)
  assert.equal(world.boxes.length,4)
  assert.equal(new Set(world.boxes.map(b=>b.id)).size,4)
  for(const b of boxes){
    const center=b.min.map((x,i)=>(x+b.max[i])/2)
    assert.ok(shapes.some(v=>center.every((x,i)=>Math.abs(v.position[i]-x)<1e-6)))
    close(b.min[2],-.1)
    close(b.max[2],.1)
  }
  const jambs=boxes.filter(b=>b.min[1]===0).sort((a,b)=>a.min[0]-b.min[0])
  assert.equal(jambs.length,2)
  close(jambs[0].min[0],-3)
  close(jambs[1].max[0],3)
  return {
    width:jambs[1].min[0]-jambs[0].max[0],
    offset:(jambs[1].min[0]+jambs[0].max[0])/2,
    height:boxes.find(b=>b.min[1]>0).min[1]
  }
}

test('metre edits keep drawing and collisions aligned while the player walks',()=>{
  const config=setup(), world=createWorld(config)
  close(inspect(world).width,1)
  edit(world,{width:.5})
  const narrow=inspect(world)
  close(narrow.width,.5)
  close(narrow.height,2.2)
  close(walk(world,80),.1+world.player.motor.radius)
  const ticks=world.clock.tick
  edit(world,{width:1})
  assert.equal(world.clock.tick,ticks)
  close(inspect(world).width,1)
  assert.ok(walk(world,40)<-1)
  close(world.player.motor.position[1],0)
  assert.deepEqual(config,setup())
})

test('height edits permit a crouching player and prevent standing inside a lintel',()=>{
  const world=createWorld(setup())
  edit(world,{height:1.2})
  const opening=inspect(world)
  close(opening.height,1.2)
  close(opening.width,1)
  const m=world.player.motor
  close(walk(world,60),m.radius+.1)
  assert.ok(Math.abs(walk(world,18,true))<.2)
  walk(world,1,false)
  assert.equal(m.crouched,true)
  assert.ok(m.height<=opening.height)
  assert.ok(walk(world,50)<-1)
  assert.equal(m.crouched,false)
})

test('the ray fits a narrow gap, then hits the correct edited jamb at its front face',()=>{
  const world=createWorld({...setup(),actors:[{position:[0,0,-5],radius:.8}]})
  edit(world,{width:.5})
  world.advance(dt,()=>({fire:true}))
  const initialHit=world.events.find(e=>e.type==='hit')
  assert.equal(initialHit?.target,1)
  const health=world.actors[1].health
  for(let i=0;i<120;i++) world.advance(dt)
  edit(world,{offset:.75})
  const opening=inspect(world)
  close(opening.width,.5)
  close(opening.offset,.75)
  world.advance(dt,()=>({fire:true}))
  const block=world.events.find(e=>e.type==='block')
  assert.ok(block)
  const wall=world.boxes.find(b=>b.id===block.box)
  assert.equal(wall.elementId,'door')
  close(wall.max[0],.5)
  close(block.point[2],.1)
  assert.equal(world.actors[1].health,health)
})

test('a failed batch cannot leak a partial map into the next frame or tick',()=>{
  const world=createWorld(setup())
  world.advance(dt)
  const before=structuredClone(world.boxes)
  for(const bad of [
    [{id:'door',set:{opening:{width:.5}}},{id:'missing',set:{center:[0,2,0]}}],
    [{id:'door',set:{opening:{width:8}}}],
    [{id:'door',set:{dimensions:[6,-2,.2]}}]
  ]){
    assert.throws(()=>world.editElements(bad))
    assert.deepEqual(world.boxes,before)
    close(inspect(world).width,1)
    assert.equal(world.clock.tick,1)
  }
  assert.ok(walk(world,70)<-1)
})
