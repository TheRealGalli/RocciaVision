import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
const floor={min:[-100,-1,-100],max:[100,0,100]}
const wall={min:[2,0,-100],max:[3,3,100]}
const right={x:1}
function scene(config={},player={}){
  return createWorld({boxes:[floor],...config,player:{
    position:[0,0,0],strideFade:0,
    motion:[{name:'leg',firstPart:1,lastPart:1}],
    poses:[{driver:'stride',length:2,phase:0,pose:{leg:{shift:[0,1,0]}}}],
    ...player
  }})
}
function walk(w,n=1,input=right){
  for(let i=0;i<n;i++)w.advance(dt,()=>input)
}
function close(a,b,tolerance=1e-8){
  assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)
}
function check(a,distance,amount){
  close(a.stride.distance,distance)
  close(a.stride.amount,amount)
  const weight=amount*(1-Math.cos(Math.PI*distance))/2
  close(a.poses[0].weight,weight)
  close(a.rig.point(1,[0,0,0])[1],weight,1e-6)
}

test('wall clips the stride, then tangential motion advances only by the distance left along Z',()=>{
  const w=scene({boxes:[floor,wall]}),a=w.player,p=a.motor.position
  walk(w,60)
  const stop=wall.min[0]-a.motor.radius
  close(p[0],stop)
  check(a,stop,0)
  for(let i=0;i<60;i++){
    walk(w,1,{x:1,z:1})
    close(p[0],stop)
    check(a,stop-p[2],1)
  }
  assert.ok(p[2]<-2)
  const distance=a.stride.distance
  for(const alpha of [0,.5,1])w.frame(alpha)
  check(a,distance,1)
})

test('actor contact clips the stride before sampling the pose in XY and XYZ',()=>{
  for(const dimension of [2,3]){
    const w=scene({dimension,bodyContacts:true,actors:[{position:[1.4,0,0]}]})
    const [a,b]=w.actors,p=a.motor.position
    for(let i=0;i<60;i++){
      const x=p[0]
      walk(w)
      check(a,p[0],p[0]>x+1e-9?1:0)
    }
    close(b.motor.position[0],1.4)
    close(p[0],1.4-a.motor.radius-b.motor.radius)
    check(a,p[0],0)
    const stop=p[0]
    walk(w,6,{x:-1})
    assert.ok(p[0]<stop)
    check(a,stop+(stop-p[0]),1)
  }
})

test('take-off, flight and the landing tick preserve the last grounded phase',()=>{
  const w=scene(),a=w.player,m=a.motor
  walk(w,24)
  const distance=m.position[0]
  check(a,distance,1)
  walk(w,1,{x:1,jump:true})
  assert.ok(m.jumped&&!m.grounded)
  check(a,distance,0)
  for(let i=0;i<240&&!m.landed;i++){
    const x=m.position[0]
    walk(w)
    assert.ok(m.position[0]>x)
    check(a,distance,0)
  }
  assert.ok(m.landed&&m.grounded)
  const x=m.position[0]
  walk(w)
  check(a,distance+m.position[0]-x,1)
})

for(const action of ['dash','slide']){
  test(action+' advances the body without advancing the walk cycle',()=>{
    const w=scene(),a=w.player,m=a.motor
    walk(w,24)
    const distance=m.position[0]
    check(a,distance,1)
    for(let i=0;i<180;i++){
      const x=m.position[0]
      walk(w,1,{x:1,dash:action==='dash'&&i===0,crouch:action==='slide'})
      const active=action==='dash'?m.dashing:m.sliding
      if(!active){
        assert.ok(i>1&&x>distance+1)
        check(a,distance+m.position[0]-x,1)
        return
      }
      check(a,distance,0)
    }
    assert.fail(action+' did not end')
  })
}

test('recovery resets stride and pose without counting the teleport to a safe point',()=>{
  const w=scene({},{recovery:{below:-2,points:[[-8,0,0]]}})
  const a=w.player,p=a.motor.position
  walk(w,24)
  check(a,p[0],1)
  assert.ok(a.stride.distance>0)
  p[1]=-5
  walk(w)
  assert.ok(w.events.some(e=>e.type==='recover'))
  assert.deepEqual(p,[-8,0,0])
  check(a,0,0)
  walk(w)
  check(a,p[0]+8,1)
})

test('diagonal movement counts the Euclidean path in metres across several full cycles',()=>{
  const w=scene(),a=w.player,p=a.motor.position
  for(let i=0;i<120;i++){
    walk(w,1,{x:.6,z:.8})
    check(a,Math.hypot(p[0],p[2]),1)
  }
  assert.ok(p[0]>4&&p[2]<-5)
})
