import test from 'node:test'
import assert from 'node:assert/strict'
import {createInput} from '../../engine/game/input.js'
import {createWorld} from '../../engine/game/world.js'

// Times are in milliseconds. One browser frame can drive zero, one or
// several simulation ticks. Reuse the host's output object between samples.
function replay(rate,events,start=8){
  const win=new EventTarget()
  const doc=Object.assign(new EventTarget(),{defaultView:win})
  const canvas=Object.assign(new EventTarget(),{ownerDocument:doc})
  const input=createInput(canvas,{pointerLock:false,gamepad:false})
  input.capture()
  const world=createWorld({clock:{hz:120},player:{position:[0,0,start]},
    boxes:[{min:[-10,-.25,-20],max:[10,0,20]}],
    elements:[{id:'door',center:[0,1.5,0],dimensions:[5,3,.2],opening:{width:.64,height:1.10}}]})
  const controls={},ticks=[],idle=[]
  let next=0
  for(let frame=1;frame<=rate;frame++){
    while(next<events.length&&events[next][0]<=1000*frame/rate){
      const [,code,down]=events[next++]
      win.dispatchEvent(Object.assign(new Event(down?'keydown':'keyup'),{code}))
    }
    world.advance(1/rate,(dt,tick)=>{
      input.sample(dt,controls)
      ticks.push({tick,...controls})
      return controls
    })
    if(!world.clock.steps){
      idle.push(frame)
      input.captureButtons()
    }
  }
  input.destroy()
  assert.equal(world.clock.tick,120)
  assert.equal(world.clock.dropped,0)
  return {ticks,idle,position:world.player.motor.position}
}

test('a short crouch across the zero-step frame at 144 Hz lets the player enter a low doorway',()=>{
  const forward=[0,'KeyW',true]
  const blocked=replay(144,[forward],.6)
  assert.ok(Math.abs(blocked.position[2]-.42)<1e-8)
  for(const rate of [30,60,144]){
    // At 144 Hz tick 15 ran at 125 ms. Frame 19 at 131.94 ms has no
    // step. By tick 16 at 138.89 ms the crouch key is already released.
    const {ticks,idle,position}=replay(rate,[forward,[126,'KeyC',true],[137,'KeyC',false]],.6)
    if(rate===144){
      assert.ok(idle.includes(19))
      assert.deepEqual(ticks.filter(u=>u.crouch).map(u=>u.tick),[16])
    }
    assert.ok(position[2]<-1,'doorway blocked at '+rate+' Hz')
  }
})

test('a released one-millisecond forward tap contributes exactly one tick at each display rate',()=>{
  for(const rate of [30,60,144]){
    const {ticks,position}=replay(rate,[[126,'KeyW',true],[127,'KeyW',false]])
    assert.deepEqual(ticks.filter(u=>u.z!==0).map(u=>u.z),[1])
    assert.ok(position[2]<8)
  }
})

test('a held reverse key wins over a released forward tap before the next tick',()=>{
  const {ticks}=replay(144,[[126,'KeyW',true],[127,'KeyW',false],[130,'KeyS',true],[139,'KeyS',false]])
  assert.deepEqual(ticks.filter(u=>u.z!==0).map(u=>[u.tick,u.z]),[[16,-1]])
})

test('a released lateral tap and simultaneous dash keep the same direction on a zero-step frame',()=>{
  const {ticks,position}=replay(144,[[126,'KeyD',true],[126,'ShiftLeft',true],
    [137,'KeyD',false],[137,'ShiftLeft',false]])
  assert.deepEqual(ticks.filter(u=>u.x||u.dash).map(u=>[u.tick,u.x,u.dash]),[[16,1,true]])
  assert.ok(position[0]>2)
  assert.equal(position[2],8)
})
