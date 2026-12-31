import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const dt=1/120
const floor={min:[-100,-1,-100],max:[100,0,100]}
const base={boxes:[floor],bodyContacts:true,comfort:{intensity:0}}
const close=(v,target)=>assert.ok(Math.abs(v-target)<1e-7,v+' vs '+target)
const dash={x:1,dash:true}
const motor={dashSpeed:720,braking:0,acceleration:0}
function headOn(dimension,axis){
  const pos=amount=>[axis===0?amount:0,0,axis===2?amount:0]
  const w=createWorld({...base,dimension,player:{position:pos(-2),motor},actors:[{position:pos(2),motor}]})
  w.actors[1].velocity[axis]=-720
  w.advance(dt,()=>axis===0?dash:{z:-1,dash:true}).frame(1)
  return w
}
test('opposite 720 m/s sweeps meet at the same instant in XY and both horizontal axes of XYZ',()=>{
  for(const [dimension,k] of [[2,0],[3,0],[3,2]]){
    const w=headOn(dimension,k)
    close(w.actors[0].center[k],-.32);close(w.actors[1].center[k],.32)
    assert.equal(w.actors[0].velocity[k],0)
    assert.equal(w.actors[1].velocity[k],0)
    assert.equal(w.contacts.clips,1)
    assert.equal(w.contacts.limited,0)
    assert.equal(dispatch(w,{op:'state'}).contacts.clips,1)
  }
})
test('stationary contact clips only the inward axis, and the corner guard sweeps a wall revealed by the slide',()=>{
  for(const guarded of [false,true]){
    const wall={min:[.4,0,-2.01],max:[1.1,2,-2]}
    const w=createWorld({...base,boxes:guarded?[floor,wall]:[floor],player:{motor},actors:[{position:[1.4,0,-.8]}]})
    w.advance(dt,()=>({...dash,z:1}))
    const [a,b]=w.actors
    close(a.center[0],.76)
    close(b.center[0],1.4)
    close(a.center[2],guarded?-1.68:-6/Math.SQRT2)
    close(a.velocity[2],guarded?0:-720/Math.SQRT2)
    assert.ok(a.motor.grounded&&!a.motor.stuck&&a.motor.dashing)
  }
})
test('a closing follower cannot push through a queue or force a leader through an edited wall',()=>{
  const actors=Array.from({length:24},(_,i)=>({position:[i*.64,0,0],motor}))
  const w=createWorld({...base,actors,player:{position:[-2,0,0],motor},
    elements:[{id:'gate',center:[20,1,0],dimensions:[.1,2,6]}]})
  w.editElements([{id:'gate',set:{center:[23*.64+.37,1,0]}}])
  for(const a of w.actors.slice(1))a.velocity[0]=60
  w.advance(dt,()=>dash)
  for(let i=1;i<w.actors.length;i++)close(w.actors[i].center[0],(i-1)*.64)
  close(w.player.center[0],-.64)
  assert.equal(w.contacts.limited,0)
  assert.ok(w.contacts.passes<6)
})
test('an actor can pass overhead and cannot fall through or expand into another body',()=>{
  const w=createWorld({...base,player:{position:[-2,3,0],motor},actors:[{position:[0,0,0]}]})
  w.advance(dt,()=>dash)
  close(w.player.center[0],4)
  const fall=createWorld({...base,actors:[{position:[0,4,0]}]})
  fall.actors[1].velocity[1]=-600
  fall.advance(dt,()=>({crouch:true}))
  close(fall.actors[1].motor.position[1],1.05)
  fall.advance(dt)
  assert.ok(fall.player.motor.crouched)
  close(fall.player.height,1.05)
  for(let i=0;i<80;i++)fall.advance(dt,()=>({x:1}))
  assert.equal(fall.player.height,1.8)
  close(fall.actors[1].motor.position[1],0)
})
test('the muzzle, rig, camera and damage use the resolved position, dead bodies cease blocking',()=>{
  const w=createWorld({...base,player:{motor,shot:{damage:15}},
    actors:[{position:[1.5,0,0],health:15,key:'target',parts:[{id:7,anchor:[0,600,0],radius:230}],
      motion:[{name:'a',firstPart:7,lastPart:7}]}]})
  w.advance(dt,()=>({z:1,dash:true,yaw:Math.PI/2,fire:true})).frame(1)
  close(w.player.center[0],.86)
  close(w.camera.position[0],.86)
  const e=w.events.find(e=>e.type==='hit')
  assert.equal(e?.part,7)
  assert.equal(w.actors[1].health,0)
  for(let i=0;i<85;i++)w.advance(dt,()=>({x:1,yaw:0}))
  w.advance(dt,()=>dash)
  assert.ok(w.player.center[0]>2)
})
test('contact can be omitted per world or actor and overlapping solid spawns are rejected',()=>{
  assert.throws(()=>createWorld({...base,actors:[{}]}),/overlap at spawn/)
  assert.throws(()=>createWorld({...base,player:{position:[0,-.1,0]}}),/solid at spawn/)
  assert.throws(()=>createWorld({bodyContacts:1}),/bodyContacts/)
  assert.throws(()=>createWorld({player:{bodyContact:0}}),/bodyContact/)
  for(const config of [{bodyContacts:false,actors:[{}]},{actors:[{position:[1,0,0],bodyContact:false}]}]){
    const w=createWorld({...base,...config,player:{motor}})
    w.advance(dt,()=>dash)
    close(w.player.center[0],6)
  }
})
test('a busy checkpoint defers recovery until the site is clear, without a swept teleport',()=>{
  const w=createWorld({...base,player:{position:[-3,-4,0],recovery:{below:-2,points:[[0,0,0]]}},actors:[{motor}]})
  for(let i=0;i<100;i++)w.advance(dt)
  assert.equal(w.player.recoveryPending,true)
  close(w.player.velocity[1],0)
  w.actors[1].velocity[0]=120
  w.advance(dt)
  assert.equal(w.player.recoveryPending,false)
  assert.equal(w.player.recoveries,1)
  assert.deepEqual(w.player.center,w.player.previousCenter)
  close(w.player.center[0],0)
})
test('replays agree across display rates while the neighbors brake and slide',()=>{
  const compare=rate=>{
    const w=createWorld({...base,actors:[{position:[1.2,0,-1]},{position:[1,0,-3]}]})
    for(let i=0;i<rate*2;i++)w.advance(1/rate,(_,tick)=>({x:.9,z:1,dash:tick===5,jump:tick===85}))
    return w.actors.map(a=>[a.center,a.velocity,a.motor.grounded])
  }
  assert.deepEqual(compare(30),compare(60))
  assert.deepEqual(compare(144),compare(60))
})
test('a contact pose fires on entry, decays under sustained pressure and rearms after separation',()=>{
  const w=createWorld({...base,actors:[{position:[1,0,0],key:'body',
    motion:[{name:'pad',firstPart:1,lastPart:1}],
    poses:[{driver:'contact',duration:.1,pose:{pad:{shift:[0,80,0]}}}],
    parts:[{id:1,anchor:[0,0,0],radius:200}]}]})
  const step=x=>w.advance(dt,()=>({x})).frame(1)
  for(let i=0;i<40&&!w.contacts.entered;i++)step(1)
  assert.deepEqual(w.events.map(e=>[e.type,e.a,e.b,e.axis]),[['contact',0,1,'x']])
  const a=w.actors[1]
  assert.equal(a.health,100)
  assert.equal(a.rig.point(1,[0,0,0])[1],80)
  close(a.parts[0].center[1],a.center[1]+80/900)
  for(let i=0;i<30;i++){
    step(1)
    assert.equal(w.contacts.touching,1)
    assert.equal(w.events.length,0)
  }
  close(a.rig.point(1,[0,0,0])[1],0)
  step(-1)
  assert.equal(w.contacts.touching,0)
  for(let i=0;i<10&&w.contacts.entered===1;i++)step(1)
  assert.equal(w.contacts.entered,2)
})
test('the first blocking actor masks a farther actor from contact events',()=>{
  const w=createWorld({...base,player:{position:[3,0,0],motor},actors:[{position:[-1,0,0]},{position:[1,0,0]}]})
  w.advance(dt,()=>({x:-1,dash:true}))
  close(w.player.center[0],1.64)
  assert.deepEqual(w.events.map(e=>e.b),[2])
})

test('shortened ascent and descent settle on the actual side of a riser in XY and XYZ',()=>{
  let cases=0
  for(const [dimension,k] of [[2,0],[3,0],[3,2]])for(const down of [true,false]){
    const p=(along,y)=>k===0?[along,y,0]:[0,y,along]
    const step={min:p(0,0),max:p(4,.2)}
    const across=2-k
    step.min[across]=-3;step.max[across]=3
    for(let i=0;i<=40;i++){
      const end=-.21-i*.005
      const w=createWorld({...base,dimension,clock:{hz:60},boxes:[floor,step],
        player:{position:p(down?-.2:-.43,down?.2:0),motor:{acceleration:1000,maxSpeed:15}},
        actors:[{position:p(end+(down?-.64:.64),down?0:.2)}]})
      const sign=down?-1:1
      w.advance(1/60,()=>k===0?{x:sign}:{z:-sign})
      const m=w.player.motor,upper=end>-.32+1e-8
      close(m.position[k],end)
      close(m.position[1],upper?.2:0)
      assert.ok(m.grounded&&!m.stuck&&!m.landed)
      assert.equal(m.stepped,!down&&upper)
      assert.equal(w.contacts.touching,1)
      cases++
    }
  }
  assert.equal(cases,246)
})

test('rechecking the last tread cannot snap through a shorter body below the feet',()=>{
  const step={min:[0,0,-5],max:[4,.2,5]}
  for(const dimension of [2,3]){
    const w=createWorld({...base,dimension,clock:{hz:60},boxes:[floor,step],
      player:{position:[-.2,.2,0],motor:{acceleration:1000,maxSpeed:15}},
      actors:[{position:[-.55,0,0],motor:{height:.16,radius:.1}}]})
    w.advance(1/60,()=>({x:-1}))
    close(w.player.motor.position[0],-.45)
    assert.equal(w.contacts.clips,1)
    assert.ok(!w.player.motor.grounded)
    assert.ok(w.player.motor.position[1]>=w.actors[1].height)
  }
})
