import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {example,run} from '../../engine/studio11/performance.js'
import {info,run as sync} from '../../engine/toolkit/sync.js'

const target='rotation.x'
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' vs '+y)
const request=(props={},mapping={})=>({duration:1,fps:10,cues:[0.2],mappings:[{target,...mapping}],...props})
const value=(props,mapping)=>run(request(props,mapping)).values[target]
const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex')

function fixture(events=[]) {
  const {score,verification,timing,version}=structuredClone(info.example)
  const duration=1001/60000, start=0.25
  const clock={...score.clock,start,duration,fps:60000/1001,frames:1,samples:Math.round(48000*duration)}
  timing.hits.tap=[start-1e-9,start,start+duration-1e-9,start+duration]
  score.clock=clock
  score.events=events
  score.timingSha256=digest(timing)
  verification.sha256=digest(score)
  score.sha256=verification.sha256
  score.file='av/synthetic/00000001.json'
  return {version,score,verification,timing}
}

test('example is pure, deterministic, serializable and evaluates the actual subframe',()=>{
  const saved=structuredClone(example)
  const out=run(example)
  assert.deepEqual(out,JSON.parse(JSON.stringify(run(example))))
  assert.deepEqual(example,saved)
  assert.equal(out.samples.length,48)
  assert.deepEqual(out.values,{'rotation.y':45,scale:1.15,'particles.intensity':0.8,'light.0.power':10})
  assert.deepEqual(out.units,{'rotation.y':'deg',scale:'factor','particles.intensity':'normalized','light.0.power':'scenePower'})
  assert.ok(out.samples[7].values['rotation.y']<45 && out.samples[8].values['rotation.y']<45)
  const atFrame=run({...example,time:7/24})
  assert.deepEqual(atFrame.values,atFrame.samples[7].values)
  atFrame.values.scale=123
  assert.notEqual(atFrame.samples[7].values.scale,123)
})

test('attack, hold, decay, negative delay and smoothstep use local seconds',()=>{
  const shape={delay:-.05,attack:.1,hold:.05,decay:.2}
  const out=run(request({fps:20},shape))
  assert.deepEqual(out.samples.slice(3,11).map(s=>s.values[target]),[0,.5,1,1,.75,.5,.25,0])
  near(value({time:.175},{...shape,shape:'smoothstep'}),.15625)
  near(value({time:.25},{delay:.05}),1)
  near(value({time:.25-1e-9},{delay:.05}),0)
  near(value({time:.25+1e-9},{delay:.05,decay:1e-9}),0)
  near(value({cues:[1],time:.9},{delay:-.1}),0)
})

test('named cues, duplicate events, rest values and final clamping',()=>{
  const cues={open:[[.2,.7],[.2,.6]],close:[.4],idle:[]}
  const mappings=[
    {target,hit:'open',amp:-10,base:2},
    {target:'rotation.z',hit:'open',amp:-10,base:2,combine:'sum'},
    {target:'scale',hit:'open',amp:-2},
    {target:'particles.intensity',hit:'open',combine:'sum'},
    {target:'light.31.power',hit:'close',amp:1e6,base:5},
    {target:'light.0.power',hit:'idle',base:12}
  ]
  const out=run(request({cues,mappings,time:.2}))
  near(out.values[target],-5)
  near(out.values['rotation.z'],-11)
  assert.equal(out.values.scale,.001)
  assert.equal(out.values['particles.intensity'],1)
  assert.equal(out.samples[4].values['light.31.power'],1e6)
  assert.equal(out.samples[0].values.scale,1)
  assert.equal(out.values['light.0.power'],12)
})

test('fractional fps pages agree exactly and time remains independent of page',()=>{
  const input=request({fps:30000/1001,duration:1.001,time:.22})
  const all=run(input), first=run({...input,frames:15}), second=run({...input,fromFrame:15})
  assert.equal(all.clock.frames,30)
  assert.deepEqual([...first.samples,...second.samples],all.samples)
  assert.deepEqual(second.values,all.values)
  near(second.samples[0].time,.5005)
  near(all.values[target],.9)
})

test('deserialized AV read + verification, cut ownership and agreement with Sync',()=>{
  const av=fixture(), end=av.score.clock.duration
  const mapping={target,hit:'tap',combine:'sum',delay:-.001,hold:.1}
  const input={av,mappings:[mapping],time:end-.0005}
  const out=run(input)
  assert.equal(out.source.kind,'av')
  assert.equal(out.source.sha256,av.verification.sha256)
  assert.equal(out.source.synthetic,true)
  assert.equal(out.clock.start,.25)
  assert.equal(out.samples[0].values[target],1)
  assert.equal(out.values[target],2)
  const original=sync({...av,bindings:[mapping],times:[0,input.time]})
  assert.deepEqual(original.samples.map(p=>p.values),[out.samples[0].values,out.values])
  for (const edit of [
    a=>a.verification.ok=false, a=>a.verification.issues.push('missing'),
    a=>a.score.revision++, a=>a.score.file='av/synthetic/00000002.json',
    a=>a.timing.hits.tap.pop(), a=>a.score.clock.start=0,
    a=>a.version='v2', a=>a.timing=JSON.stringify(a.timing)
  ]) {
    const bad=structuredClone(av)
    edit(bad)
    assert.throws(()=>run({...input,av:bad}),/performance:/)
  }
  assert.throws(()=>run({...input,cues:[]}),/exactly one/)
  assert.throws(()=>run({...input,fps:60}),/av supplies/)
})

test('score marks use local at, independent of start and a hit channel with the same name',()=>{
  const mark={id:'tap',at:.005}
  const input={av:fixture([mark]),time:.005,mappings:[
    {target,event:'tap',amp:8},{target:'scale',hit:'tap',hold:.01}
  ]}
  const out=run(input)
  assert.deepEqual(out.samples[0].values,{[target]:0,scale:2})
  assert.deepEqual(out.values,{[target]:8,scale:2})
  for (const bad of [{event:'missing'},{event:'tap',hit:'tap'},{hit:'event:tap'}])
    assert.throws(()=>run({...input,mappings:[{target,...bad}]}),/event/)
  assert.throws(()=>run({...input,av:fixture([mark,mark])}),/duplicate event/)
  assert.throws(()=>run({...input,av:fixture([{id:'tap',at:1001/60000}])}),/end of the clip/)
})

test('reject invalid JSON, units, channels, time, order and unknown fields',()=>{
  for (const props of [
    {duration:NaN},{duration:0},{fps:241},{fps:'30'},{time:-1},{time:1},{frames:1.5},{fromFrame:10},
    {cues:[.5,.4]},{cues:[[0,-1]]},{cues:[1.1]},{cues:[{}]},{cues:[,1]},{cues:null},{cues:{}},
    {mappings:[]},{mappings:[{target},{target}]},{cues:{other:[0]}},{unknown:1},
    {cues:JSON.parse('{"__proto__":[]}')}
  ]) assert.throws(()=>run(request(props)),/performance:/)
  for (const bad of [
    {target:'rotation'},{target:'light.32.power'},{target:'scale',base:0},{delay:3601},
    {attack:-1},{hold:null},{decay:0},{amp:Infinity},{combine:'avg'},{shape:'bad'},{degrees:90}
  ]) assert.throws(()=>run(request({},bad)),/performance:/)
  let accessed=false
  const getter=Object.defineProperty(request(),'time',{enumerable:true,get(){accessed=true;return 0}})
  assert.throws(()=>run(getter),/JSON/)
  assert.equal(accessed,false)
})

test('page, event and overlap budgets bound work',()=>{
  assert.throws(()=>run(request({duration:500})),/frames/)
  assert.equal(run(request({duration:500,frames:2})).samples.length,2)
  const many=Array(50000).fill(0)
  assert.throws(()=>run(request({cues:[...many,0]})),/50000/)
  assert.equal(value({cues:many},{combine:'sum'}),50000)
  assert.throws(()=>run(request({cues:many,fps:30},{hold:1})),/overlapping/)
  const mappings=Array.from({length:32},(_,i)=>({target:'light.'+i+'.power'}))
  assert.throws(()=>run(request({mappings,duration:300})),/mapped samples/)
})
