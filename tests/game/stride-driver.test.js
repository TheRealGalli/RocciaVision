import test from 'node:test'
import assert from 'node:assert/strict'
import {createPoseDriver} from '../../engine/game/animation.js'

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} vs ${expected}`)

test('stride follows travelled metres, including unequal steps, stops and rewinds',()=>{
  const spec={signal:'stride',length:1.6}
  const walk=createPoseDriver(spec)
  spec.length=10
  for(const [distance,value] of [[0,0],[.4,.5],[.8,1],[1.2,.5],[1.6,0],[2.4,1],[2.4,1],[.4,.5]]){
    close(walk(distance),value)
    close(walk(distance,.37),value*.37)
    assert.equal(walk(distance,0),0)
  }
  close(walk(.8,.25),.25)
  close(walk(.8,0),0)
  close(walk(.8),1)
})

test('stride matches cycle phase in turns, including opposite limbs and many wraps',()=>{
  const stride=phase=>createPoseDriver({signal:'stride',length:2,phase})
  const left=stride(.125),right=stride(.625),end=stride(1),start=stride(0)
  const cycle=createPoseDriver({signal:'cycle',period:2,phase:.125})
  for(let i=0;i<1024;i++){
    const d=i*13/64
    close(left(d)+right(d),1)
    assert.equal(left(d),cycle(d))
    close(end(d),start(d))
    close(left(2**30+d),left(d))
  }
})

test('stride validates the metric length, phase, distance and amplitude',()=>{
  for(const length of [undefined,null,0,-1,'1',NaN,Infinity])
    assert.throws(()=>createPoseDriver({signal:'stride',length}),/length/)
  const walk=createPoseDriver({signal:'stride',length:1})
  for(const v of [-1,1.01,NaN,null,Infinity,'0.5']){
    assert.throws(()=>createPoseDriver({signal:'stride',length:1,phase:v}),/phase/)
    assert.throws(()=>walk(.4,v),/amount/)
  }
  for(const d of [undefined,null,NaN,Infinity,-.001,'1'])assert.throws(()=>walk(d,0),/distance/)
})

test('jump, landing, dash and shot share impact decay and re-trigger semantics',()=>{
  const duration=.25
  const impact=createPoseDriver({signal:'impact',duration})
  for(const signal of ['jump','land','dash','shot','contact']){
    const sample=createPoseDriver({signal,duration})
    assert.equal(sample(0),0)
    assert.equal(sample(1,null),0)
    assert.equal(sample(0,0),1)
    assert.equal(sample(1.125,1),.5)
    assert.equal(sample(1.125,1.125),1)
    assert.equal(sample(1.25,1),0)
    assert.equal(sample(3,1),0)
    assert.equal(sample(.5,1),0)
    for(let i=0;i<=180;i++)assert.equal(sample(i/120,1),impact(i/120,1))
    for(const bad of [undefined,0,-1,Infinity,NaN,'1'])
      assert.throws(()=>createPoseDriver({signal,duration:bad}),/duration/)
    assert.throws(()=>sample(NaN,1),/time/)
    assert.throws(()=>sample(0,Infinity),/time/)
  }
})
