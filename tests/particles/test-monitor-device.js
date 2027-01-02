// Device sessions, MIDI pickup and ink. Synthetic events only.
import assert from 'node:assert/strict'
import {Device,penSample,installPen} from '../../live/monitor/device.js'

const send=(to,type,props={})=>to.dispatchEvent(Object.assign(new Event(type),props))
const access=Object.assign(new EventTarget(),{inputs:new Map()})
function connect(id){
 const p=Object.assign(new EventTarget(),{id,state:'connected',close(){this.closed=true}})
 access.inputs.set(id,p)
 send(access,'statechange')
 return p
}
const cc=(port,n,v,status=176)=>send(port,'midimessage',{data:new Uint8Array([status,n,v])})
const original=Object.getOwnPropertyDescriptor(globalThis,'navigator')
const nav={}
Object.defineProperty(globalThis,'navigator',{value:nav,configurable:true})
try{
 const values=[],messages=[]
 let target=.5
 const d=new Device({onValue:v=>values.push(v),onStatus:m=>messages.push(m),getValue:()=>target})
 assert.equal(await d.learn(),false)
 nav.requestMIDIAccess=async()=>{throw new DOMException('no','SecurityError')}
 assert.equal(await d.learn(),false)
 assert.match(messages.at(-1),/negato/)
 let grant
 nav.requestMIDIAccess=()=>new Promise(resolve=>{grant=resolve})
 const pending=d.learn()
 d.stop()
 grant(access)
 assert.equal(await pending,false)
 const a=connect('a')
 cc(a,7,64)
 assert.deepEqual(values,[])
 access.inputs.clear()
 nav.requestMIDIAccess=async opts=>{
  assert.equal(opts.sysex,false)
  return access
 }
 assert.equal(await d.learn(),true)
 assert.match(messages.at(-1),/Collega/)
 const b=connect('b'),c=connect('c')
 cc(b,64,127)
 cc(b,123,0)
 cc(b,1,100,144)
 cc(b,7,10,177)
 cc(c,7,64,177)
 cc(b,7,64)
 cc(b,8,64,177)
 assert.deepEqual(values,[])
 cc(b,7,70,177)
 cc(b,7,127,177)
 assert.deepEqual(values,[70/127,1])
 b.state='disconnected'
 send(access,'statechange')
 assert.match(messages.at(-1),/scollegato/)
 cc(b,7,0,177)
 target=.25
 const back=connect('b')
 cc(back,7,0,177)
 assert.equal(values.length,2)
 cc(back,7,32,177)
 assert.equal(values.at(-1),32/127)
 d.stop()
 assert.ok(back.closed)
 cc(back,7,127,177)
 assert.equal(values.length,3)
}finally{
 if(original)Object.defineProperty(globalThis,'navigator',original)
 else delete globalThis.navigator
}

const rect={left:10,top:50,width:800,height:400}
assert.deepEqual(penSample({clientX:-7,clientY:1000,tiltX:-100,tiltY:110,pressure:2},rect),
 {x:0,y:1,pressure:1,tiltX:-90,tiltY:90})
const widths=[],strokes=[]
let rollbacks=0
const ctx={
 save(){},restore(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},drawImage(){},
 stroke(){widths.push(this.lineWidth)},clearRect(){rollbacks++}
}
const canvas=Object.assign(new EventTarget(),{
 width:1600,height:800,style:{touchAction:'auto'},getBoundingClientRect:()=>rect,
 getContext:()=>ctx,ownerDocument:{createElement:()=>({getContext:()=>ctx})},
 setPointerCapture(id){this.id=id},hasPointerCapture(id){return this.id===id},
 releasePointerCapture(){this.id=null}
})
const pen=(type,x,attrs={})=>send(canvas,'pointer'+type,{button:0,pointerId:1,clientX:x,clientY:150,...attrs})
const dispose=installPen(canvas,{onStroke:s=>strokes.push(s)})
pen('down',10)
pen('move',15,{pointerId:2})
pen('move',80,{pressure:.9,getCoalescedEvents:()=>[{clientX:40,clientY:150,pressure:.2}]})
pen('up',90)
assert.equal(strokes[0].length,4)
assert.ok(widths[1]>widths[0])
assert.deepEqual(strokes[0].at(-1),{x:.1,y:.25,pressure:.9,tiltX:0,tiltY:0})
pen('down',10)
for(let i=1;i<2000;i++)pen('move',10+i*.4)
pen('up',810)
assert.ok(strokes[1].length<=256&&strokes[1].length>=128)
assert.equal(strokes[1][0].x,0)
assert.equal(strokes[1].at(-1).x,1)
pen('down',40)
pen('cancel',40)
assert.equal(rollbacks,1)
pen('down',40)
dispose()
assert.equal(rollbacks,2)
assert.equal(canvas.style.touchAction,'auto')
pen('down',10)
pen('up',20)
assert.equal(strokes.length,2)
console.log('Monitor device OK · MIDI pickup and reconnect, pen samples, thinning and cancellation')
