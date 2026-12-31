import test from 'node:test'
import assert from 'node:assert/strict'
import {kickMotionAt} from '../../engine/core/stage.js'
import {createRhythm} from '../../engine/game/rhythm.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)

test('Vision offset applies to the grid only. Start offsets hits, curves and sections',()=>{
  const r=createRhythm({start:2,bpm:120,timing:{
    bpm:80,offset:1.75,beatsPerBar:3,
    hits:{low:[2.5,2,[2.25,0],[1.9,.9],[2.5,.75]],mid:[2.4],high:[2.6]},
    signals:{energy:{fps:2,values:[0,0,0,0,.2,.6,1]}},
    sections:[{name:'a',from:0,to:2.25},{name:'b',from:2.25,to:4}]
  }})
  const first=r.sample(0)
  assert.equal(first.hits.kick,1)
  assert.equal(first.hits.low,1)
  assert.equal(first.beats,0)
  assert.equal(first.beat,.5)
  assert.equal(first.bar,1/6)
  assert.equal(first.section,'a')
  const s=r.sample(.25)
  assert.equal(s.section,'b')
  assert.equal(s.beats,1)
  assert.equal(s.hits.kick,0)
  near(s.signals.energy,.4)
  near(s.signals.harmony,.4)
  near(s.signals.kick,Math.exp(-.25/.16))
  const later=r.sample(.6)
  assert.equal(later.hits.snare,1)
  assert.equal(later.hits.hat,1)
  assert.equal(later.hits.kick,2)
  assert.equal(r.sample(.6).hits.kick,0)
  assert.equal(first.hits.kick,1)
})

test('inertial response matches core/stage, including previous hits at clip start',()=>{
  const hits=[[1,.8],[1.15,.45],[1.17,.9],[1.61,1.3]]
  const r=createRhythm({start:1.1,timing:{hits:{kick:hits}}})
  for (let i=0;i<120;i++) {
    const t=i/120
    near(r.sample(t).signals.kickMotion,kickMotionAt(hits.map(([s,v])=>[s-1.1,v]),t))
  }
})

test('counts are invariant to dropped frames, duplicate samples and fixed tick rates',()=>{
  const hits=Array.from({length:4001},(_,i)=>i/400)
  const timing={hits:{snare:hits}}
  for (const hz of [1,30,60,120,240]) {
    const r=createRhythm({timing}), out={}
    let n=0, b=0
    for (let i=0;i<=hz*10;i++) {
      if (i%7===1) continue
      assert.equal(r.sample(i/hz,out),out)
      n+=out.hits.snare
      b+=out.beats
      assert.equal(r.sample(i/hz,out).hits.snare,0)
    }
    const last=r.sample(10)
    assert.equal(n+last.hits.snare,hits.length)
    assert.equal(b+last.beats,21)
  }
})

test('pause, seek, loop, clip pre-roll and audio playhead',()=>{
  const r=createRhythm({start:5,timing:{hits:{kick:[5,5.2,5.5]}}})
  assert.equal(r.follow(4).hits.kick,0)
  assert.equal(r.follow(5).hits.kick,1)
  r.pause()
  assert.equal(r.follow(5.5).hits.kick,0)
  assert.equal(r.time,0)
  r.resume()
  assert.equal(r.follow(5.2).hits.kick,1)
  assert.equal(r.sample(.1).hits.kick,0)
  r.seek(.2)
  assert.equal(r.sample(.5).hits.kick,1)
  r.seek(.2,true)
  assert.equal(r.sample(.2).hits.kick,1)
  r.seek(0,true)
  assert.equal(r.sample(0).hits.kick,1)
})

test('minimum telegraph followed by actual score attack or exact beat subdivision',()=>{
  const r=createRhythm({start:10,offset:10.1,timing:{hits:{kick:[10.01,[10.3,0],[10.49,.7]]}}})
  const plan=r.attack(0)
  near(plan.at,.49)
  near(plan.warn,.29)
  assert.equal(plan.source,'kick')
  assert.equal(plan.strength,.7)
  const fallback=r.attack(.49,{division:2})
  near(fallback.at,.85)
  near(fallback.warn,.65)
  assert.equal(fallback.source,'grid')
  const exact=r.attack(.4,{lead:.2})
  near(exact.at,.6)
  assert.ok(exact.warn>=.4)
  assert.equal(r.time,0)
  assert.equal(r.sample(.5).hits.kick,2)
  const noScore=createRhythm().sample(2)
  assert.equal(noScore.beats,5)
  assert.equal(noScore.hits.kick,0)
})

test('malformed clocks and timing fail without advancing',()=>{
  const r=createRhythm()
  for (const t of [-1,NaN,Infinity,'0']) assert.throws(()=>r.sample(t))
  assert.equal(r.time,0)
  assert.throws(()=>r.attack(0,{division:0}))
  assert.throws(()=>r.attack(0,{lead:-1}))
  for (const music of [
    {bpm:0},{timing:'assets/select.timing.json'},{start:-1},
    {timing:{hits:{kick:[NaN]}}},{timing:{hits:{constructor:[0]}}},
    {timing:{signals:{bass:{fps:0,values:[0]}}}},
    {timing:{signals:{bass:{fps:2,values:[null]}}}}
  ]) assert.throws(()=>createRhythm(music))
})

test('media jitter never retriggers an attack, audio pre-roll resets a new pass',()=>{
  const r=createRhythm({start:2,timing:{hits:{kick:[2,2.1]}}})
  assert.equal(r.follow(2.1).hits.kick,2)
  near(r.follow(2.09).t,.1)
  assert.equal(r.follow(2.1).hits.kick,0)
  assert.equal(r.follow(1.9).hits.kick,0)
  assert.equal(r.follow(2).hits.kick,1)
})
