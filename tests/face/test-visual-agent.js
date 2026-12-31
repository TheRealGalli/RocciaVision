// CPU only. Exercise the public MCP tool, project-free stage plan and both
// clocks used by live.say. No voice, web page or graphics device required.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {demo,clip} from '../../examples/visual-agent.js'
import {visualTurn,speakingMoments} from '../../engine/visual-agent.js'
import {liveGeometry,speechAct} from '../../engine/core/live-face.js'
import {compileFace,sampleFace} from '../../engine/core/face.js'
import {faceRows} from '../../engine/core/face-rig.js'
import {openStage} from '../../engine/core/stage.js'
import model from '../../engine/core/worlds/model.js'

const {words}=demo.track
const sample=(track,t)=>sampleFace(compileFace(track),t)
const poses=demo.times.map(t=>sample(demo.track,t))
assert.deepEqual(poses.map(p=>p.blink),[0,1,0])
assert.ok(poses[0].brow<-.7 && poses[2].brow===1)
assert.ok(poses[0].EI>.8 && !faceRows(poses[1])[0][0] && poses[2].A===1)
assert.deepEqual(sample(demo.track,-1),sample(demo.track,demo.duration))
assert.deepEqual(visualTurn(words.toReversed()),demo)
assert.ok(visualTurn(words,{intent:'welcome'}).track.expressions.some(k=>k.smile>.8))
assert.throws(()=>visualTurn(words,{intent:'automatic'}),/intent/)
assert.throws(()=>visualTurn([{text:'ah',from:-1,to:2}]),/short turn/)
assert.throws(()=>visualTurn([words[0],words[0]]),/overlapping/)
assert.throws(()=>visualTurn([{text:'ah'}]),/missing start/)
const single=visualTurn([{text:'Ah',from:0,to:.1}])
assert.ok(single.times[2]>.1 && single.times[2]<single.duration)
assert.equal(sample(single.track,single.times[2]).blink,1)
const plan=await openStage(clip,{},{plan:true})
assert.deepEqual(plan.acts[0].layers[0].given.face,demo.track)

const text={word:1,act:{world:'drawing',set:{text:'A'}}}
const mask={word:0,act:{world:'model',set:{scene:'maschera.json',face:{intent:'question'}}}}
const manual={word:0,act:{world:'model',set:{scene:'maschera.json',face:demo.track}}}
const voice=words.map(({from,to,text})=>({w:text,t0:from,t1:to}))
const untimed=voice.map(({w})=>({w}))
assert.deepEqual(speakingMoments([text,manual],untimed),{moments:[text,manual]})
const {moments,faceTiming}=speakingMoments([mask,text],voice)
assert.equal(faceTiming,'voice')
assert.deepEqual(moments[0].act.set.face,demo.track)
assert.equal(speechAct(moments[1],20),text.act)
assert.equal(speechAct(manual,20),manual.act)
const shifted=speechAct(moments[0],20)
assert.equal(shifted.set.face.offset,20)
assert.equal(moments[0].act.set.face.offset,undefined)
assert.equal(sample(shifted.set.face,21.25).blink,1)
assert.equal(sample(shifted.set.face,1.25).blink,0)
const layer=act=>({B:model,given:act.set})
assert.deepEqual(liveGeometry(layer(shifted)),liveGeometry(layer(manual.act)))
assert.notDeepEqual(liveGeometry(layer(shifted)),liveGeometry(layer({set:{...manual.act.set,face:{rig:{front:-50}}}})))
assert.throws(()=>liveGeometry(layer(mask.act)),/intent/)
const fallback=speakingMoments([mask],untimed)
assert.equal(fallback.faceTiming,'estimated')
assert.equal(fallback.moments[0].act.set.face.words[1].from,.4)
assert.throws(()=>speakingMoments([mask],[voice[0],untimed[1]]),/missing start/)
assert.throws(()=>speakingMoments([{act:{world:'drawing',set:mask.act.set}}],voice),/model scene/)
assert.throws(()=>speakingMoments([{act:{world:'model',set:{scene:'x',face:{intent:'welcome',poses:[]}}}}],voice),/only intent/)
const rows=Array.from({length:116},()=>[0,0,0,0])
model.sheet(rows,{},{P:34,T:21.25,given:shifted.set})
assert.equal(rows[43][1],1)
assert.equal(rows[42][0],0)

const home=mkdtempSync(join(tmpdir(),'visual-agent-'))
try {
  const calls=[
    {intent:'question',track:{words}},
    {intent:'explain',voice:{phrases:[{words}]},times:[.24,.5]},
    {intent:'question',track:{words,expressions:[{t:0,brow:.2}]}},
    {track:{words}},
    {intent:'welcome'}
  ]
  const input=calls.map((args,id)=>JSON.stringify({id,jsonrpc:'2.0',method:'tools/call',
    params:{name:'face',arguments:args}})).join('\n')+'\n'
  const r=spawnSync(process.execPath,['mcp/server.js'],{env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:'full'},
    input,encoding:'utf8',timeout:15000})
  assert.equal(r.status,0,r.stderr)
  const replies=r.stdout.trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id).map(r=>r.result)
  const data=i=>JSON.parse(replies[i].content[0].text)
  assert.deepEqual(data(0).face,demo.track)
  assert.deepEqual(data(0).turn.times,demo.times)
  assert.deepEqual(data(0).samples,poses.map((p,i)=>({t:demo.times[i],...p})))
  assert.deepEqual(data(1).samples.map(p=>p.t),[.24,.5])
  assert.ok(replies[2].isError && replies[4].isError)
  assert.deepEqual(data(3).samples,[])
  assert.deepEqual(data(3).face,{words})
} finally {rmSync(home,{recursive:true,force:true})}
console.log('Visual agent OK · timed mask, MCP, live speech clock, browser estimates and geometry cache')
