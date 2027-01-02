// Device-free browser doubles. No decoding, audio output, drawing or timers
// are needed to drive the simulated master and media clocks.
import assert from 'node:assert/strict'
import {Transport} from '../../live/monitor/transport.js'

let now=5000,ctx
const original=globalThis.AudioContext
const perf=Object.getOwnPropertyDescriptor(globalThis,'performance')
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}})

class Media extends EventTarget {
 plays=0
 paused=true
 pause(){this.paused=true}
 play(){
  this.plays++
  this.paused=false
  this.ended=false
  return this.pending??Promise.resolve()
 }
 removeAttribute(key){delete this[key]}
 load(){this.currentTime=0;this.readyState=0;this.duration=NaN;this.ended=false;this.error=null}
 event(name){this.dispatchEvent(new Event(name))}
 metadata(seconds){this.duration=seconds;this.readyState=1;this.event('loadedmetadata')}
}
class Node {
 connect(output){this.output=output}
 disconnect(){this.output=null}
}
class Context {
 sampleRate=48000
 currentTime=30
 destination={}
 state='suspended'
 constructor(){assert.ok(!ctx);ctx=this}
 createBiquadFilter(){
  return this.low=Object.assign(new Node(),{Q:{},frequency:{setTargetAtTime:(...args)=>{this.ramp=args}}})
 }
 createMediaElementSource(media){this.media=media;return this.source=new Node()}
 async resume(){this.state='running'}
 async close(){this.state='closed'}
}

globalThis.AudioContext=Context
const audio=new Media(),messages=[]
const tr=new Transport({audio,onStatus:s=>messages.push(s)})
try{
 assert.equal(audio.autoplay,false)
 assert.ok(audio.volume>0&&audio.volume<.5)
 assert.equal(tr.time(),0)
 tr.setSource('',30,34)
 assert.ok(await tr.play(1))
 now+=500
 assert.equal(tr.time(),1.5)
 tr.pause()
 now+=9000
 assert.equal(tr.time(),1.5)
 assert.equal(tr.ended,false)
 assert.ok(await tr.play(3.75))
 now+=500
 assert.equal(tr.ended,true)
 assert.equal(tr.time(),4)
 assert.equal(await tr.play(4),false)
 tr.setSource('',.1,.8)
 assert.equal(await tr.play(.7),false)
 assert.ok(tr.ended)
 assert.equal(audio.plays,0)
 assert.equal(ctx,undefined)

 tr.setSource('mix.wav',10,20)
 tr.filter(.5)
 assert.equal(ctx,undefined)
 assert.equal(audio.plays,0)
 const opening=tr.play(3)
 assert.equal(audio.plays,1)
 assert.equal(audio.currentTime,13)
 assert.equal(ctx.media,audio)
 assert.equal(ctx.state,'running')
 assert.ok(await opening)
 assert.equal(ctx.source.output,ctx.low)
 assert.equal(ctx.low.type,'lowpass')
 assert.equal(ctx.low.output,ctx.destination)
 assert.ok(ctx.ramp[0]>80&&ctx.ramp[0]<20000)
 tr.filter(0)
 assert.equal(ctx.ramp[0],80)
 tr.filter(1)
 assert.equal(ctx.ramp[0],20000)
 tr.filter(null)
 assert.equal(ctx.source.output,ctx.destination)
 assert.throws(()=>tr.filter(NaN))
 assert.throws(()=>tr.filter(2))
 assert.throws(()=>tr.setSource('bad',0,0))
 await assert.rejects(tr.play(-1))
 audio.metadata(45)
 now+=10000
 assert.equal(tr.time(),3)
 audio.currentTime=15.25
 assert.equal(tr.time(),5.25)
 audio.currentTime=11
 assert.equal(tr.time(),1)
 tr.pause()
 audio.currentTime=12
 assert.equal(tr.time(),1)
 assert.ok(await tr.play(1))
 audio.currentTime=20
 audio.event('timeupdate')
 assert.ok(audio.paused&&tr.ended)
 assert.equal(tr.time(),10)
 const count=audio.plays
 assert.equal(await tr.play(10),false)
 assert.equal(audio.plays,count)

 tr.setSource('blob:https://example.invalid/local',4,20)
 audio.metadata(6)
 assert.equal(tr.time(),0)
 assert.ok(!tr.ended)
 assert.ok(await tr.play())
 audio.currentTime=6
 audio.ended=true
 audio.event('ended')
 assert.ok(tr.ended&&audio.paused)
 assert.equal(tr.time(),2)
 assert.equal(await tr.play(3),false)
 assert.equal(tr.time(),2)

 // Cancel pending play, replace the source, then reject the old request.
 let reject
 audio.pending=new Promise((_,no)=>{reject=no})
 const interrupted=tr.play()
 tr.pause()
 assert.equal(await interrupted,false)
 const stale=tr.play()
 tr.setSource('https://example.invalid/audio')
 assert.equal(await stale,false)
 audio.pending=null
 audio.metadata(5)
 assert.ok(await tr.play(1.5))
 reject(Error('Late error'))
 await Promise.resolve()
 audio.event('error') // no error on this source
 assert.ok(!audio.paused&&!tr.ended)
 assert.equal(tr.time(),1.5)
 assert.deepEqual(messages,[])

 audio.error={code:4}
 audio.event('error')
 assert.ok(tr.ended&&audio.paused)
 assert.match(messages.pop(),/Mix/)
 tr.setSource('/local')
 audio.pending=Promise.reject(Object.assign(Error('denied'),{name:'NotAllowedError'}))
 assert.equal(await tr.play(),false)
 assert.match(messages.pop(),/Play/)
 assert.ok(audio.paused)
 audio.pending=null
 assert.ok(await tr.play())
 audio.metadata(15)
 assert.equal(tr.time(),0)
 await tr.dispose()
 assert.equal(ctx.state,'closed')
 assert.equal(ctx.source.output,null)
 assert.equal(audio.src,undefined)
 assert.ok(audio.paused)
 audio.error={code:4}
 audio.event('error')
 assert.deepEqual(messages,[])
 assert.equal(await tr.play(),false)

 // Native playback also works on a browser without a Web Audio graph.
 delete globalThis.AudioContext
 const native=new Media(),plain=new Transport({audio:native})
 plain.setSource('clip.wav',8)
 plain.filter(.5)
 assert.ok(await plain.play())
 native.metadata(4)
 assert.ok(native.paused&&plain.ended)
 assert.equal(plain.time(),0)
 await plain.dispose()
}finally{
 await tr.dispose()
 Object.defineProperty(globalThis,'performance',perf)
 if(original===undefined)delete globalThis.AudioContext
 else globalThis.AudioContext=original
}
console.log('Monitor transport OK · media and silent clocks, selection, filter, cancellation and cleanup')
