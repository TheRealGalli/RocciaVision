import test from 'node:test'
import assert from 'node:assert/strict'
import {createMotor} from '../../engine/game/movement.js'

const dt = 1/120
const box = (min,max,id='solid') => ({min,max,id})
const floor = box([-100,-1,-100],[100,0,100],'floor')
const wall = box([1,0,-10],[1.0001,10,10])
const close = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b) <= eps, a+' vs '+b)
function run(m,n,input={},boxes=[floor]) {
  for (let i=0;i<n;i++) m.step(dt,input,boxes)
  return m
}

test('world axes, yaw, analog speed, diagonal normalization, braking',()=>{
  const m = run(createMotor(),120,{z:1,yaw:Math.PI/2})
  assert.equal(m.groundId,'floor')
  close(m.velocity[0],8)
  close(m.position[2],0)
  run(m,120,{x:1,z:1})
  close(Math.hypot(...m.velocity),8)
  close(m.velocity[0],-m.velocity[2])
  run(m,120,{x:.125})
  close(m.velocity[0],1)
  run(m,30)
  close(Math.hypot(...m.velocity),0)
})

test('dash sweeps a thin wall, keeps tangential speed and honours cooldown',()=>{
  const m = createMotor({dashSpeed:600})
  m.step(dt,{x:1,z:1,dash:true},[floor,wall])
  close(m.position[0],1-m.radius)
  close(m.velocity[0],0)
  assert.ok(m.position[2]<-3)
  assert.ok(m.dashing)
  run(m,20)
  m.step(dt,{x:-1,dash:true},[floor])
  assert.ok(!m.dashing)
  run(m,80)
  m.step(dt,{x:-1,dash:true},[floor])
  assert.equal(m.velocity[0],-600)
})

test('face tangency, seams, reverse, endpoint, simultaneous corner',()=>{
  const perpendicular = box([-10,0,-1.001],[10,10,-1])
  for (const boxes of [[wall,perpendicular],[perpendicular,wall]]) {
    const m = createMotor({dashSpeed:300})
    m.step(dt,{x:1,z:1,dash:true},[floor,...boxes])
    close(m.position[0],1-m.radius)
    close(m.position[2],m.radius-1)
    close(Math.hypot(...m.velocity),0)
    run(m,30,{x:-1,z:-1},[floor,...boxes])
    assert.ok(m.position[0]<.5 && m.position[2]>-.5)
  }
  const m = createMotor({position:[1-.32,0,-4]})
  run(m,120,{z:-1},[floor,wall,box([1,0,-2],[2,4,0])])
  assert.ok(m.position[2]>2 && m.grounded)
  const n = createMotor({dashSpeed:81.6})
  n.step(dt,{x:1,dash:true},[floor,wall])
  close(n.position[0],1-n.radius)
  close(n.velocity[0],0)
})

test('stair ascent and descent, tall ledge, insufficient headroom',()=>{
  const steps = [floor, box([1,0,-1],[2,.35,1]),box([2,0,-1],[3,.65,1])]
  const m = createMotor()
  let climbs = 0, peak = 0
  for (let i=0;i<90;i++) {
    m.step(dt,{x:1},steps)
    if (m.stepped) climbs++
    peak = Math.max(peak,m.position[1])
  }
  assert.equal(climbs,2)
  close(peak,.65)
  assert.ok(m.grounded)
  const reverse = createMotor({position:[2.5,.65,0]})
  for (let i=0;i<45;i++) {
    reverse.step(dt,{x:-1},steps)
    assert.ok(reverse.grounded)
  }
  close(reverse.position[1],0)
  const blocked = [
    [floor,box([1,0,-1],[2,.36,1])],
    [...steps,box([.9,2,-1],[2,3,1])],
    [...steps,box([0,2,-1],[.9,3,1])]
  ]
  for (const boxes of blocked) {
    const b = run(createMotor(),90,{x:1},boxes)
    close(b.position[0],1-b.radius)
    close(b.position[1],0)
  }
})

test('air control, double jump limit, ceiling, landing',()=>{
  const m = createMotor()
  m.step(dt,{jump:true},[floor])
  assert.ok(m.jumped && !m.grounded)
  run(m,15,{z:1})
  assert.ok(m.position[1]>.8 && m.position[2]<0)
  m.step(dt,{jump:true},[floor])
  assert.ok(m.jumped && m.airJumpsLeft===0)
  m.step(dt,{jump:true},[floor])
  assert.ok(!m.jumped)
  const ceiling = box([-5,3,-5],[5,4,5])
  let peak = 0, landed = 0
  for (let i=0;i<100;i++) {
    m.step(dt,{},[floor,ceiling])
    peak = Math.max(peak,m.position[1])
    if (m.landed) landed++
  }
  close(peak,3-m.height)
  assert.equal(landed,1)
  assert.equal(m.airJumpsLeft,1)
})

test('post-edge grace and buffered jump expire on simulation time',()=>{
  const edge = box([-10,-1,-10],[0,0,10])
  const fall = () => {
    const m = createMotor({airJumps:0,position:[.31,0,0]})
    m.velocity[0]=6
    m.step(dt,{x:1},[edge])
    assert.ok(!m.grounded)
    return m
  }
  assert.ok(run(fall(),6,{},[edge]).step(dt,{jump:true},[edge]).jumped)
  assert.ok(!run(fall(),14,{},[edge]).step(dt,{jump:true},[edge]).jumped)
  const land = height => {
    const m = createMotor({position:[0,height,0],airJumps:0})
    m.step(dt,{jump:true},[floor])
    for(let i=0;i<60 && !m.landed;i++) m.step(dt,{},[floor])
    assert.ok(m.landed)
    return m
  }
  assert.ok(land(.08).jumped)
  assert.ok(land(1).grounded)
})

test('slide preserves momentum and stand-up waits for clearance',()=>{
  const m = run(createMotor(),45,{x:1})
  const tunnel = box([m.position[0]+1,1.3,-1],[m.position[0]+3,3,1])
  m.step(dt,{crouch:true},[floor,tunnel])
  assert.ok(m.sliding && m.crouched && m.velocity[0]>8)
  run(m,20,{crouch:true},[floor,tunnel])
  run(m,3,{x:1},[floor,tunnel])
  assert.ok(m.crouched && !m.sliding)
  run(m,90,{x:1},[floor,tunnel])
  assert.equal(m.height,1.8)
  assert.ok(!m.crouched)
})

test('2D ignores Z constraints and yaw, preserves the depth plane',()=>{
  const m = createMotor({dimension:2,position:[0,0,21]})
  const base = box([-10,-1],[10,0])
  run(m,120,{x:1,z:1,yaw:Math.PI},[base,wall])
  close(m.position[0],1-m.radius)
  close(m.position[2],21)
  assert.ok(m.grounded)
  m.step(dt,{jump:true},[base])
  assert.ok(m.velocity[1]>0)
})

test('spawn overlap, invalid data and blocked fits',()=>{
  const m = createMotor({position:[.8,-.01,0]})
  m.step(dt,{},[floor,wall])
  close(m.position[0],1-m.radius)
  close(m.position[1],0)
  const crushed = createMotor()
  crushed.step(dt,{},[floor,box([-10,1.4,-5],[10,2,5])])
  assert.ok(crushed.stuck)
  assert.deepEqual(crushed.position,[0,0,0])
  assert.throws(()=>createMotor({dimension:4}))
  assert.throws(()=>createMotor({radius:NaN}))
  assert.throws(()=>m.step(0))
  assert.throws(()=>m.step(dt,{x:NaN}))
  assert.throws(()=>m.step(dt,{},[box([1,0,0],[0,0,0])]))
})

test('dash distance across tick rates and capped slide boost',()=>{
  for (const hz of [30,60,120,240]) {
    const m = createMotor()
    for (let i=0;i<hz;i++) m.step(1/hz,{x:1,dash:i===0},[floor])
    close(m.position[0],22*.135 + 8*(1-.135))
    for (let i=0;i<hz;i++) {
      m.step(1/hz,{x:1,crouch:i%2===0},[floor])
      assert.ok(m.velocity[0]<=10)
    }
  }
})

test('broad phase preserves source IDs and collision checks after repair',()=>{
  const ground = box([-1,-1,-1],[1,0,1])
  delete ground.id
  const m = createMotor({height:.8})
  m.step(dt,{},[box([4,0,0],[6,5,6]),ground])
  assert.equal(m.groundId,1)
  const n = createMotor({position:[.5,0,0]})
  n.step(dt,{},[box([0,-3,-5],[2,4,5]),box([-2,-1,-1],[-.2,0,1],'repaired')])
  assert.equal(n.groundId,'repaired')
})

const snapshot = ({step,reset,reconcile,...state}) => structuredClone(state)
test('reset preserves references and behaves like a new motor after a buffered dash and jump',()=>{
  const options = {height:2.1,airJumps:1}
  const m = createMotor(options), p = m.position, v = m.velocity
  m.step(dt,{jump:true,dash:true,crouch:true},[floor])
  m.step(dt,{jump:true,crouch:true},[floor])
  m.step(dt,{jump:true,crouch:true},[floor])
  assert.ok(m.dashing && m.crouched && !m.airJumpsLeft && m.dashCooldown>0)
  assert.equal(m.standingHeight,2.1)
  const position=[5,0,-2], fresh=createMotor({...options,position})
  assert.equal(m.reset(position),m)
  assert.equal(m.position,p)
  assert.equal(m.velocity,v)
  assert.deepEqual(snapshot(m),snapshot(fresh))
  for (const input of [{},{dash:true,x:1},{jump:true},{}]) {
    m.step(dt,input,[floor])
    fresh.step(dt,input,[floor])
    assert.deepEqual(snapshot(m),snapshot(fresh))
  }
  assert.deepEqual(position,[5,0,-2])
})

test('reset clears slide, crouch edge and ledge grace, even in XY mode',()=>{
  const m=createMotor({dimension:2,position:[0,0,7],airJumps:0})
  run(m,45,{x:-1}).step(dt,{crouch:true},[floor])
  assert.ok(m.sliding && m.crouched && m.grounded)
  m.reset([3,5,50])
  assert.deepEqual(m.position,[3,5,7])
  m.step(dt,{jump:true,dash:true},[])
  assert.ok(!m.jumped && m.velocity[1]<0 && m.velocity[0]>0)
  m.reset(new Float64Array([2,0]))
  assert.deepEqual(m.position,[2,0,7])
  assert.ok(!m.step(dt,{crouch:true},[floor]).sliding)
  m.reset(m.position)
  m.velocity[0]=8
  assert.ok(m.step(dt,{crouch:true},[floor]).sliding)
})

test('invalid reset leaves state and pending movement unchanged',()=>{
  for (const dimension of [2,3]) {
    const m=createMotor({dimension}), control=createMotor({dimension})
    for (const actor of [m,control]) actor.step(dt,{x:-1,dash:true,jump:true},[floor])
    for (const bad of [null,undefined,[3],[1,NaN],[1,0,Infinity],[1,0,0,0],['1',0,0],
                       ...(dimension===3?[[1,0]]:[])]) {
      assert.throws(()=>m.reset(bad),/reset position/)
      assert.deepEqual(snapshot(m),snapshot(control))
    }
    run(m,20)
    run(control,20)
    assert.deepEqual(snapshot(m),snapshot(control))
    const target=m.velocity.slice()
    m.reset(m.velocity)
    assert.deepEqual(m.position,target)
    assert.deepEqual(m.velocity,[0,0,0])
  }
})

test('contact reconciliation refreshes support beyond the sweep and preserves dash momentum',()=>{
  const strips=[box([-3,-1,-8],[0,0,8],'left'),box([1,-1,-8],[4,0,8],'right')]
  const m=createMotor({position:[-1,0,0]})
  m.step(dt,{dash:true,z:1},strips)
  assert.equal(m.groundId,'left')
  const velocity=m.velocity.slice(), cooldown=m.dashCooldown
  m.position[0]=1.5
  const corrected=m.position.slice()
  assert.equal(m.reconcile(strips),m)
  assert.equal(m.groundId,'right')
  assert.ok(m.grounded && !m.landed && !m.stepped && m.dashing)
  assert.deepEqual(m.velocity,velocity)
  assert.deepEqual(m.position,corrected)
  assert.equal(m.dashCooldown,cooldown)
  m.step(dt,{},strips)
  close(m.position[2],corrected[2]+velocity[2]*dt)
})

test('contact off a step clears stair and slide flags, with finite jump grace in XY',()=>{
  const terrain=[box([-5,-1],[5,0],'base'),box([.33,0],[1,.2],'riser')]
  const offEdge=()=>{
    const m=createMotor({dimension:2,position:[0,0,4],airJumps:0})
    m.velocity[0]=8
    m.step(dt,{crouch:true},terrain)
    assert.ok(m.grounded && m.stepped && m.sliding)
    m.position[0]=2
    m.reconcile(terrain)
    assert.deepEqual(m.position,[2,.2,4])
    assert.equal(m.groundId,null)
    assert.ok(!m.landed && !m.grounded && !m.stepped && !m.sliding && m.crouched)
    return m
  }
  const quick=offEdge(),late=offEdge()
  for(let i=0;i<100;i++) quick.reconcile(terrain)
  assert.ok(quick.step(dt,{jump:true},terrain).jumped)
  for(let i=0;i<13;i++) late.step(dt,{},terrain).reconcile(terrain)
  assert.ok(!late.step(dt,{jump:true},terrain).jumped)
})

test('support after separation respects jump direction, landing pulses and vertical tolerance',()=>{
  const m=createMotor({position:[0,1,0]})
  m.step(dt,{jump:true},[floor])
  assert.equal(m.airJumpsLeft,0)
  m.position[1]=0
  const upward=m.velocity[1]
  m.reconcile([floor])
  assert.ok(!m.grounded && m.jumped && !m.landed)
  assert.equal(m.velocity[1],upward)
  m.position[1]=.003
  m.velocity[1]=-2
  m.reconcile([floor])
  assert.ok(!m.grounded)
  assert.equal(m.position[1],.003)
  assert.equal(m.velocity[1],-2)
  m.position[1]=1.5e-8
  m.reconcile([floor]).reconcile([floor])
  assert.ok(m.grounded && m.landed)
  assert.equal(m.groundId,'floor')
  assert.equal(m.position[1],0)
  assert.equal(m.velocity[1],0)
  assert.equal(m.airJumpsLeft,1)
  m.step(dt,{},[floor]).reconcile([floor])
  assert.ok(!m.landed)
  m.reset([0,.001,0])
  m.velocity[1]=-1
  m.step(dt,{},[floor])
  assert.ok(m.landed)
  m.reconcile([])
  assert.ok(!m.grounded && !m.landed)
})

test('rotated axial input can traverse a gap exactly as wide as the body',()=>{
  const walls=[floor,box([-.2,0,-8],[.2,3,-.32]),box([-.2,0,.32],[.2,3,8])]
  for(const sign of [-1,1]){
    const m=createMotor({position:[-sign*2,0,0]})
    run(m,80,{z:1,yaw:sign*Math.PI/2},walls)
    assert.ok(m.position[0]*sign>2)
    close(m.position[2],0)
  }
})
