import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const design={unit,params:{height:0},parts:[
  {name:'probe',radius:k,at:[-5*k,'height',0]},
  {name:'wall',size:[2*k,2*k,2*k],at:[0,0,0]},
  {name:'stop',radius:2*k,at:[4*k,-.5*k,0]}
 ]}
 const joints=[{part:'probe',shift:[12*k,0,0]}]
 const explode={steps:[{parts:['probe'],axis:'x',travel:12*k}]}
 const pairs=[{a:'wall',b:'probe'},{a:'probe',b:'stop'}]
 const motionCheck={pairs,samples:2,sweep:true}
 const tune={param:'height',range:[0,4*k],check:'sweep',target:.5*k,epsilon:1e-10*k}
 const base={design,motionCheck,tune},copy=structuredClone(base)
 for(const motion of [{joints},{explode}]){
  const r=design3d({...base,...motion})
  assert(r.pass&&r.tune.reached)
  // The box requires 2.5 mm. The second obstacle requires 3 mm.
  assert(Math.abs(r.source.design.params.height/k-3)<1e-9)
  assert.equal(r.motionCheck.sweep.minimum.b,'stop')
  assert.equal(r.motionCheck.sweep.minimum.gap,r.tune.measured)
  assert(Math.abs(r.motionCheck.sweep.minimum.p-.75)<1e-12)
  assert(r.set.motion.length===1)
  const one=design3d({...base,...motion,motionCheck:{...motionCheck,pairs:pairs.slice(0,1)}})
  assert(Math.abs(one.tune.value/k-2.5)<1e-9)
  const far=design3d({...base,...motion,tune:{...tune,target:50*k}})
  assert.equal(far.tune.reason,'target not bracketed')
  assert.equal(far.pass,false)
  assert.equal(far.source,undefined)
 }
 assert.deepEqual(base,copy)
 const reject=(over,why)=>assert.throws(()=>design3d({...base,joints,...over}),why)
 reject({motionCheck:{pairs}},/motionCheck.sweep/)
 reject({tune:{...tune,target:-k}},/nonnegative/)
 reject({joints:undefined,explode:{...explode,order:'auto'}},/fixed order/)
 reject({joints:undefined,explode:{gap:k}},/fixed order/)
 reject({joints:[{...joints[0],drive:'p*p'}]},/supported motion/)
 reject({design:{...design,parts:[design.parts[0],design.parts[1],{...design.parts[2],height:k}]}},/supported motion/)
 reject({explode},/choose explode or joints/)
}
console.log('design_3d tune sweep OK · minimum over selected pairs, fixed stages, linear joints and limits')
