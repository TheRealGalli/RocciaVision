import test from 'node:test'
import assert from 'node:assert/strict'
import {createInput} from '../../engine/game/input.js'

function target() {
  const events=new Map()
  return {
    addEventListener(type,fn){
      if(!events.has(type)) events.set(type,new Set())
      events.get(type).add(fn)
    },
    removeEventListener(type,fn){events.get(type)?.delete(fn)},
    emit(type,args={}){
      const e={target:this,defaultPrevented:false, preventDefault(){this.defaultPrevented=true}, ...args}
      events.get(type)?.forEach(f=>f(e))
      return e
    },
    remaining(){return [...events.values()].reduce((acc,set)=>acc+set.size,0)}
  }
}
function fixture(opts){
  const pads=[], win={...target(),navigator:{getGamepads:()=>pads}}
  const doc={...target(),defaultView:win,pointerLockElement:null,
    exitPointerLock(){this.pointerLockElement=null;this.emit('pointerlockchange')}}
  const canvas={...target(),ownerDocument:doc,requests:0,
    getBoundingClientRect:()=>({left:30,top:15,width:300,height:100}),
    requestPointerLock(){this.requests++}}
  const lock=()=>{doc.pointerLockElement=canvas;doc.emit('pointerlockchange')}
  const activate=()=>{canvas.emit('click');lock()}
  const input=createInput(canvas,opts)
  return {input,win,doc,canvas,lock,activate,pads}
}
const close=(v,n)=>assert.ok(Math.abs(v-n)<1e-10,v+' != '+n)
test('Capture is opt-in. Keyboard and relative mouse controls, single-tick pulses and rapid taps',()=>{
  const {input,win,doc,canvas,lock}=fixture({yaw:1,pitch:-.5})
  assert.equal(win.emit('keydown',{code:'KeyW'}).defaultPrevented,false)
  canvas.emit('mousedown',{button:0})
  win.emit('mouseup',{button:0})
  canvas.emit('click')
  assert.equal(canvas.requests,1)
  assert.equal(input.active,false)
  lock()
  assert.equal(input.active,true)
  assert.equal(input.locked,true)
  assert.equal(input.sample().fire,false)
  doc.emit('mousemove',{movementX:12,movementY:-8})
  doc.emit('mousemove',{movementX:-2,movementY:-2})
  assert.equal(win.emit('keydown',{code:'KeyW'}).defaultPrevented,true)
  for(const code of ['KeyD','Space','ShiftLeft','KeyC']) win.emit('keydown',{code})
  win.emit('keyup',{code:'ShiftLeft'})
  canvas.emit('mousedown',{button:0})
  win.emit('mouseup',{button:0})
  const out={}
  assert.equal(input.sample(1/120,out),out)
  close(out.x,Math.SQRT1_2)
  close(out.z,Math.SQRT1_2)
  close(out.yaw,1.02)
  close(out.pitch,-.48)
  assert.ok(out.jump&&out.dash&&out.crouch&&out.fire)
  win.emit('keydown',{code:'Space',repeat:true})
  const next=input.sample()
  assert.ok(!next.jump&&!next.dash&&!next.fire&&next.crouch)
  close(next.yaw,out.yaw)
  doc.emit('mousemove',{movementY:1e6})
  assert.ok(input.sample().pitch>=-Math.PI/2)
  win.emit('keyup',{code:'Space'})
  win.emit('keydown',{code:'Space'})
  assert.equal(input.sample().jump,true)
})

test('All release paths clear held and latched controls; destroy detaches listeners',()=>{
  const {input,win,doc,canvas,activate}=fixture()
  for(const release of [
    ()=>win.emit('blur'),()=>doc.exitPointerLock(),
    ()=>{doc.hidden=true;doc.emit('visibilitychange');doc.hidden=false},
    ()=>win.emit('keydown',{code:'Escape'}),
    ()=>input.destroy()
  ]){
    activate()
    win.emit('keydown',{code:'KeyW'})
    win.emit('keydown',{code:'KeyR'})
    canvas.emit('mousedown',{button:0})
    release()
    assert.equal(input.active,false)
    assert.equal(input.locked,false)
    const result=input.sample()
    assert.ok(!result.fire&&!result.reload&&!result.z)
  }
  input.destroy()
  input.capture()
  assert.equal(doc.remaining()+win.remaining()+canvas.remaining(),0)
  assert.equal(canvas.requests,5)
})
test('Rejected lock falls back to inactivity; retry and late lock after blur',async()=>{
  const errors=[]
  const {input,canvas,lock,win}=fixture({onLockError:e=>errors.push(e)})
  canvas.requestPointerLock=()=>Promise.reject(Error('denied'))
  input.capture()
  await Promise.resolve()
  assert.equal(errors.length,1)
  assert.equal(input.active,false)
  canvas.requestPointerLock=()=>{}
  input.capture()
  win.emit('blur')
  lock()
  assert.equal(input.locked,false)
  assert.equal(input.active,false)
  input.capture()
  lock()
  assert.equal(input.active,true)
})
test('Keyboard and mouse remapping, simultaneous alternatives, unbound actions and reset',()=>{
  const {input,win,canvas,activate}=fixture({bindings:{jump:['KeyF','Mouse2'],fire:[],forward:'KeyI'}})
  activate()
  input.setLook(7,0)
  win.emit('keydown',{code:'KeyW'})
  canvas.emit('mousedown',{button:0})
  win.emit('keydown',{code:'KeyF'})
  const tick=input.sample()
  assert.ok(tick.jump&&!tick.fire&&!tick.z)
  canvas.emit('mousedown',{button:2})
  win.emit('keyup',{code:'KeyF'})
  assert.equal(input.sample().jump,false)
  win.emit('mouseup',{button:2})
  canvas.emit('mousedown',{button:2})
  win.emit('keydown',{code:'KeyI'})
  assert.equal(input.sample().jump,true)
  input.reset()
  assert.equal(input.sample().z,0)
  assert.equal(input.sample().yaw,7)
})
test('XY aim uses CSS coordinates, tracks moving origin and preserves horizontal movement',()=>{
  const {input,canvas,win,doc}=fixture({dimension:2})
  canvas.emit('mousedown',{button:0,clientX:140,clientY:25})
  assert.equal(input.active,true)
  assert.equal(canvas.requests,0)
  win.emit('keydown',{code:'KeyW'})
  win.emit('keydown',{code:'KeyD'})
  const result=input.sample()
  assert.ok(result.fire)
  close(result.x,1)
  close(result.z,0)
  close(result.yaw,-Math.PI/2)
  close(result.pitch,Math.PI/4)
  doc.emit('mousemove',{clientX:220,clientY:105})
  close(input.sample().yaw,Math.PI/2)
  close(input.sample().pitch,-Math.PI/4)
  win.emit('mousedown',{target:{}})
  assert.equal(input.active,false)
  let origin=[10,20]
  const custom=fixture({dimension:2,aimOrigin:()=>origin})
  custom.canvas.emit('mousedown',{button:0,clientX:15,clientY:20})
  close(custom.input.sample().yaw,Math.PI/2)
  origin=[20,20]
  close(custom.input.sample().yaw,-Math.PI/2)
})
test('Standard pad sticks use radial dead zones, tick-scaled rotation and rising button edges',()=>{
  const {input,pads,activate}=fixture({lookSpeed:3})
  const pad={index:1,axes:[.05,-.05,1,0],buttons:[{pressed:true}]}
  pads.push(null,pad)
  assert.ok(!input.sample().jump)
  activate()
  const first=input.sample(1/60)
  assert.ok(!first.x&&!first.z&&first.jump)
  close(first.yaw,.05)
  pad.axes=[1,1,0,-1]
  pad.buttons[7]={value:.9}
  const tick=input.sample(1/120)
  close(tick.x,Math.SQRT1_2)
  close(tick.z,-Math.SQRT1_2)
  close(tick.pitch,.025)
  assert.ok(!tick.jump&&tick.fire)
  pad.connected=false
  assert.ok(!input.sample().fire)
  pad.connected=true
  pad.axes=[NaN,Infinity,-Infinity,NaN]
  close(input.sample().pitch,.025)
  input.release()
  assert.ok(!input.sample().fire)
})
test('Zero-step frames retain digital pad taps once without integrating the stick or consuming mouse edges',()=>{
  const {input,win,canvas,pads,activate}=fixture({bindings:{right:'Pad5'}})
  const pad={buttons:[],axes:[0,0,1,0]}
  pads.push(pad)
  activate()
  canvas.emit('mousedown',{button:0})
  win.emit('mouseup',{button:0})
  for(const index of [0,1,4,5])pad.buttons[index]={pressed:true}
  input.captureButtons()
  input.captureButtons()
  pad.buttons=[]
  input.captureButtons()
  const first=input.sample(1/120)
  close(first.yaw,3.6/120)
  assert.ok(first.jump&&first.dash&&first.fire&&first.crouch&&first.x===1)
  const second=input.sample(1/120)
  assert.ok(!second.jump&&!second.dash&&!second.fire&&!second.crouch&&!second.x)
  pad.buttons=[{pressed:true}]
  input.captureButtons()
  assert.ok(input.sample().jump)
  input.captureButtons()
  assert.ok(!input.sample().jump)
  pad.buttons[1]={pressed:true}
  input.captureButtons()
  pad.buttons=[]
  win.emit('blur')
  activate()
  assert.ok(!input.sample().crouch)
})
test('Validate options before registering listeners',()=>{
  for(const opts of [{sensitivity:NaN},{deadZone:1},{bindings:{move:'KeyR'}},{pitch:Infinity}]){
    assert.throws(()=>fixture(opts))
  }
})
test('Alternate devices share a single jump latch; Command shortcuts cannot strand keys',()=>{
  const {input,win,pads,activate}=fixture()
  activate()
  const b={pressed:true}
  pads.push({buttons:[b]})
  assert.equal(input.sample().jump,true)
  win.emit('keydown',{code:'Space'})
  assert.equal(input.sample().jump,false)
  b.pressed=false
  assert.equal(input.sample().jump,false)
  b.pressed=true
  assert.equal(input.sample().jump,false)
  win.emit('keydown',{code:'KeyW'})
  assert.equal(input.sample().z,1)
  assert.equal(win.emit('keydown',{code:'MetaLeft',metaKey:true}).defaultPrevented,false)
  assert.equal(input.sample().z,0)
})
test('Reset while waiting for pointer lock cannot leave the browser captured after teardown',async()=>{
  const {input,canvas,doc}=fixture()
  let grant
  canvas.requestPointerLock=()=>new Promise(resolve=>{grant=resolve})
  input.capture()
  input.destroy()
  doc.pointerLockElement=canvas
  grant()
  await Promise.resolve()
  assert.equal(doc.pointerLockElement,null)
})
