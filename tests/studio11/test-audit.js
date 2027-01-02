import test from 'node:test'
import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/audit.js'

const near=(actual,expected,tol=1e-8)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tol,
  actual+' ≠ '+expected)
const ball=(id,x,radius=0.5,y=0,z=0)=>({id,center:[x,y,z],radius})
const shot=(time,...objects)=>({time,objects})
const pairs=[['a','b']]
const frame=(time,x,y=0)=>shot(time,ball('a',x,0.5,y),ball('b',0))
const motion=(times,positions,options={})=>run({frames:times.map((t,i)=>shot(t,ball('a',positions[i]))),...options})

test('Esempio invocabile, JSON finito, indipendenza e attraversamento invisibile ai campioni',()=>{
  const input=structuredClone(example), result=run(input)
  assert.deepEqual(input,example)
  assert.deepEqual(result,JSON.parse(JSON.stringify(result)))
  assert.equal(result.penetrations.count,1)
  const e=result.penetrations.events[0]
  assert.equal(e.betweenOnly,true)
  assert.equal(e.observedSamples,0)
  near(e.startTime,0.01)
  near(e.endTime,0.03)
  near(e.peakTime,0.02)
  near(e.maxDepth,1)
  assert.equal(result.jumps.events[0].index,1)
  assert.equal(result.velocityJumps.events[0].delta,100)
  assert.equal(result.sampling.effectiveFps,25)
  e.pair[0]='edit'
  assert.deepEqual(input,example)
  assert.deepEqual(run(input),run(example))
})

test('Tempi irregolari, moto uniforme e intervallo oltre soglia',()=>{
  const r=motion([3,3.05,3.25],[0,0.1,0.5],{maxStep:0.4,maxGap:0.05,maxVelocityJump:0})
  assert.equal(r.jumps.count+r.velocityJumps.count,0)
  near(r.maxSpeed,2)
  near(r.sampling.effectiveFps,8)
  near(r.sampling.minDt,0.05)
  near(r.sampling.maxDt,0.20)
  near(r.sampling.meanDt,0.125)
  assert.equal(r.sampling.gaps.count,1)
  assert.equal(r.sampling.gaps.events[0].index,2)
})

test('Inversione senza variazione del modulo e uguaglianza alla soglia',()=>{
  const r=motion([0,0.5,1],[0,2,0])
  assert.equal(r.jumps.count,2)
  assert.deepEqual(r.velocityJumps.events,[{id:'a',index:1,time:0.5,from:0,to:1,
    before:[4,0,0],after:[-4,0,0],delta:8}])
  assert.equal(motion([0,0.5,1],[0,2,0],{maxVelocityJump:8}).velocityJumps.count,0)
})

test('Tangente, quasi tangente, coppia assente e moto relativo nullo',()=>{
  for(const y of [1,1+1e-5,1-5e-10]) {
    const r=run({pairs,frames:[frame(0,-2,y),frame(1,2,y)]})
    assert.equal(r.penetrations.count,0)
  }
  const short=run({pairs,frames:[frame(0,-2,0.99999),frame(1,2,0.99999)]})
  near(short.penetrations.events[0].maxDepth,1e-5)
  assert.equal(run({...example,pairs:[]}).penetrations.count,0)
  const parallel=run({pairs,frames:[shot(0,ball('a',0),ball('b',3)),shot(1,ball('b',7),ball('a',4))]})
  assert.equal(parallel.penetrations.count,0)
})

test('Moto di entrambi gli oggetti in 3D, ID riordinati e contatto fra campioni',()=>{
  const a=shot(3,ball('a',0,0.5,-1,-1),ball('b',0,0.5,1,1))
  const b=shot(5,ball('b',0,0.5,-1,-1),ball('a',0,0.5,1,1))
  const r=run({pairs,frames:[a,b]})
  const e=r.penetrations.events[0]
  near(e.peakTime,4)
  near(e.startTime,4-1/Math.sqrt(8))
  near(e.endTime,4+1/Math.sqrt(8))
  assert.equal(e.betweenOnly,true)
  assert.deepEqual(r.pairs,[{pair:['a','b'],samples:2,intervals:1}])
})

test('Raggio lineare · massimo spostato dalla minima distanza e crescita senza moto',()=>{
  const r=run({pairs,frames:[
    shot(0,ball('a',-2,0.1,1),ball('b',0,0.1)),
    shot(1,ball('a',2,2.1,1),ball('b',0,0.1))]})
  const e=r.penetrations.events[0]
  near(e.peakTime,(2+1/Math.sqrt(3))/4)
  near(e.maxDepth,1.2-Math.sqrt(3)/2)
  assert.ok(e.betweenOnly)
  const growth=run({pairs,frames:[
    shot(0,ball('a',1,0),ball('b',0)),shot(1,ball('a',1,1),ball('b',0))]})
  near(growth.penetrations.events[0].startTime,0.5)
  near(growth.penetrations.events[0].peakTime,1)
  assert.equal(growth.penetrations.events[0].observedSamples,1)
})

test('Un solo episodio su più intervalli, separazione alla tangenza e ai tagli',()=>{
  const frames=[-2,-0.5,0,0.5,1,0,0].map((x,i)=>frame(i,x))
  const r=run({frames,pairs})
  assert.equal(r.penetrations.count,2)
  const [a,b]=r.penetrations.events
  assert.deepEqual([a.observedSamples,b.observedSamples],[3,2])
  near(a.startTime,2/3)
  near(a.peakTime,2)
  near(a.endTime,4)
  near(b.startTime,4)
  near(b.endTime,6)
  assert.equal(run({frames,pairs,cuts:[2]}).penetrations.count,3)
})

test('Il taglio esclude lo sweep e il confronto tra velocità, conserva i campioni ai lati',()=>{
  const r=run({...example,cuts:[1]})
  assert.equal(r.penetrations.count+r.velocityJumps.count+r.jumps.count,0)
  assert.equal(r.sampling.continuousIntervals,1)
  const edit=run({pairs,cuts:[1,2],frames:[frame(0,0),shot(1,ball('c',1)),frame(2,0)]})
  assert.equal(edit.penetrations.count,2)
  assert.equal(edit.pairs[0].intervals,0)
  assert.equal(edit.pairs[0].samples,2)
  assert.equal(edit.sampling.gaps.events[0].cut,true)
})

test('Conteggi completi oltre il limite di dettaglio',()=>{
  const frames=Array.from({length:121},(_,i)=>frame(i,i%2?2:-2))
  const result=run({frames,pairs})
  for(const group of [result.jumps,result.penetrations,result.sampling.gaps]){
    assert.equal(group.count,120)
    assert.equal(group.events.length,100)
    assert.equal(group.truncated,true)
  }
  assert.equal(result.velocityJumps.count,119)
})

test('Rifiuto di tempi, dimensioni, valori, coppie e proprietà non JSON',()=>{
  const bad=[null,[],{},{frames:[frame(0,1)]},{frames:[frame(0,1),frame(0,2)]},
    {frames:[frame(1,1),frame(1+1e-7,1)]},{frames:[frame(1,1),frame(0,2)]},
    {frames:[frame(0,1),shot(1,ball('a',1))]},{frames:[frame(0,1),shot(1,ball('b',1),ball('b',2))]},
    {frames:[frame(0,1),shot(1,ball('a',1),ball('x',2))]},
    {frames:[shot(0,ball('a',1)),shot(1,ball('b',1))],pairs,cuts:[1]},
    {frames:Array(4097).fill(frame(0,1))},{frames:[frame(0,1),shot(1,...Array(129).fill(ball('a',0)))]},
    ...[[['a','a']],[['a','z']],[['b','a'],['a','b']],Array(1)].map(pairs=>({...example,pairs})),
    ...[[0],[3],[1,1],[1.2],[2,1]].map(cuts=>({...example,cuts})),
    ...[NaN,Infinity,-1,'2',null].map(maxStep=>({...example,maxStep})),
    {...example,maxGap:0},{...example,unknown:true}]
  for(const patch of [{center:[0,1]},{center:[Infinity,1,2]},{center:[0,1,1e7]},
    {center:Array(3)},{radius:-1},{radius:'0.3'},{id:''},{id:' a'},{typo:1}])
    bad.push({frames:[shot(0,{...ball('a',1),...patch}),shot(1,ball('a',2))]})
  let read=false
  bad.push({get frames(){read=true;return []}})
  for(const invalid of bad) assert.throws(()=>run(invalid),/audit:/)
  assert.equal(read,false)
})

test('Controllo indipendente del massimo su 64 traiettorie con raggi variabili',()=>{
  let seed=127
  const uniform=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const pose=id=>ball(id,4*uniform()-2,uniform(),4*uniform()-2,4*uniform()-2)
  let positives=0
  for(let trial=0;trial<64;trial++) {
    const a=pose('a'),b=pose('b'),c=pose('a'),d=pose('b')
    const frames=[shot(0,a,b),shot(1,c,d)]
    const result=run({pairs,frames}),event=result.penetrations.events[0]
    const lerp=(x,y,t)=>(1-t)*x+t*y
    function depth(t) {
      const r=lerp(a.radius,c.radius,t)+lerp(b.radius,d.radius,t)
      return r-Math.hypot(...a.center.map((x,i)=>lerp(x,c.center[i],t)-lerp(b.center[i],d.center[i],t)))
    }
    let lower=0
    for(let i=0;i<=512;i++) lower=Math.max(lower,depth(i/512))
    if(!event) {assert.ok(lower<=1e-9); continue}
    positives++
    near(depth(event.peakTime),event.maxDepth)
    assert.ok(event.maxDepth>=lower-1e-10)
    // Each centre moves at most sqrt(48) m, each radius varies by at most 1 m.
    assert.ok(event.maxDepth-lower<=(2*Math.sqrt(48)+2)/1024+1e-10)
    if(event.startTime>0) near(depth(event.startTime),1e-9,1e-10)
    if(event.endTime<1) near(depth(event.endTime),1e-9,1e-10)
    const reverse=run({pairs,frames:[shot(0,c,d),shot(1,a,b)]}).penetrations.events[0]
    near(reverse.maxDepth,event.maxDepth)
    near(reverse.startTime,1-event.endTime)
    near(reverse.endTime,1-event.startTime)
  }
  assert.ok(positives>0&&positives<64)
})
