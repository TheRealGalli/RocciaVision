import test from 'node:test'
import assert from 'node:assert/strict'
import {createFrameTimings} from '../../engine/game/timing.js'
import {distribution} from '../../engine/game/clock.js'

test('empty report, reset and snapshot isolation',()=>{
  const t=createFrameTimings()
  const empty=t.report()
  assert.equal(empty.samples,0)
  assert.equal(empty.total,0)
  assert.deepEqual(empty.intervalMs,{p50:null,p95:null,p99:null,max:null,over16_67ms:0})
  assert.deepEqual(empty.peaks,[])
  t.record(16.67,1.12345,.01,18)
  const snapshot=t.report()
  assert.deepEqual(snapshot.peaks,[{index:1,intervalMs:16.67,simulationMs:1.123,encodeMs:.01,queueMs:18}])
  assert.equal(snapshot.intervalMs.over16_67ms,0)
  assert.equal(snapshot.queueMs.over16_67ms,1)
  t.reset()
  assert.deepEqual(t.report(),empty)
  assert.equal(snapshot.peaks[0].index,1)
  t.record(0,0,0,0)
  assert.deepEqual(t.report().peaks,[{index:1,intervalMs:0,simulationMs:0,encodeMs:0,queueMs:0}])
})

test('rolling nearest-rank percentiles and three peaks with original channels',()=>{
  const t=createFrameTimings(100)
  for(let i=1;i<=357;i++)t.record(i<=257?2000:i-257,i/2,360-i,i/10)
  const r=t.report()
  assert.equal(r.total,357)
  assert.equal(r.samples,100)
  assert.deepEqual(r.intervalMs,{p50:50,p95:95,p99:99,max:100,over16_67ms:84})
  assert.deepEqual(r.peaks,[357,356,355].map(i=>({
    index:i,intervalMs:i-257,simulationMs:i/2,encodeMs:360-i,queueMs:i/10})))
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r)
  r.peaks.reverse()
  assert.equal(t.report().peaks[0].index,357)
})

test('ranks and overruns use unrounded durations, ties prefer the newest',()=>{
  const t=createFrameTimings(4)
  for(const ms of [19,16.67001,16.67,16.67,16.67])t.record(ms,1,1,1)
  assert.equal(t.report().intervalMs.over16_67ms,1)
  assert.deepEqual(t.report().peaks.map(p=>p.index),[2,5,4])
  t.record(16.67,2,2,2)
  assert.deepEqual(t.report().peaks.map(p=>p.index),[6,5,4])
})

test('invalid input leaves ring unchanged',()=>{
  for(const n of [0,-1,65537,1.5,NaN,null])assert.throws(()=>createFrameTimings(n),/capacity/)
  const t=createFrameTimings(1)
  t.record(4,3,2,1)
  const before=t.report()
  for(let k=0;k<4;k++)for(const invalid of [-1,Infinity,NaN,undefined,'0']){
    const row=[10,20,30,40]
    row[k]=invalid
    assert.throws(()=>t.record(...row),/milliseconds/)
    assert.deepEqual(t.report(),before)
  }
  t.record(1,2,3,4)
  assert.equal(t.report().peaks[0].index,2)
})

test('long run matches an independent sorted window at several capacities',()=>{
  for(const capacity of [1,2,3,7,128,240]){
    const t=capacity===240?createFrameTimings():createFrameTimings(capacity)
    for(let i=1;i<=100000;i++)t.record((i*97)%41,i%5,i%113,i%23)
    const window=Array.from({length:capacity},(_,j)=>100000-capacity+j+1)
    const values=window.map(i=>(i*97)%41)
    const {samples,...expected}=distribution(values)
    const r=t.report()
    assert.equal(r.samples,samples)
    assert.deepEqual(r.intervalMs,{...expected,over16_67ms:values.filter(x=>x>16.67).length})
    window.sort((a,b)=>(b*97)%41-(a*97)%41||b-a)
    assert.deepEqual(r.peaks.map(p=>p.index),window.slice(0,3))
    assert.ok(JSON.stringify(r).length<1024)
  }
})
