import test from 'node:test'
import assert from 'node:assert/strict'
import {createRig} from '../../engine/game/animation.js'
import {createWorld} from '../../engine/game/world.js'
import {CONTACT_SIDE,createContactMap} from '../../engine/game/contact-map.js'

const settings={span:8,reach:1.75}
const ground={id:'floor',center:[0,-.125,0],dimensions:[14,.25,14]}
const scene=spec=>createWorld({
  elements:[ground],actors:[{key:'test',position:[0,0,-1],scale:1/128,...spec}]
}).frame(1)
function shade({data},x,z){
  const col=Math.round((x-data[0])/data[2]),row=Math.round((z-data[1])/data[2])
  return data[9+2*(row*CONTACT_SIDE+col)]
}
function reference(world,parts){
  const a=world.actors[1]
  const actor={health:a.health,center:a.visual.position,visual:{key:'test',position:a.visual.position},parts}
  return createContactMap(settings)({...world,actors:[actor]}).data
}

test('yaw-only presentation rotates the RVP anchor around the displayed centre without moving a collider',()=>{
  const world=scene({parts:[{id:7,anchor:[128,-96,0],radius:24}]})
  const actor=world.actors[1],bake=createContactMap(settings)
  const before=structuredClone(actor.parts)
  const initial=bake(world)
  assert.ok(shade(initial,1,-1)>.9)
  const v=actor.visual
  v.poseInterpolation=true
  assert.equal(bake(world),initial)
  v.yaw=Math.PI/2
  v.position[0]=-.5
  const turned=bake(world)
  assert.notEqual(turned,initial)
  assert.ok(shade(turned,-.5,0)>.9)
  assert.equal(shade(turned,.5,-1),0)
  assert.equal(shade(turned,-.5,-2),0)
  assert.equal(bake(world),turned)
  assert.deepEqual(actor.parts,before)
  v.poseInterpolation=false
  const legacy=bake(world)
  assert.ok(shade(legacy,.5,-1)>.9)
  assert.equal(shade(legacy,-.5,0),0)
})

test('interpolated compound uses displayed joints, pose stretch and world scale exactly once',()=>{
  const motion=[{name:'foot',firstPart:9,pivot:[0,-96,0]}]
  const world=scene({motion,parts:[
    {id:9,spheres:[{anchor:[-96,-96,0],radius:16},{anchor:[96,-96,0],radius:16}]},
    {id:6,anchor:[0,-96,192],radius:20}
  ]})
  const actor=world.actors[1],v=actor.visual
  const visual=createRig(motion),bake=createContactMap(settings)
  v.poseInterpolation=true
  v.rig=visual
  v.position[0]=.25
  v.yaw=Math.PI/2
  // The collision shape conservatively encloses motion over the full tick.
  // Its inflated radius must not bleed into the interpolated footprint.
  actor.parts[0].spheres[0].radius=1.5
  const original=structuredClone(actor.parts),matrices=actor.rig.matrices.slice()
  let scratch,stretches=0
  v.rig={
    point(id,anchor,out){
      assert.ok(out&&out!==anchor)
      scratch??=out
      assert.equal(out,scratch)
      return visual.point(id,anchor,out)
    },
    stretch(id){stretches++;return visual.stretch(id)}
  }
  for(const alpha of [0,.25,.5,.75,1,0]){
    visual.sample([{weight:alpha,pose:{foot:{shift:[0,0,96],scale:[2,1,1]}}}])
    const field=bake(world)
    const expected=reference(world,[
      {center:[.25-.75*alpha,.15,-1-.75*(1+alpha)],radius:.125*(1+alpha)},
      {center:[.25-.75*alpha,.15,-1+.75*(1+alpha)],radius:.125*(1+alpha)},
      {center:[-1.25,.15,-1],radius:20/128}
    ])
    assert.ok(Buffer.from(expected.buffer).equals(Buffer.from(field.data.buffer)),String(alpha))
    assert.equal(shade(field,.25-.75*alpha,-1),0)
    assert.equal(bake(world),field)
  }
  assert.equal(stretches,6*2*2)
  assert.deepEqual(actor.parts,original)
  assert.deepEqual(actor.rig.matrices,matrices)
  actor.parts[0].health=0
  const broken=bake(world)
  assert.equal(shade(broken,.25,-.25),0)
  assert.ok(shade(broken,-1.25,-1)>.9)
})
