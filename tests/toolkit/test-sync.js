import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {info,run} from '../../engine/toolkit/sync.js'
import {applyTiming} from '../../engine/solids/timing.js'
import {sceneAt} from '../../engine/solids/motion.js'

const hash = x => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex')
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-10, a+' vs '+b)
const target = 'light.0.power'
function fixture({hits=[],values=[0,1,0],fps=2,start=0,duration=3,video=24,offset=0}={}) {
  const x = structuredClone(info.example)
  x.timing = {schema:'roccia.timing/1',source:{version:'v1',by:'synthetic'},bpm:120,
    seconds:start+duration,offset,hits:{tap:hits},signals:{travel:{fps,values}}}
  x.score.clock = {...x.score.clock,start,duration,offset,fps:video,
    frames:Math.round(video*duration),samples:Math.round(duration*48000)}
  x.score.timingSha256 = hash(x.timing)
  x.verification.sha256 = hash(x.score)
  x.bindings = [{target,hit:'tap'}]
  return x
}
const sample = x => run(x).samples.map(s => s.values[target])
function inspect(x,times,expected) {
  const got = sample({...x,times})
  assert.equal(got.length,expected.length)
  got.forEach((v,i)=>near(v,expected[i]))
}

test('info is executable, deterministic, JSON-only and does not mutate or share the clock',()=>{
  const x = structuredClone(info.example)
  const out = run(x)
  assert.deepEqual(out,JSON.parse(JSON.stringify(run(x))))
  assert.deepEqual(x,info.example)
  assert.equal(out.synthetic,true)
  assert.deepEqual(out.samples[1].values,{[target]:5,'object.pin.center.y':0.0125,'reaction.ring':1})
  out.clock.start = 7
  assert.equal(x.score.clock.start,0)
})

test('AV snapshot: original UTF-8 bytes, read response and independent digest checks',()=>{
  const x = fixture()
  x.timing = JSON.stringify(x.timing,null,2)+'\n'
  x.score.timingSha256 = hash(x.timing)
  x.verification.sha256 = hash(x.score)
  const read = {...x.score,sha256:x.verification.sha256,file:'av/synthetic/00000001.json'}
  const result = run({...x,score:read})
  assert.deepEqual(result,run({...x,score:JSON.stringify(x.score)}))
  assert.throws(()=>run({...x,timing:x.timing+' '}),/timing SHA/)
  assert.throws(()=>run({...x,score:{...read,revision:2}}),/mismatch/)
  assert.throws(()=>run({...x,score:{...read,clock:{...read.clock,start:0.1}}}),/score SHA/)
  for (const bad of [{ok:false},{issues:[{}]},{version:'v2'},{revision:2},{name:'other'},
    {sha256:x.score.timingSha256}]) {
    assert.throws(()=>run({...x,verification:{...x.verification,...bad}}))
  }
  assert.throws(()=>run({...x,version:'v2'}))
  assert.throws(()=>run({...x,timing:'assets/timing.json'}),/inline/)
})

test('timing aliases only replace missing or null fields',()=>{
  for(const override of [{schema:''},{seconds:0},{beatsPerBar:0},{offset:false}]){
    const x=fixture()
    Object.assign(x.timing,{format:x.timing.schema,duration:x.timing.seconds},override)
    x.score.timingSha256=hash(x.timing)
    x.verification.sha256=hash(x.score)
    assert.throws(()=>run(x))
  }
})

test('guide: scene projection, equivalent clocks and two contiguous pages',()=>{
  const input = structuredClone(info.example)
  input.objects = [{id:'pin',shape:'cylinder',material:'steel',
    center:[0,0,0],rotation:[0,0,0],size:[0.02,0.04,0.02]}]
  input.lights = [{position:[0,1,1],color:'#fff3c4',power:1,radius:0.1}]
  const mid = run(input).samples[1]
  assert.equal(mid.time,0.3125)
  assert.equal(mid.lights[0].power,5)
  assert.equal(mid.objects[0].center[1],0.0125)
  assert.equal(mid.values['reaction.ring'],1)
  input.times = [0.3125,{sample:15000},{songTime:0.3125}]
  assert.deepEqual(run(input).samples,[mid,mid,mid])
  delete input.times
  input.grid = {fromFrame:0,frames:12,subframes:4}
  const first = run(input)
  input.grid.fromFrame = 12
  const second = run(input)
  assert.equal(first.samples.length,48)
  assert.equal(second.samples.length,48)
  assert.deepEqual(first.samples.concat(second.samples),run({...input,grid:{subframes:4}}).samples)
})

test('AV read and verify envelopes: revision and arrangement are separate identifiers',()=>{
  const x = fixture({start:0.25,duration:1,hits:[0.5],offset:0.1})
  const version = 'v7', revision = 3
  const {schema,seconds,...rest} = x.timing
  const timing = JSON.stringify({...rest,format:schema,duration:seconds,
    source:{by:'synthetic',version},sections:[{name:'prova',from:0,to:1.25}],moments:[{second:0.5}]})
  const timingSha256 = hash(timing)
  const score = {...x.score,version,revision,timingSha256,
    music:{start:0.25,timing:'av/synthetic/timing-'+timingSha256+'.json'}}
  const sha256 = hash(score)
  const verification = {...x.verification,version,revision,sha256}
  const input = {...x,version,verification,timing,score:{...score,sha256,file:'av/synthetic/00000003.json'}}
  const out = run(input)
  assert.equal(out.schema,'roccia.sync/1')
  assert.equal(out.revision,3)
  assert.equal(out.version,'v7')
  assert.equal(out.timingSha256,timingSha256)
  assert.equal(out.sha256,sha256)
  assert.equal(out.samples[0].values[target],1)
  assert.deepEqual(run({...input,score:JSON.stringify(score)}),out)
  assert.throws(()=>run({...input,version:'v3'}),/mismatch/)
  for (const file of ['av/synthetic/00000002.json','av/other/00000003.json',null])
    assert.throws(()=>run({...input,score:{...input.score,file}}),/revision file mismatch/)
  for (const change of [{start:0},{timing:'av/other/timing-'+timingSha256+'.json'}]) {
    const altered = {...score,music:{...score.music,...change}}
    assert.throws(()=>run({...input,score:altered,verification:{...verification,sha256:hash(altered)}}),
      /AV (start|timing reference) mismatch/)
  }
})

test('fractional cuts assign a hit to exactly one clip before delay or nanosecond rounding',()=>{
  for (const rate of [24000,30000,60000]) {
    const video = rate/1001, d = 1001/rate
    const left = fixture({video,duration:d,hits:[d]})
    left.bindings = [{target,hit:'tap',delay:-0.001}]
    assert.ok(cues(left,{subframes:8}).samples.every(row=>row.values[target] === 0))
    assert.throws(()=>run({...left,times:[{songTime:d}]}),/outside/)
    const right = fixture({video,start:d,duration:d,hits:[d-1e-9,d]})
    right.bindings = [{target,hit:'tap',combine:'sum'}]
    inspect(right,[0,{songTime:d},{frame:0}],[1,1,1])
    const before = fixture({video,duration:d,hits:[d-1e-9]})
    inspect(before,[{songTime:d-1e-9}],[1])
  }
})

test('timeline uses one start, ignores grid offset on hits, excludes end and keeps subframes',()=>{
  const x = fixture({start:0.25,duration:0.5,hits:[0.24,0.25,0.265625,0.75],fps:4,
    values:[0,1,0,1],offset:0.1})
  x.bindings = [{target,signal:'travel'},{target:'reaction.pin',hit:'tap',decay:1/64}]
  x.times = [{frame:0},{sample:750},{frame:0.375},{songTime:0.265625},0.125]
  const out = run(x)
  assert.deepEqual(sample(x),[1,0.9375,0.9375,0.9375,0.5])
  assert.deepEqual(out.samples.map(s=>s.values['reaction.pin']),[1,1,1,1,0])
  assert.throws(()=>run({...x,times:[0.5]}),/outside/)
  x.bindings = [{target,hit:'tap',delay:-0.125}]
  inspect(x,[0.375],[0])
})

test('linear hit attack, hold, decay and decimal delay',()=>{
  const x = fixture({hits:[[0.1,0.8]]})
  Object.assign(x.bindings[0],{delay:0.2,attack:0.2,hold:0.1,decay:0.4})
  inspect(x,[0.1,0.29,0.3,0.35,0.4,0.5,0.55,0.6,0.7,0.8,0.9,1,1.01],
    [0,0,0,0.2,0.4,0.8,0.8,0.8,0.6,0.4,0.2,0,0])
})

test('smoothstep and negative delay preserve elapsed decay',()=>{
  const x = fixture({hits:[1]})
  Object.assign(x.bindings[0],{attack:0.4,decay:0.8,shape:'smoothstep'})
  inspect(x,[1,1.1,1.2,1.3,1.4,1.6,1.8,2,2.2],[0,0.15625,0.5,0.84375,1,0.84375,0.5,0.15625,0])
  const early = fixture({hits:[0.25],duration:1,video:4})
  Object.assign(early.bindings[0],{delay:-0.5,decay:1})
  delete early.times
  assert.deepEqual(sample(early),[0.75,0.5,0.25,0])
})

test('random access with duplicates, max and additive overlaps',()=>{
  const x = fixture({hits:[0,0.25]})
  Object.assign(x.bindings[0],{attack:0.25,decay:0.25})
  x.times = [0.4375,0.125,0.375,0.125,0.3125,0.75,0.4375]
  const expected = [0.75,0.5,0.5,0.5,0.75,0,0.75]
  assert.deepEqual(sample(x),expected)
  assert.deepEqual(sample({...x,times:x.times.toReversed()}),expected.toReversed())
  const y = fixture({hits:[0,[0,0.5],[1,0.75]]})
  y.bindings[0].decay = 2
  inspect(y,[0,0.5,1,1.5,2],[1,0.75,0.75,0.5625,0.375])
  y.bindings[0].combine = 'sum'
  inspect(y,[0,0.5,1,1.5,2],[1.5,1.125,1.5,0.9375,0.375])
})

test('delayed sampled envelope, held tail, mixed base and final clamp',()=>{
  const x = fixture({values:[0.6,1],fps:1})
  x.bindings = [{target,signal:'travel',delay:0.25}]
  inspect(x,[0.249999,0.25,0.375,2],[0,0.6,0.65,1])
  x.bindings = [{target,signal:'travel',base:0.1,amp:2,range:[0,0.7]},
    {target,signal:'travel',amp:-1.25,base:0.1}]
  inspect(x,[0,1],[0.55,0.7])
  x.bindings.reverse()
  inspect(x,[0,1],[0.55,0.7])
  x.bindings[0].base = 2
  assert.throws(()=>run(x),/conflicting/)
})

test('fractional video fps and paginated subframe grid',()=>{
  const values = Array(130).fill(0)
  values[126] = 0.2
  values[127] = 0.6
  const x = fixture({start:2,video:24000/1001,values,fps:60})
  x.bindings = [{target,signal:'travel'}]
  inspect(x,[{frame:2.5}],[0.3025])
  delete x.times
  const out = run({...x,grid:{fromFrame:2,frames:2,subframes:4}})
  assert.equal(out.samples.length,8)
  near(out.samples[2].values[target],0.3025)
  near(out.samples[2].frame,2.5)
})

test('scene values use original bases, explicit overrides and independent snapshots',()=>{
  const x = fixture({hits:[0]})
  x.times = [0,0.25,0]
  const origin = [1,2,3]
  x.objects = [{id:'pin',shape:'cylinder',center:origin,rotation:origin,size:[1,2,1],material:'steel'}]
  x.lights = [{position:origin,color:'#ff66aa',power:5,radius:1}]
  x.bindings = [
    {target:'object.pin.center.y',signal:'travel',amp:2},
    {target:'object.pin.rotation.x',signal:'travel',base:0,amp:-90},
    {target:'light.0.position.z',hit:'tap',amp:0.5},
    {target:'light.0.power',hit:'tap',amp:-10,range:[0,20]},
    {target:'reaction.pin',hit:'tap'}
  ]
  const copy = structuredClone(x)
  const {samples:[a,b,c]} = run(x)
  assert.deepEqual(a,c)
  assert.equal(a.lights[0].power,0)
  assert.equal(b.lights[0].power,5)
  assert.deepEqual(a.lights[0].position,[1,2,3.5])
  assert.deepEqual(b.objects[0].center,[1,3,3])
  assert.deepEqual(b.objects[0].rotation,[-45,2,3])
  assert.deepEqual(b.lights[0].position,[1,2,3])
  assert.equal(b.values['reaction.pin'],0)
  a.objects[0].center[0] = 123
  assert.equal(c.objects[0].center[0],1)
  assert.deepEqual(x,copy)
  assert.throws(()=>run({...x,lights:[]}),/missing scene/)
  assert.throws(()=>run({...x,objects:x.objects.concat(x.objects)}),/duplicate/)
  assert.throws(()=>run({...x,bindings:[{target,hit:'tap',amp:-11}]}),/power/)
  assert.throws(()=>run({...x,bindings:[{target:'object.pin.material.x',hit:'tap'}]}),/invalid scene/)
})

test('strict JSON: no getter evaluation, prototype keys, non-finite or coerced times',()=>{
  const x = fixture()
  let reads = 0
  assert.throws(()=>run({...x,get version(){ reads++; return 'v1' }}),/plain JSON/)
  assert.equal(reads,0)
  assert.throws(()=>run({...x,...JSON.parse('{"__proto__":{"unsafe":1}}')}),/JSON key/)
  assert.equal(Object.prototype.unsafe,undefined)
  for(const times of [['0.25'],[null],[NaN],[Infinity],Array(2),[{}],[{frame:1,sample:2}],
    [{sample:1.5}],[-1],[3],[],Array(4097).fill(0)]) assert.throws(()=>run({...x,times}))
  for(const bad of [{hit:'absent'},{signal:'travel'},{target:'light.__proto__.x'},
    {target:'object.pin.constructor'},{mode:'speed'},{delay:3601},{combine:'bad'},
    {range:[2,1]},{attack:-1},{decay:0},{amp:null},{typo:1}]) {
    assert.throws(()=>run({...x,bindings:[{...x.bindings[0],...bad}]}))
  }
})

test('matching digests do not excuse invalid map contents or clock',()=>{
  for (const change of [
    x=>delete x.timing.source.version,
    x=>x.timing.source.version='v2',
    x=>x.timing.hits.tap=[1,0],
    x=>x.timing.hits.tap=[[0,-1]],
    x=>x.timing.hits.tap=[[0,1,2]],
    x=>x.timing.signals.travel.values=[],
    x=>x.timing.signals.travel.fps=0,
    x=>x.timing.signals.travel.values=[null],
    x=>x.score.clock.frames++,
    x=>x.score.clock.samples--,
    x=>x.score.clock.bpm++
  ]) {
    const x = fixture()
    change(x)
    x.score.timingSha256 = hash(x.timing)
    x.verification.sha256 = hash(x.score)
    assert.throws(()=>run(x))
  }
})

test('stress: 50000 ordered events, random seeks, narrow active window',()=>{
  const hits = Array.from({length:50000},(_,i)=>i/1000)
  const x = fixture({hits,duration:50})
  x.bindings[0].decay = 0.001
  x.times = Array.from({length:4096},(_,i)=>((i*7919)%50000 + 0.75)/1000)
  for (const value of sample(x)) near(value,0.25)
  assert.throws(()=>run(fixture({hits:[...hits,51],duration:52})),/50000/)
})

test('bounded overlap cost is inclusive and oversized result pages fail',()=>{
  const x = fixture({hits:Array(256).fill(0)})
  x.bindings = Array(16).fill({target,hit:'tap',combine:'sum'})
  x.times = Array(256).fill(0)
  assert.equal(sample(x).at(-1),4096)
  x.times.push(0)
  assert.throws(()=>run(x),/overlapping/)
  x.times = Array(4096).fill(1)
  x.bindings.push(x.bindings[0])
  assert.throws(()=>run(x),/controls per page/)
})

test('decimal cut boundaries, partial frame and delayed origin',()=>{
  const x = fixture({start:0.1,duration:0.2,video:21})
  assert.throws(()=>run({...x,times:[{songTime:0.3}]}),/outside/)
  assert.throws(()=>run({...x,times:[{frame:4}]}),/excluded/)
  const y = fixture({start:0.7,duration:0.6,values:[0.6,1],fps:1})
  y.bindings = [{target,signal:'travel',delay:0.8}]
  inspect(y,[0.09999999,0.1,0.35],[0,0.6,0.7])
  const z = fixture({start:0.25,duration:0.4,video:4})
  delete z.times
  z.grid = {subframes:8}
  const out = run(z)
  assert.equal(out.samples.length,13)
  assert.ok(out.samples.every(s=>s.time < 0.4))
})

test('independent discrete oracle: duplicate hits, both delays and envelope laws',()=>{
  const hits = Array.from({length:91},(_,i)=>[Math.floor(i/3)*0.0625,(i%7)/8])
  const x = fixture({hits,start:0.25,duration:1.5})
  const times = Array.from({length:180},(_,i)=>((i*71)%192)/128)
  for(const combine of ['max','sum']) for(const shape of ['linear','smoothstep'])
    for(const delay of [-0.125,0.0625]) {
      Object.assign(x.bindings[0],{attack:0.0625,hold:0.125,decay:0.25,delay,combine,shape})
      const expected = times.map(t=>{
        const active = hits.filter(([s])=>s>=0.25 && s<1.75).map(([s,level])=>{
          const age = t+0.25-s-delay
          const u = Math.max(0,Math.min(1,16*age,4*(0.4375-age)))
          return level * (shape === 'linear' ? u : 3*u**2-2*u**3)
        })
        return combine === 'max' ? Math.max(...active) : active.reduce((a,b)=>a+b,0)
      })
      inspect(x,times,expected)
    }
})

// Sync integration in memory only. Use the existing Solids adapter unchanged.
function cues(x,grid={}) {
  const {times,...rest} = x
  return run({...rest,grid:{cues:true,...grid}})
}
function stage(duration) {
  return {duration,fps:30,objects:[{id:'pin',shape:'box',size:[0.02,0.12,0.03],center:[1,2,-3]}],
    lights:[{position:[3,4,2],power:20}]}
}

test('Solids: a 30 ms flash between AV frames survives with the moving pin',()=>{
  const x = structuredClone(info.example)
  x.bindings = [
    {target:'object.pin.center.x',signal:'travel',base:1,amp:2},
    {target:'object.pin.center.y',signal:'travel',base:2,amp:-1},
    {target:'object.pin.rotation.y',signal:'travel',amp:30},
    {target,hit:'tap',base:20,amp:60,delay:0.005,attack:0.01,decay:0.02},
    {target:'reaction.pin',hit:'tap',decay:0.025}
  ]
  const base = stage(1)
  const plain = cues(x,{cues:false})
  assert.equal(plain.samples.length,24)
  assert.ok(plain.samples.every(s=>s.values[target] === 20))
  const sync = cues(x)
  const scene = applyTiming(base,{sync})
  assert.equal(scene.tracks.length,3)
  for(const [t,power] of [[0.255,20],[0.26,50],[0.265,80],[0.275,50],[0.285,20]]) {
    const pose = sceneAt(scene,t)
    near(pose.lights[0].power,power)
    near(pose.objects[0].center[0],1+4*t)
    near(pose.objects[0].center[1],2-2*t)
    near(pose.objects[0].center[2],-3)
    near(pose.objects[0].rotation[1],60*t)
  }
  assert.equal(sceneAt(scene,0.5).objects[0].rotation[1],30)
  assert.deepEqual(sceneAt(scene,0.25).objects[0].center,[2,1.5,-3])
  assert.deepEqual(base,stage(1))
  assert.throws(()=>applyTiming(scene,{sync}),/conflict/)
})

test('Solids: duplicate attacks at start sum once each, end is excluded and time stays ordered',()=>{
  const x = fixture({start:1,duration:0.2,video:25,hits:[[1,0.3],[1,0.5],[1.2,0.9],[1.2,0.7]]})
  Object.assign(x.bindings[0],{combine:'sum',delay:0.005,attack:0.012,decay:0.05})
  const sync = cues(x)
  const scene = applyTiming(stage(0.2),{sync})
  for (const [t,p] of [[0,0],[0.017,0.8],[0.04,0.432],[0.067,0],[0.08,0]]) {
    near(sceneAt(scene,t).lights[0].power,p)
  }
  assert.equal(sync.samples.filter(s=>s.time === 0.017).length,1)
  assert.ok(sync.samples.every((s,i,a)=>s.time < 0.2 && (!i || s.time > a[i-1].time)))
  Object.assign(x.bindings[0],{attack:0,delay:-0.02,hold:0.05})
  const early = applyTiming(stage(0.2),{sync:cues(x)})
  near(sceneAt(early,0).lights[0].power,0.8)
  near(sceneAt(early,0.055).lights[0].power,0.4)
  near(sceneAt(early,0.18).lights[0].power,0)
})

test('30000/1001 fps: pages merge exactly around single-sample cuts and an instantaneous onset',()=>{
  const video = 30000/1001, duration = 1.001
  const hits = [24023,24024,24025,48048].map(n=>n/48000)
  const x = fixture({video,duration,hits})
  x.bindings[0].decay = 0.001
  const whole = cues(x,{subframes:3})
  const pages = [0,15].flatMap(fromFrame=>cues(x,{fromFrame,frames:15,subframes:3}).samples)
  assert.deepEqual(pages,whole.samples)
  assert.equal(pages.filter(s=>Math.round(s.time*1e9)===500500000).length,1)
  assert.equal(pages.filter(s=>s.values[target]===1).length,3)
  const scene = applyTiming(stage(duration),{sync:whole})
  near(sceneAt(scene,0.5005).lights[0].power,1)
  near(sceneAt(scene,0.50047).lights[0].power,0)
  for (const start of [0,0.5005]) {
    const clip = fixture({duration:0.5005,start,video,hits})
    const samples = cues(clip).samples
    assert.equal(samples.filter(s=>s.values[target]===1).length,start===0 ? 1 : 2)
    assert.equal(samples[0].values[target],start===0 ? 0 : 1)
  }
})

test('60000/1001 fps: a 0.5 Hz signal preserves its kink, tail and fractional displacement',()=>{
  const x = fixture({video:60000/1001,start:1.5,duration:3,values:[0,4,8],fps:0.5})
  x.bindings = [{target:'object.pin.center.x',signal:'travel'}]
  const sync = cues(x)
  const scene = applyTiming(stage(3),{sync})
  const position = t=>sceneAt(scene,t).objects[0].center[0]
  near(position(0),3)
  near(position(59.5*1001/60000),4.985316666666667)
  near(position(2.5),8)
  near(position(2.999),8)
  assert.ok(sync.samples.some(s=>s.time===0.5))
  assert.ok(sync.samples.some(s=>s.time===2.5))
})

test('Solids: sparse delayed knots, one sample, finite jump guard and last pre-cut value',()=>{
  const x = fixture({video:4,duration:1,values:[0.2,1,0.5],fps:5})
  x.bindings = [{target,signal:'travel',delay:0.15}]
  const scene = applyTiming(stage(1),{sync:cues(x)})
  for (const [t,p] of [[0,0],[0.149999,0],[0.15,0.2],[0.25,0.6],[0.35,1],[0.45,0.75],[0.55,0.5],[0.99,0.5]]) {
    near(sceneAt(scene,t).lights[0].power,p)
  }
  const single = fixture({video:3,duration:1,values:[0.6],fps:0.01})
  single.bindings = [{target,signal:'travel',delay:0.375}]
  const held = applyTiming(stage(1),{sync:cues(single)})
  near(sceneAt(held,0.374).lights[0].power,0)
  near(sceneAt(held,0.375).lights[0].power,0.6)
  near(sceneAt(held,0.99).lights[0].power,0.6)
  const closing = fixture({video:3,duration:1,values:[0,1],fps:1})
  closing.bindings = [{target,signal:'travel'}]
  const last = applyTiming(stage(1),{sync:cues(closing)})
  near(sceneAt(last,0.99999).lights[0].power,0.99999)
})

test('Solids: smoothstep approximation is bounded even when the flash fits in one frame',()=>{
  const x = fixture({duration:1,hits:[0.1],video:4})
  Object.assign(x.bindings[0],{attack:0.032,decay:0.064,shape:'smoothstep'})
  const scene = applyTiming(stage(1),{sync:cues(x)})
  let max = 0
  for(let i=0;i<512;i++) {
    const t = 0.1 + i*0.096/512
    const u = Math.min((t-0.1)/0.032,(0.196-t)/0.064)
    max = Math.max(max,Math.abs(sceneAt(scene,t).lights[0].power - u*u*(3-2*u)))
  }
  assert.ok(max <= 6/(8*32**2))
})

test('cue verification remains mandatory and bridge tracks contain no source metadata',()=>{
  const x = fixture({hits:[0.125]})
  const baseline = applyTiming(stage(3),{sync:cues(x)})
  x.timing.source.note = 'synthetic-only-marker'
  x.score.timingSha256 = hash(x.timing)
  assert.throws(()=>cues(x),/score SHA/)
  x.verification.sha256 = hash(x.score)
  const changed = applyTiming(stage(3),{sync:cues(x)})
  assert.deepEqual(changed.tracks,baseline.tracks)
  const encoded = JSON.stringify(changed)
  for(const key of [x.timing.source.note,x.verification.sha256,x.score.timingSha256]) assert.ok(!encoded.includes(key))
})

test('cue pages count inserted keys against all limits and reject ambiguous switches',()=>{
  const x = fixture({video:25,duration:170,hits:[0.02]})
  Object.assign(x.bindings[0],{attack:0.02,decay:0.04})
  assert.equal(cues(x,{frames:4095}).samples.length,4096)
  assert.throws(()=>cues(x,{frames:4096}),/cue samples/)
  const bad = {frames:5,cues:'false'}
  const before = structuredClone(x)
  assert.throws(()=>cues(x,bad),/grid.cues/)
  assert.deepEqual(x,before)
  x.bindings = Array(17).fill(x.bindings[0])
  assert.throws(()=>cues(x,{frames:3855}),/controls per page/)
})

test('instant attacks keep full level at both rounded cue and coincident fractional frame',()=>{
  const x = fixture({video:30,duration:1,hits:[0.033333333]})
  x.bindings[0].decay = 0.1
  const scene = applyTiming(stage(1),{sync:cues(x)})
  near(sceneAt(scene,0.033333333).lights[0].power,1)
  near(sceneAt(scene,0.033333332).lights[0].power,0)
  assert.ok(sceneAt(scene,1/30).lights[0].power > 0.99999999)
})

test('applied Solids size track and lamp radius use flat absolute controls',()=>{
  const x = structuredClone(info.example)
  x.bindings = [{target:'object.pin.size.y',signal:'travel',base:0.12,amp:0.08},
    {target:'light.0.radius',signal:'travel',base:0.3,amp:-0.2}]
  const scene = applyTiming(stage(1),{sync:cues(x,{subframes:2})})
  const pose = sceneAt(scene,0.375)
  near(pose.objects[0].size[1],0.18)
  near(pose.lights[0].radius,0.15)
})

test('cut edges: shifted hits at 30000/1001 fps agree with integer subframe arithmetic',()=>{
  const offsets = [-1,0,3200000,500500000,1000999999,1001000000]
  const x = fixture({start:1,duration:1.001,video:30000/1001,hits:offsets.map(n=>1+n/1e9)})
  const {times,...input} = x
  for (const delay of [-3100000,0,4700000]) {
    input.bindings = [{target,hit:'tap',delay:delay/1e9,attack:0.002,hold:0.001,decay:0.009,combine:'sum'}]
    const rows = run({...input,grid:{subframes:5}}).samples
    assert.equal(rows.length,150)
    rows.forEach((s,i)=>{
      // 1001/150000 seconds per subframe. Round the exact rational to nanoseconds.
      const tick = Math.floor((i*1001000000+75)/150)
      const ref = offsets.slice(1,-1).reduce((sum,event)=>{
        const age = tick-event-delay
        return sum + Math.max(0,Math.min(1,age/2000000,(12000000-age)/9000000))
      },0)
      near(s.values[target],ref)
    })
  }
})

test('delayed step stays sharp on either side of a fractional-frame page edge',()=>{
  const x = fixture({duration:0.2,video:30,values:[0.75]})
  for (const delay of [0.033333333,0.0333333334]) {
    x.bindings = [{target,signal:'travel',delay}]
    const sync = cues(x)
    const parts = [cues(x,{frames:1}),cues(x,{fromFrame:1})]
    assert.deepEqual(parts.flatMap(p=>p.samples),sync.samples)
    const scene = applyTiming(stage(0.2),{sync})
    near(sceneAt(scene,delay-2e-9).lights[0].power,0)
    near(sceneAt(scene,delay).lights[0].power,0.75)
    near(sceneAt(scene,delay+2e-9).lights[0].power,0.75)
  }
  x.bindings.push({target:'reaction.other',signal:'travel',delay:0.033333333},
    {target:'reaction.peak',hit:'tap'})
  const forward = cues(x)
  x.bindings.reverse()
  assert.deepEqual(cues(x),forward)
  const edge = forward.samples.find(s=>s.time === 0.0333333334)
  assert.equal(edge.values[target],0.75)
  assert.equal(edge.values['reaction.other'],0.75)
})
