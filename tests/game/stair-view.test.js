import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// The first riser is at X=0. Only the player's support changes discontinuously.
// All other camera effects are disabled, including landing and movement sway.
const bottom={id:'bottom',center:[-2,-.1,0],dimensions:[4,.2,2]}
const flight={id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,2],stairs:{count:12}}
const top={id:'top',center:[5.84,1.2,0],dimensions:[4,2.4,2]}
const player={position:[-1,0,0],motor:{maxSpeed:4}}
const dt=1/120
function scene(stepSmooth,options={}){
  const comfort={intensity:0}
  if(stepSmooth!==undefined)comfort.stepSmooth=stepSmooth
  return createWorld({elements:[bottom,flight,top],player,comfort,...options})
}
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b} (tolerance ${tol})`)
const eye=(w,alpha=1)=>w.frame(alpha).camera.position[1]
const state=w=>{
  const m=w.player.motor
  return [...m.position,...m.velocity,m.grounded,m.groundId,m.stepped,m.landed,m.jumped,m.height,...w.player.center]
}

for(const hz of [60,120])test('twelve metric risers both ways with stable optical interpolation at '+hz+' Hz',()=>{
  const config={clock:{hz}}
  const raw=scene(undefined,config),off=scene(0,config),smooth=scene(.09,config)
  for(const direction of [1,-1]){
    let count=0,maxRaw=0,maxSmooth=0
    const supports=new Set()
    for(let i=0;i<3*hz;i++){
      const move=()=>({x:i<1.5*hz?direction:0})
      const before=eye(smooth),reference=eye(raw)
      for(const w of [raw,off,smooth])w.advance(1/hz,move).frame(1)
      const m=raw.player.motor
      assert.ok(m.grounded)
      if(raw.boxes.some(b=>b.elementId==='flight'&&b.id===m.groundId))supports.add(m.groundId)
      assert.deepEqual(state(raw),state(smooth))
      assert.deepEqual(off.camera,raw.camera)
      const actual=eye(smooth),base=eye(raw)
      close(base,m.position[1]+m.height*.88)
      if(Math.abs(base-reference)>.1){
        close(base-reference,direction*.2)
        count++
      }
      maxRaw=Math.max(maxRaw,Math.abs(base-reference))
      maxSmooth=Math.max(maxSmooth,Math.abs(actual-before))
      // Sampling out of order must never consume the remaining smoothing.
      close(eye(smooth,0),before)
      const middle=eye(smooth,.5)
      assert.ok(middle>=Math.min(before,actual)-1e-8&&middle<=Math.max(before,actual)+1e-8)
      close(eye(smooth),actual)
      close(smooth.camera.position[0],raw.camera.position[0])
      close(smooth.camera.position[2],raw.camera.position[2])
    }
    assert.equal(count,12)
    assert.equal(supports.size,12)
    close(maxRaw,.2)
    assert.ok(maxSmooth<.8*maxRaw,`peak ${maxSmooth} at ${hz} Hz, direction ${direction}`)
    close(smooth.player.motor.position[1],direction===1?2.4:0)
    close(eye(smooth),eye(raw),1e-5)
  }
})

test('step correction does not treat flight or landing as stairs',()=>{
  const smooth=scene(.09),raw=scene(0)
  let airborne=0
  for(let i=0;i<120;i++){
    const jump=()=>({jump:i===2})
    for(const w of [raw,smooth])w.advance(dt,jump)
    if(!raw.player.motor.grounded)airborne++
    for(const t of [0,.5,1])close(eye(smooth,t),eye(raw,t))
  }
  assert.ok(airborne>60&&raw.player.motor.grounded)
  // Interrupt a real step. By the end of the landing the view must have
  // returned to the physical eye, with no residual from the first riser.
  for(let i=0;i<120&&!raw.player.motor.stepped;i++)
    for(const w of [raw,smooth])w.advance(dt,()=>({x:1}))
  assert.ok(raw.player.motor.stepped&&eye(smooth)<eye(raw))
  for(let i=0;i<240;i++){
    for(const w of [raw,smooth])w.advance(dt,()=>({jump:i===0,x:i<36?-1:0}))
    if(!i)assert.ok(smooth.player.motor.jumped)
    assert.deepEqual(state(smooth),state(raw))
    if(i>100)close(eye(smooth),eye(raw),1e-4)
  }
  assert.ok(smooth.player.motor.grounded)
})

test('descending into low headroom keeps the camera under the ceiling',()=>{
  const roof={id:'roof',center:[-2.1,1.91,0],dimensions:[3.8,.2,2]}
  const w=scene(.25,{elements:[bottom,flight,top,roof],
    player:{position:[4.8,2.4,0],motor:{maxSpeed:5,radius:.08}}})
  let under=0
  for(let i=0;i<155;i++){
    w.advance(dt,()=>({x:-1}))
    assert.ok(w.player.motor.grounded)
    for(const alpha of [0,.5,1]){
      const [x,y]=w.frame(alpha).camera.position
      if(x<-.2){
        assert.ok(y<1.81,`eye at ${y} m under 1.81 m clearance`)
        under++
      }
    }
  }
  assert.ok(under>10)
})

test('a fall recovery removes an unfinished step at every interpolation phase',()=>{
  const w=scene(.09,{player:{...player,recovery:{below:-2}}})
  const m=w.player.motor
  for(let i=0;i<120&&!m.stepped;i++)w.advance(dt,()=>({x:1}))
  assert.ok(m.stepped&&eye(w)<m.position[1]+.88*m.height)
  m.position[1]=-5
  w.advance(dt)
  assert.equal(w.player.recoveries,1)
  for(const alpha of [0,.25,.5,1])assert.deepEqual(w.frame(alpha).camera.position,[-1,1.584,0])
})

test('XY view stays centred on the physical actor, configuration rejects invalid times',()=>{
  for(const bad of [-.01,.251,'0.09',NaN,Infinity])assert.throws(()=>scene(bad),/stepSmooth/)
  const a=scene(.09,{dimension:2}),b=scene(undefined,{dimension:2})
  for(let i=0;i<180;i++){
    for(const w of [a,b])w.advance(dt,()=>({x:1})).frame(.35)
    assert.deepEqual(a.camera,b.camera)
    close(a.camera.position[1],a.player.visual.position[1])
  }
  close(a.player.motor.position[1],2.4)
})

test('grouping two simulation ticks per display frame leaves the same eye path',()=>{
  const single=scene(.09),double=scene(.09)
  const control=(_,tick)=>({x:tick<=180?1:tick<=240?0:tick<=420?-1:0})
  let last=eye(double),max=0
  for(let i=0;i<240;i++){
    single.advance(dt,control).frame(.4)
    single.advance(dt,control).frame(.4)
    double.advance(2*dt,control).frame(.4)
    assert.deepEqual(single.camera,double.camera)
    const y=eye(double)
    max=Math.max(max,Math.abs(y-last))
    last=y
  }
  assert.ok(max>0&&max<.16,`peak over two 120 Hz ticks: ${max}`)
})
