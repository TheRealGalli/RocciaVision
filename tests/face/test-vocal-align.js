// Synthetic level curves only: no audio, external models, GPU or project data.
import assert from 'node:assert/strict'
import {alignVoice} from '../../engine/core/vocal-align.js'
import {compileFace,sampleFace} from '../../engine/core/face.js'

const level=(n,f)=>({fps:100,values:Array.from({length:n},(_,i)=>f(i))})
const word=(text,from,to,probability)=>({text,from,to,probability})
function check(words,signal){
  const before=structuredClone({words,signal})
  const result=alignVoice(words,signal)
  const {poses,expressions,report}=result
  const track=compileFace({poses,expressions})
  assert.deepEqual({words,signal},before)
  assert.deepEqual(result,alignVoice(words,signal))
  let end=0
  for(const p of poses){
    assert.ok(p.from>=end&&p.to>p.from&&p.to<=signal.values.length/signal.fps+.005)
    end=p.to
  }
  assert.ok(report.coverage>=0&&report.coverage<=1)
  assert.equal(expressions[0].blink,0)
  assert.equal(expressions.at(-1).blink,0)
  return {...result,at:t=>sampleFace(track,t)}
}

// The oral stop is later than the spelling estimate. It should seek the trough
// before the second attack without changing the order of the adjacent vowels.
const seal=check([word('aba',0,1.1)],level(120,i=>i<99&&(i<55||i>=64) ? .95 : .01))
assert.deepEqual(seal.poses.map(p=>p.shape),['A','MBP','A'])
assert.equal(seal.at(.58).MBP,1)
assert.equal(seal.at(.36).A,1)
assert.equal(seal.at(.81).A,1)
assert.ok(seal.poses[1].to>=.6&&seal.poses[1].to<=.66)
assert.equal(seal.report.coverage,1)

// Do not sustain a vowel across the intro, a long unmarked pause or the outro.
const held=check([word('à',0,2.4,.18)],level(260,i=>(i>20&&i<70)||(i>140&&i<210) ? .8 : 0))
assert.equal(held.poses.length,2)
assert.equal(held.at(.41).A,1)
assert.equal(held.at(1.7).A,1)
for(const t of [.1,.91,1.13,2.33]) assert.equal(held.at(t).A,0)
assert.deepEqual(held.report.lowConfidence,[0])
assert.deepEqual(held.report.shifted,[0])
assert.ok(held.report.warnings.length)

// Re-order, preserve a zero-length token and repair conflicting timestamps.
const fast=check([word('amo',.05,.8),word('a',.02,.08),word('mi',.05,.05),word('mamma',0,.02)],
  level(120,i=>i<80 ? .6 : .01))
assert.equal(fast.report.usedWords,4)
assert.ok(fast.report.overlaps>0)
assert.ok(fast.report.unusualDuration.length>=2)
assert.deepEqual(fast.poses.map(p=>p.shape),['MBP','A','MBP','A','A','MBP','EI','A','MBP','OU'])
const split=check([word('l',0,.16),word('’ape',.16,.52),word('24',.52,1.1)],level(120,()=>.8))
assert.deepEqual(split.report.joined,[0])
assert.deepEqual(split.report.skipped,[])
assert.deepEqual(split.poses.map(p=>p.shape),['A','MBP','EI','FV','EI','EI','OU','A','OU'])

// Keep a soft fallback local to real phrases. A distant loud patch alone
// cannot justify inventing a line of speech.
const gaps=check([word('a',0,.3),word('a',.9,1.1)],level(240,i=>i<110||i>210 ? .8 : 0))
assert.deepEqual(gaps.report.uncovered.map(g=>g.fallback),[true,false])
assert.ok(gaps.poses.some(p=>p.shape==='EI'&&p.from>=.3&&p.to<=.9))
assert.ok(gaps.poses.every(p=>p.to<2))
assert.deepEqual(check([],level(100,()=>.6)).poses,[])
const silence=check([word('ciao',1,1.5)],level(200,()=>0))
assert.deepEqual(silence.poses,[])
assert.ok(silence.report.warnings.length)

// Alternate sampling rates and deterministic, bounded blinking over a full clip.
const long=check([word('mio',1,1.6)],{fps:60,values:Float32Array.from({length:7200},(_,i)=>i>58&&i<97 ? .8 : 0)})
const blink=long.expressions.find(e=>e.blink===1)
assert.ok(blink && blink.t>2.5 && blink.t<6)
assert.equal(long.at(blink.t+.015).blink,1)
assert.equal(long.at(blink.t+.15).blink,0)
assert.ok(long.expressions.some(e=>e.brow>.1&&e.smile>.01))
assert.equal(long.at(120).smile,0)
assert.equal(long.at(120).brow,0)

for(const signal of [null,{},level(0,()=>0),level(5,()=>NaN),level(10,()=>1.1),{fps:0,values:[0]}])
  assert.throws(()=>alignVoice([],signal),/signal/)
for(const words of [null,[null],[{}],[word('a',0,NaN)],[word('a',0,1,-1)]])
  assert.throws(()=>alignVoice(words,level(100,()=>.3)),/words/)

// Fuzz very short and overlapping timestamps. Expanding one short word must
// never push a later group back over a previous one.
let seed=123456
const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
for(let r=0;r<50;r++){
  const n=20+Math.floor(next()*1000)
  const signal=level(n,i=>next()*(i%150>40?1:.04))
  const words=Array.from({length:Math.floor(next()*30)},()=>{
    const from=next()*n/100
    return word(['fama','ciao','mamma','impossibile','1','ah'][Math.floor(next()*6)],from,from+next()**2)
  })
  check(words,signal)
}
console.log('✓ Voice envelope alignment, closures, gaps, uncertain timings, expression keys and determinism')
