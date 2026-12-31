import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createDrawPlan,packDrawInstances} from '../../engine/game/draw.js'
import {createContactMap} from '../../engine/game/contact-map.js'

const dt=1/120
const boxes=[{min:[-30,-1,-30],max:[30,0,30]}]
const wheel={key:'a',position:[0,0,-3],scale:.002,
  motion:[{name:'wheel',firstPart:7,pivot:[0,0,0]}],
  poses:[{driver:'cycle',period:2*dt,pose:{wheel:{rotate:[0,0,120]}}}],
  parts:[{id:7,anchor:[400,0,0],radius:32}]}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' vs '+y)

test('smooth XY and XYZ poses have a constant radius, including the first frame and time reversal',()=>{
  for(const dimension of [2,3]){
    const target={...wheel,position:[2,0,0]}
    const w=createWorld({boxes,dimension,poseInterpolation:true,actors:[target]})
    const a=w.actors[1]
    for(const t of [0,.5,1])assert.deepEqual(w.frame(t).instances[0].rig.point(7,[400,0,0]),[400,0,0])
    w.advance(dt)
    const physical=a.rig.matrices.slice()
    for(const alpha of [1,.5,0,.4,.7,.5]){
      const v=w.frame(alpha).instances[0]
      const p=v.rig.point(7,[400,0,0])
      near(Math.hypot(...p)*v.scale,.8)
      near(p[0]*v.scale,.8*Math.cos(alpha*2*Math.PI/3))
      near(p[1]*v.scale,.8*Math.sin(alpha*2*Math.PI/3))
      near(v.time,alpha*dt)
      assert.deepEqual(a.rig.matrices,physical)
    }
  }
  for(const poseInterpolation of [null,1,'true',{}])assert.throws(()=>createWorld({poseInterpolation}),/poseInterpolation/)
})

test('orientation takes the short arc across the yaw wrap without delaying mouse input',()=>{
  const w=createWorld({boxes,poseInterpolation:true,comfort:{intensity:0},player:{yaw:Math.PI-.1}})
  const end=-Math.PI+.1
  w.advance(dt,()=>({yaw:end,pitch:.1}))
  for(const alpha of [0,.25,.5,.75,1]){
    w.frame(alpha)
    const yaw=w.player.visual.yaw,target=Math.PI-.1+.2*alpha
    near(Math.cos(yaw),Math.cos(target));near(Math.sin(yaw),Math.sin(target))
    assert.equal(w.camera.yaw,end)
    assert.equal(w.camera.pitch,.1)
  }
  assert.equal(w.player.visual.yaw,end)
})

test('recovery cuts the pose history and a dead actor does not replay its last tick',()=>{
  const actor={...wheel,recovery:{below:-2},health:1}
  const w=createWorld({boxes,poseInterpolation:true,actors:[actor]})
  const a=w.actors[1]
  w.advance(dt)
  a.motor.position[1]=-5
  w.advance(dt)
  assert.equal(a.recoveries,1)
  for(const alpha of [0,.5,1]){
    const v=w.frame(alpha).instances[0]
    assert.deepEqual(v.rig.matrices,a.rig.matrices)
    assert.deepEqual(v.position,a.center)
  }
  w.advance(dt)
  w.combat.fire({origin:[.8,.9,0],direction:[0,0,-1],owner:0})
  w.advance(dt)
  assert.equal(a.health,0)
  const frozen=a.rig.matrices.slice()
  w.advance(dt)
  for(const t of [.5,0,.8,1])assert.deepEqual(w.frame(t).instances[0].rig.matrices,frozen)
})

test('display-pose bounds control visibility and the selected joints are the rows sent to WebGPU',()=>{
  const moving={...wheel,position:[-4,0,-3],scale:.01,parts:[],
    poses:[{driver:'cycle',period:2*dt,pose:{wheel:{shift:[400,0,0]}}}]}
  const w=createWorld({poseInterpolation:true,boxes,actors:[moving]}).advance(dt)
  const plan=createDrawPlan(),models=new Map([['a',{id:1,count:1,radius:1}]])
  const data=new Float32Array(32),joints=new Float32Array(16)
  for(const [alpha,visible] of [[1,1],[0,0],[.75,1],[.2,0],[.8,1]]){
    const {items,stats}=plan(models,128,128,{orthoHeight:3},w.frame(alpha).instances)
    assert.equal(stats.visible,visible)
    if(!visible)continue
    packDrawInstances(items,data,joints,stats)
    assert.equal(stats.joints,1)
    near(joints[3]*.01,4*alpha)
    assert.equal(joints[12],7)
    assert.equal(w.actors[1].rig.matrices[3],400)
  }
})

test('the ground contact projection follows the actual displayed arm and leaves the hit sphere untouched',()=>{
  const moving={...wheel,poses:[{driver:'cycle',period:2*dt,pose:{wheel:{rotate:[0,120,0]}}}]}
  const elements=[{id:'floor',center:[0,-.1,-3],dimensions:[12,.2,12]}]
  const w=createWorld({poseInterpolation:true,elements,actors:[moving]}).advance(dt)
  const bake=createContactMap({span:12,strength:.8,reach:2,maxActors:1})
  const a=w.actors[1],physical=structuredClone(a.parts)
  const first=bake(w.frame(0)).data.slice()
  const middle=bake(w.frame(.5)).data.slice()
  const final=bake(w.frame(1)).data.slice()
  assert.ok(first.some((x,i)=>x!==middle[i])&&final.some((x,i)=>x!==middle[i]))
  assert.deepEqual(bake(w.frame(.5)).data,middle)
  assert.deepEqual(a.parts,physical)
})

test('suspending the interpolated session freezes the displayed phase and resumes with no time debt',()=>{
  const w=createWorld({poseInterpolation:true,actors:[wheel],boxes})
  w.advance(dt*1.75).frame()
  const initial=w.instances[0].rig.matrices.slice()
  near(w.clock.alpha,.75)
  w.clock.suspend(true)
  assert.equal(w.clock.steps,0)
  w.advance(0).frame()
  assert.deepEqual(w.instances[0].rig.matrices,initial)
  assert.equal(w.clock.tick,1)
  w.advance(.25*dt).frame()
  assert.equal(w.clock.tick,2)
  near(w.clock.alpha,0)
  assert.equal(w.clock.dropped,0)
  assert.notDeepEqual(w.instances[0].rig.matrices,initial)
})
