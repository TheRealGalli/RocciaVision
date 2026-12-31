import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const boxes=[{min:[-100,-1,-100],max:[100,0,100]}]
const base={boxes,poseInterpolation:true,comfort:{intensity:0}}
const motion=[{name:'leg',firstPart:1},{name:'arm',firstPart:2}]
const poses=[{driver:'stride',length:2,pose:{leg:{shift:[0,80,0]}}},
  {driver:'stride',phase:.5,length:2,pose:{arm:{shift:[0,80,0]}}}]
const motor={maxSpeed:4,acceleration:1000,braking:1000}
const player={motion,poses,motor,key:'body'}
const forward=()=>({x:1})
const dt=1/120
const near=(x,y,e=1e-8)=>assert.ok(Math.abs(x-y)<e,x+' vs '+y)

test('a shared fade reaches rest in 100 ms and never advances the paused phase',()=>{
  for(const dimension of [2,3])for(const hz of [30,60,120,240]){
    const w=createWorld({...base,dimension,clock:{hz},player}),a=w.player
    const saved=a.stride
    for(let i=1;i<=hz;i++){
      const count=hz/10,moving=i<=4*count
      w.advance(1/hz,moving?forward:undefined)
      const t=Math.max(0,Math.min(1,moving?i/count:1-(i-4*count)/count))
      const weight=t*t*(3-2*t)
      const dist=Math.min(i/hz,.4)*4
      assert.equal(a.stride,saved)
      near(a.stride.distance,dist)
      near(a.stride.amount,weight)
      near(a.poses[0].weight+a.poses[1].weight,weight)
      near(a.poses[0].weight,(.5-.5*Math.cos(dist*Math.PI))*weight)
      near(a.rig.point(1,[0,0,0])[1]+a.rig.point(2,[0,0,0])[1],weight*80,1e-5)
    }
    assert.equal(a.stride.amount,0)
    w.advance(1/hz,forward)
    near(a.stride.distance,1.6+4/hz)
    assert.ok(a.stride.amount>0)
  }
})

test('fixed-tick gait and collision volumes agree across render rates and arbitrary pose reads',()=>{
  const results=[]
  for(const fps of [30,60,90,144,240]){
    const w=createWorld({...base,dimension:2,player:{...player,scale:.002,
      parts:[{id:1,anchor:[0,0,0],radius:20}]}})
    const a=w.player
    for(let i=0;i<2*fps;i++){
      w.advance(1/fps,(_,n)=>({x:n>90&&n<115?0:n>150?-1:1,jump:n===41,dash:n===75}))
      const before=a.stride.distance
      for(const alpha of [1,0,.7,.2])w.frame(alpha)
      assert.equal(a.stride.distance,before)
    }
    assert.equal(w.clock.tick,240)
    assert.ok(a.stride.distance>1)
    results.push([a.stride,a.parts,a.rig.matrices,a.poses.map(l=>l.weight)])
  }
  for(const r of results.slice(1))assert.deepEqual(r,results[0])
})

test('spawn overlap repair and motor reset add no phantom distance',()=>{
  const wall={min:[.2,0,-1],max:[1,3,1]}
  const w=createWorld({...base,boxes:[...boxes,wall],player})
  w.advance(dt)
  near(w.player.motor.position[0],-.12)
  assert.equal(w.player.stride.distance,0)
  w.player.motor.reset([10,0,0])
  w.advance(dt,forward)
  near(w.player.stride.distance,dt*4)
})

test('stride snapshots are optional and owned by the caller',()=>{
  const w=createWorld({...base,player,actors:[{...player,position:[5,0,0]},{}]}).advance(dt,forward)
  const read=()=>dispatch(w,{op:'state',stride:true})
  const ordinary=dispatch(w,{op:'state'})
  assert.equal('stride' in ordinary,false)
  assert.equal('stride' in ordinary.actors[0],false)
  const snapshot=read()
  assert.equal(snapshot.stride.distance,w.player.stride.distance)
  assert.deepEqual(snapshot.actors[0].stride,{distance:0,amount:0})
  assert.equal(snapshot.actors[1].stride,null)
  snapshot.stride.distance=snapshot.actors[0].stride.amount=42
  assert.ok(read().stride.distance<1)
  assert.equal(read().actors[0].stride.amount,0)
})

const events=['jump','land','dash','shot']
const reaction={motion,poses:events.map(driver=>({driver,duration:.2,additive:true,pose:{arm:{shift:[0,10,0]}}}))}
test('jump, landing and dash use accepted motor transitions, including adjacent dashes',()=>{
  const w=createWorld({...base,player:{...reaction,motor:{airJumps:0}}})
  const [jump,land,dash,shot]=w.player.poses
  w.advance(dt,()=>({jump:true,dash:true}))
  assert.deepEqual(w.player.poses.map(p=>p.weight),[1,0,1,0])
  w.advance(dt,()=>({jump:true,dash:true}))
  assert.ok(jump.weight<1&&jump.weight>0)
  near(dash.weight,jump.weight)
  for(let i=0;i<120&&!w.player.motor.landed;i++)w.advance(dt)
  assert.ok(w.player.motor.landed)
  assert.deepEqual([jump.weight,land.weight,dash.weight,shot.weight],[0,1,0,0])
  w.advance(6*dt);w.advance(6*dt)
  near(land.weight,.5)
  const chain=createWorld({...base,player:{...reaction,motor:{dashDuration:dt,dashCooldown:0}}})
  chain.advance(2*dt,()=>({dash:true}))
  near(chain.player.poses[2].weight,1)
  chain.advance(dt)
  assert.ok(chain.player.poses[2].weight<1)
})

test('shot reacts only to accepted fire, respects kick gates and full pools, and clears at recovery',()=>{
  const gated=createWorld({...base,player:{...reaction,fireOn:'kick',recovery:{below:-3}},
    music:{timing:{hits:{kick:[.05]}}}})
  const fire=()=>({fire:true})
  gated.advance(5*dt,fire)
  assert.equal(gated.player.poses[3].weight,0)
  gated.advance(dt,fire)
  assert.equal(gated.player.fired,1)
  assert.equal(gated.player.poses[3].weight,1)
  gated.advance(dt,fire)
  assert.ok(gated.player.poses[3].weight<1)
  gated.player.motor.position[1]=-5
  gated.advance(dt,fire)
  assert.equal(gated.player.recoveries,1)
  for(const l of gated.player.poses)assert.equal(l.weight,0)
  for(const alpha of [0,.5,1]){
    gated.frame(alpha)
    assert.deepEqual(gated.player.visual.rig.point(2,[0,0,0]),[0,0,0])
  }
  const w=createWorld({...base,combat:{capacity:1},player:{...reaction,weapon:{interval:dt},shot:{speed:1}}})
  w.advance(dt,fire)
  assert.equal(w.player.poses[3].weight,1)
  w.advance(dt,fire)
  assert.equal(w.player.fired,0)
  assert.ok(w.player.poses[3].weight<1)
})

test('invalid stride, impulse and dormant joint layers fail before simulation starts',()=>{
  for(const strideFade of [-1,NaN,null,Infinity,'0'])
    assert.throws(()=>createWorld({player:{...player,strideFade}}),/strideFade/)
  for(const layer of [{driver:'stride',length:0},{driver:'jump'},{driver:'dash',duration:-.1},
    {driver:'land',signal:'kick',duration:.2},{driver:'shot',duration:.1,bias:NaN},
    {driver:'stride',length:1,pose:{leg:{rotate:[0,'t',0]}}},
    {driver:'stride',length:1,pose:{leg:{scale:0}}}]){
    assert.throws(()=>createWorld({player:{motion,poses:[{pose:{leg:{}},...layer}]}}))
  }
})
