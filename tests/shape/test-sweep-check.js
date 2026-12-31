import {sweepCheck} from '../../engine/sweep-check.js'
import assert from 'node:assert/strict'
const ball=(center,radius)=>({center,radius})
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const linear={unit:'mm',probe:ball([0,0,0],.01),stops:[ball([5.2,0,0],.01)],motion:{shift:[10,0,0]}}
let result=sweepCheck(linear)
assert(!result.clear)
close(result.first.enter,.518);close(result.first.leave,.522)
assert.equal(result.first.firstSample,null)
const tangent=sweepCheck({...linear,stops:[ball([5,.02,0],.01)]})
assert.equal(tangent.pairs[0].status,'boundary')
assert.equal(tangent.first.firstSample,12)
assert.equal(tangent.first.lastSample,12)
const arc={unit:'m',probe:ball([1,0,0],.05),motion:{pivot:[0,0,0],axis:[0,0,2],degrees:180},stops:[ball([0,1,0],.05)]}
result=sweepCheck(arc)
close(result.first.enter,.5-2*Math.asin(.05)/Math.PI)
close(result.pairs[0].minGap,-.1)
assert(sweepCheck({...arc,motion:{...arc.motion,degrees:-180}}).clear)
assert(sweepCheck({...arc,motion:{...arc.motion,axis:[0,0,-1]}}).clear)
assert(sweepCheck({...arc,probe:ball([0,0,1],.2)}).clear)
assert.equal(sweepCheck({...arc,stops:[ball([0,0,0],1)]}).first.leave,1)
const wrap=sweepCheck({...arc,motion:{...arc.motion,degrees:360},stops:[arc.probe]})
assert.equal(wrap.pairs[0].intervals.length,2)
assert.equal(wrap.pairs[0].intervals[1].leave,1)
const near=sweepCheck({...arc,stops:[ball([0,1,.12],.05)],clearance:.03})
assert(!near.clear);close(near.pairs[0].minGap,.02)
const tiny=sweepCheck({...arc,stops:[ball([0,1,0],1e-7)],probe:ball([1,0,0],0)})
assert(tiny.first.leave>tiny.first.enter)
const end=sweepCheck({...linear,probe:ball([0,0,0],0),stops:[ball([10,0,0],0)]})
assert.equal(end.first.enter,1);assert.equal(end.first.firstSample,null)
for(const mod of [{unit:'x'},{duration:0},{fps:241},{clearance:NaN},{probe:{radius:0}},{easing:'weird'},{stops:[]},{stops:[ball([1,0],1)]},{stops:[ball([1,0,0],-1)]},{motion:{...arc.motion,degrees:361}},{motion:{shift:[0,0,0]}},{motion:{...arc.motion,axis:[0,0,0]}},{motion:{...arc.motion,shift:[1,0,0]}},{oops:[]}]){
 assert.throws(()=>sweepCheck({...arc,...mod}),/sweep_check/)
}
// Independent dense reference using Rodrigues' matrix, never the angle solver.
let seed=291226
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const vec=()=>Array.from({length:3},()=>rand()*4-2)
const trials=600,steps=400
let events=0
for(let n=0;n<trials;n++){
 const a=vec(),p=vec(),origin=vec(),goal=vec(),shift=vec()
 const signed=(rand()-.5)*719,theta=signed*Math.PI/180
 const [x,y,z]=a.map(v=>v/Math.hypot(...a)),[u,v,w]=p.map((s,j)=>s-origin[j])
 const R=rand()*2.5,D=.3+4*rand()
 const input={unit:'unit',probe:ball(p,R/2),stops:[ball(goal,R/2)],motion:n%2?{axis:a,pivot:origin,degrees:signed}:{shift},duration:D,easing:n%3?'smooth':'linear'}
 const r=sweepCheck(input),pair=r.pairs[0]
 if(!r.clear)events++
 function distance(t){
  const f=input.easing==='smooth'?t*t*(3-2*t):t
  const C=Math.cos(theta*f),S=Math.sin(theta*f),d=1-C
  const delta=n%2?[
   u*(C+x*x*d)+v*(x*y*d-z*S)+w*(x*z*d+y*S),
   u*(y*x*d+z*S)+v*(C+y*y*d)+w*(y*z*d-x*S),
   u*(z*x*d-y*S)+v*(z*y*d+x*S)+w*(C+z*z*d)
  ]:null
  return Math.hypot(...goal.map((g,i)=>g-(delta?origin[i]+delta[i]:p[i]+f*shift[i])))-R
 }
 close(distance(pair.at/D),pair.minGap,1e-8)
 for(const {enter,leave} of pair.intervals){
  if(enter>0)close(distance(enter/D),0,1e-8)
  if(leave<D)close(distance(leave/D),0,1e-8)
 }
 for(let i=0;i<=steps;i++){
  const t=i/steps,g=distance(t)
  assert.ok(g>=pair.minGap-1e-9)
  if(Math.abs(g)>1e-9)assert.equal(pair.intervals.some(c=>c.enter<=D*t&&D*t<=c.leave),g<0)
 }
}
assert(events>40&&events<trials)
console.log('sweep_check OK', {trials,events,samples:trials*(steps+1)})

// Use one clock for the outward leg, a hold and a partial return.
const timing={duration:6,fps:30,keys:[[0,0],[1.5,1],[2.25,1],[4.5,0],[6,0]]}
for(const easing of ['linear','smooth','pchip','c2']){
 const setup={...linear,...timing,easing}
 const crossed=sweepCheck(setup).pairs[0].intervals
 assert.equal(crossed.length,2)
 assert(crossed[0].leave<1.5&&crossed[1].enter>2.25)
 close(crossed[0].enter/1.5,(4.5-crossed[1].leave)/2.25)
 const rested=sweepCheck({...setup,stops:[ball([10.02,0,0],.01)]}).pairs[0]
 assert.equal(rested.status,'boundary')
 assert.deepEqual(rested.intervals,[{enter:1.5,leave:2.25,firstSample:45,lastSample:67}])
 const partial=sweepCheck({...setup,keys:[[0,.1],[3,.22],[6,.15]]})
 assert(partial.clear)
 close(partial.pairs[0].minGap,2.98)
 close(partial.pairs[0].at,3)
 const still=sweepCheck({...setup,keys:[[0,.52],[6,.52]]})
 assert.equal(still.first.enter,0)
 assert.equal(still.first.lastSample,179)
 assert.equal(still.first.leave,6)
 const held=sweepCheck({...arc,...timing,easing,stops:[ball([0,1.1,0],.05)],
  keys:[[0,0],[1.5,.5],[2.25,.5],[6,0]]})
 assert.deepEqual(held.first,{index:0,enter:1.5,leave:2.25,firstSample:45,lastSample:67})
 const backward=sweepCheck({...arc,...timing,easing,keys:[[0,1],[3,.5],[6,.6]]})
 close(backward.pairs[0].at,3)
 close(backward.pairs[0].minGap,-.1)
}
for(const keys of [null,[],[[0,0]],[[.1,0],[1,1]],[[0,1],[2,1]],[[0,0],[1,2]],
  [[0,0],[.5,.25],[.5,.5],[1,1]],[[0,-.1],[1,.5]],[[0,0],[1,NaN]],
  [[0,0],[0.0000001,.1],[1,1]],Array.from({length:9},(_,i)=>[i/8,i/8])])
 assert.throws(()=>sweepCheck({...linear,keys}),/keys/)
console.log('sweep_check progress OK')

// Both a probe on the shaft and a fixed stop on the shaft stay at a
// constant distance even when the axis needs normalization.
for(const [a,b] of [[[3,4,0],[0,0,0]],[[0,0,5],[3,4,0]]]){
 const r=Math.hypot(...a.map((v,k)=>v-b[k]))
 const spin={unit:'mm',probe:ball(a,0),motion:{pivot:[0,0,0],axis:[3,4,0],degrees:360}}
 const check=r=>sweepCheck({...spin,stops:[ball(b,r)]})
 assert.deepEqual(check(r).pairs[0].intervals,[{enter:0,leave:1,firstSample:0,lastSample:23}])
 assert(check(r-1e-6).clear)
 assert.equal(check(r+1e-6).pairs[0].status,'inside')
}
