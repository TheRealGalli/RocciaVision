// No audio device or media needed. The fake decoder uses one byte as an ID.
import assert from 'node:assert/strict'
import {Sampler} from '../../live/sampler.js'

let context
const sources=[]
const file=id=>new File([Uint8Array.of(id)],'sample.wav')
const sample=id=>({id,duration:1,length:48000,numberOfChannels:2})
const pending=[]
class Node {
  connect(output){this.output=output}
  disconnect(){this.disconnected=true}
}
class Source extends Node {
  start(t){this.startTime=t}
  stop(){this.stopped=true}
}
class Audio {
  constructor({latencyHint}){
    assert.equal(latencyHint,'interactive')
    context=this
    this.state='suspended'
    this.destination={}
    this.currentTime=3.5
  }
  async resume(){this.state='running'}
  async close(){this.state='closed'}
  async decodeAudioData(data){
    const id=new Uint8Array(data)[0]
    if(id===0)throw new Error('Unsupported file')
    if(id===1)return new Promise((resolve,reject)=>pending.push({resolve,reject}))
    if(id===2)return {...sample(id),duration:31}
    if(id===3)return {...sample(id),length:8388608}
    return sample(id)
  }
  createBufferSource(){const node=new Source();sources.push(node);return node}
  createGain(){const node=new Node();node.gain={};return node}
}
globalThis.AudioContext=Audio
const hit={type:'hit',zone:'a',point:'p',t:3000,speed:2,strength:.6}
assert.throws(()=>new Sampler({maxVoices:0}),RangeError)
const s=new Sampler({maxVoices:2})
assert.equal(s.trigger(hit),false)
assert.equal(await s.load('a',file(5)),true)
assert.equal(s.trigger(hit),false)
await s.open()
assert.equal(context.state,'running')
for(const data of [{type:'exit'},{zone:'b'},{strength:0},{strength:Infinity},{strength:-1},{strength:1.1}]){
  assert.equal(s.trigger({...hit,...data}),false)
}
assert.equal(sources.length,0)
assert.equal(s.trigger(hit),true)
const first=sources[0]
assert.equal(first.startTime,3.5)
assert.equal(first.output.gain.value,.3)
assert.equal(first.output.output,context.destination)
assert.equal(first.buffer.id,5)
for(const [zone,f,err] of [
  [' ',file(5),/zone ID/],['a','remote',/8 MiB/],['a',new File([],'empty'),/8 MiB/],
  ['a',file(0),/Unsupported/],['a',file(2),/30 seconds/],['b',file(3),/64 MiB/]
])await assert.rejects(s.load(zone,f),err)
assert.ok(s.trigger(hit))
assert.equal(sources[1].buffer.id,5)
assert.ok(!first.stopped)
assert.ok(s.trigger(hit))
assert.ok(first.stopped&&first.disconnected&&first.output.disconnected)
sources[2].onended()
assert.ok(sources[2].disconnected&&sources[2].output.disconnected)
s.stop()
assert.ok(sources[1].stopped&&!sources[2].stopped)
assert.ok(s.trigger(hit))
s.stop()

// Extract the deferred callback after the File's asynchronous read.
const deferred=async()=>{
  const result=s.load('a',file(1))
  await new Promise(resolve=>setImmediate(resolve))
  return {result,...pending.shift()}
}
const old=await deferred()
assert.ok(await s.load('a',file(6)))
old.resolve(sample(1))
assert.equal(await old.result,false)
assert.ok(s.trigger(hit))
assert.equal(sources.at(-1).buffer.id,6)
const stale=await deferred()
s.reset()
stale.resolve(sample(1))
assert.equal(await stale.result,false)
assert.ok(sources.at(-1).stopped)
assert.equal(s.trigger(hit),false)
assert.ok(await s.load('b',file(3)))
assert.ok(s.trigger({...hit,zone:'b'}))
s.unload('b')
assert.equal(s.trigger({...hit,zone:'b'}),false)
const removed=await deferred()
s.unload('a')
removed.resolve(sample(1))
assert.equal(await removed.result,false)
assert.ok(await s.load('b',file(3)))
const late=await deferred()
await s.dispose()
late.reject(new Error('Discarded'))
assert.equal(await late.result,false)
assert.ok(sources.at(-1).stopped)
assert.equal(context.state,'closed')
assert.equal(s.trigger(hit),false)
await s.dispose()
await assert.rejects(s.open(),/closed/)
await assert.rejects(s.load('a',file(5)),/closed/)
console.log('Realtime sampler OK · local files, hit levels, voice limit, replacement, reset and disposal')
