// The same three cylinders and the same final pose can have two different
// disassembly paths. Each step occupies half the global progress interval.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleMotion,motionPoint,motionRows,writeParticleMotion} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

function assembly(unit,k){
 return {unit,tolerance:1e-9*k,params:{stroke:20*k},parts:[
  {name:'boccola',at:[0,0,0],radius:5*k,innerRadius:3*k,height:10*k},
  {name:'perno',at:[0,k,0],radius:2*k,height:8*k},
  {name:'fermo',at:[0,10*k,0],radius:2*k,height:2*k}
 ]}
}
const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const pairs=[{a:'perno',b:'fermo'},{a:'perno',b:'boccola'},{a:'fermo',b:'boccola'}]
const progress=[0,.1,.225,.35,.5,17/28,39/56,11/14,1]

function windowAt(hit,enter,exit){
 near(hit.enter,enter)
 near(hit.exit,exit)
}
function pathCheck(path,tested,blocked){
 assert.equal(path.tested,tested)
 assert.equal(path.blocked,blocked)
 assert.equal(path.unresolved,0)
 assert.equal(path.status,blocked?'interference':'clear')
 assert.equal(Boolean(path.first),blocked>0)
}
function play(report,k,order,shifts){
 const joints=compileParticleMotion(report.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 assert(!joints.some(j=>j.first===0))
 for(const p of [0,.25,.5,.75,1,.5,0]){
  writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  for(const [index,shift] of shifts.entries()){
   const q=Math.max(0,Math.min(1,2*p-order.indexOf(index)))
   const {part,pivot}=report.parts[index+1]
   const joint=joints.find(j=>part>=j.first&&part<=j.last)
   const actual=motionPoint(rows,joint.slot,pivot)
   shift.forEach((v,i)=>near((actual[i]-pivot[i])/(k*report.frame.scale),q*v,2e-5))
  }
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const design=assembly(unit,k)
 const rest=design3d({design,detail:'full',bom:true})
 const simultaneous=design3d({design,explode:{axis:'y',gap:12*k,fixed:'boccola'}})
 pathCheck(simultaneous.explode.path,3,0)
 for(const side of [false,true]){
  const shifts=[[0,20,0],side?[8,0,0]:[0,28,0]]
  const steps=[{parts:['perno'],axis:'y',travel:20*k},
   {parts:['fermo'],axis:side?'x':'y',travel:(side?8:28)*k}]
  const args={design,explode:{steps},detail:'full',bom:true,motionCheck:{pairs,progress}}
  const saved=structuredClone(args)
  const blocked=design3d(args)
  const reversed={steps,order:[1,0]}
  const clear=design3d({...args,explode:reversed})
  assert.deepEqual(reversed,{steps:saved.explode.steps,order:[1,0]})
  assert.deepEqual(args,saved)
  for(const [result,order] of [[blocked,[0,1]],[clear,[1,0]]]){
   const pinFirst=result===blocked
   assert(result.pass)
   for(const field of ['parts','source','bom','frame','bounds'])
    assert.deepEqual(result[field],rest[field],field)
   const {path,steps:timeline}=result.explode
   assert.equal(result.explode.unit,unit)
   assert.equal(result.explode.stepCount,2)
   assert.equal(result.explode.movingCount,2)
   pathCheck(path,4,pinFirst?(side?1:2):0)
   assert.deepEqual(timeline.map(s=>s.index),order)
   for(const [i,s] of timeline.entries()){
    assert.deepEqual(s.parts,steps[order[i]].parts)
    assert.equal(s.from,i/2)
    assert.equal(s.to,(i+1)/2)
    shifts[s.index].forEach((v,j)=>near(s.shift[j]/k,v))
    pathCheck(s.path,2,pinFirst&&(!side||i===0)?1:0)
    if(s.path.first)assert.equal(s.path.first.step,i)
   }
   if(pinFirst){
    // Phase 1: |9 - 20q| < 5. Phase 2 along Y: |-11 + 28q| < 5.
    // The second sweep must start with the pin already at Y = 21 mm.
    assert.equal(path.first.step,0)
    assert.deepEqual(new Set([path.first.a,path.first.b]),new Set(['perno','fermo']))
    windowAt(path.first,.1,.35)
    windowAt(timeline[0].path.first,.1,.35)
    if(!side)windowAt(timeline[1].path.first,17/28,11/14)
   }
   play(result,k,order,shifts)
   const {status,pairs:[contact]}=result.motionCheck
   assert.equal(status,pinFirst?'interference':'sampledClear')
   // All three phase boundaries look clear in both orders.
   const gaps=contact.observations.map(o=>o.gap/k)
   for(const i of [0,4,8])assert(gaps[i]>0)
   if(!side&&pinFirst)[4,0,-4,0,6,0,-4,0,12].forEach((g,i)=>near(gaps[i],g))
   if(!side&&!pinFirst)[4,32,12].forEach((g,i)=>near(gaps[4*i],g))
  }
  assert.deepEqual(design3d(args),blocked)
  // Neither rewinding nor changing the order should inherit a prior pose.
  assert.deepEqual(design3d({...args,explode:reversed}),clear)
  assert.deepEqual(args,saved)
 }
}

// Move the stop away first, then traverse both walls from X = 10 to -10.
// The blocked step has source index 0 but temporal index 1. A pin of R2
// intersects the annulus R3..5 for 1 < |10 - 20q| < 7.
const design=assembly('mm',1)
design.parts[1].at[0]=10
const steps=[{parts:['perno'],axis:'x',travel:'-stroke'},{parts:['fermo'],axis:'y',travel:28}]
const {explode}=design3d({design,explode:{steps,order:[1,0]}})
pathCheck(explode.path,4,1)
assert.equal(explode.path.first.step,1)
assert.equal(explode.steps[1].index,0)
assert.deepEqual(explode.steps[1].shift,[-20,0,0])
for(const hit of [explode.path.first,explode.steps[1].path.first]){
 assert.deepEqual(new Set([hit.a,hit.b]),new Set(['perno','boccola']))
 windowAt(hit,23/40,29/40)
 assert.equal(hit.intervals.length,2)
 const expected=[[23/40,29/40],[31/40,37/40]]
 hit.intervals.forEach((pair,i)=>pair.forEach((p,j)=>near(p,expected[i][j])))
}
console.log('design_3d staged explode OK · two orders, axial and transverse stop, global windows, mm/cm/m and replay')
