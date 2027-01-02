import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/budget.js'

const input=Object.freeze({...example})
const tryPlan=changes=>run({...input,...changes})
const plan=run(input)
assert.equal(plan.pass,true)
assert.deepEqual(plan,run(input))
assert.deepEqual(plan,JSON.parse(JSON.stringify(plan)))
assert.equal(plan.fallback,null)
assert.deepEqual(plan.internal,{width:3840,height:2160,pixels:8294400})
assert.equal(plan.work.passes,144)
assert.equal(plan.work.seconds,3)
assert.equal(plan.work.pixelSamples,1194393600)
assert.equal(plan.work.rawRgbaBytes,597196800)
assert.equal(plan.work.triangleVisits,4032000)
assert.equal(plan.work.transformedVertices,2332800)
assert.equal(plan.work.pointVisits,172800)
assert.equal(plan.work.instanceVisits,5760)
assert.equal(plan.memory.allowanceBytes,2147483648)
assert.equal(plan.memory.workingBytes,777405952)
assert.equal(plan.memory.deficitBytes,0)
assert.equal(plan.memory.assumed,false)
assert.equal(tryPlan({frames:18000}).memory.workingBytes,plan.memory.workingBytes)
assert.equal(tryPlan({temporal:8}).memory.workingBytes,plan.memory.workingBytes)
assert.equal(tryPlan({temporal:8}).work.pixelSamples,4*plan.work.pixelSamples)
assert.equal(tryPlan({temporal:1}).memory.workingBytes,plan.memory.workingBytes-12*plan.internal.pixels)
assert.equal(tryPlan({ss:1}).work.pixelSamples,plan.work.pixelSamples/4)
assert.equal(tryPlan({frames:1,width:1,height:13}).pass,true)
assert.equal(tryPlan({frames:1,width:1,height:13}).work.seconds,null)
assert.equal(tryPlan({instances:0,triangles:0,vertices:0,points:100000}).pass,true)
assert.equal(tryPlan({frames:2,width:16,height:16,fps:30000/1001}).pass,true)
assert.equal(tryPlan({frames:18000,fps:60,instances:16384,triangles:2000000,
  vertices:2000000,points:100000,width:3000,height:3000,ss:1}).pass,true)
assert.equal(tryPlan({width:4096,height:16,ss:1}).pass,true)
const {ramMiB,...without}=input
assert(run(without).memory.assumed)
assert(run(without).warnings.includes('assumed-8192-MiB'))
assert.deepEqual(run(Object.assign(Object.create(null),input)),plan)
for(const [field,value] of Object.entries({frames:18001,fps:60.5,instances:16385,vertices:2000001,triangles:2000001,points:100001})){
  const r=tryPlan({[field]:value})
  assert.equal(r.pass,false,field)
  assert(r.reasons.length)
  assert.equal(r.fallback,null)
}
for(const changes of [{width:4098,ss:1},{height:4098,ss:1},{width:3002,height:3000,ss:1},
  {ss:3},{height:1079},{width:15},{ramMiB:2048},{ramMiB:1536},
  {width:16384,height:16384,ss:3,temporal:8,frames:18000}]){
  const r=tryPlan(changes)
  assert.equal(r.pass,false)
  assert(r.fallback)
  assert(run(r.fallback).pass)
  const requested={...input,...changes}
  for(const key of ['instances','triangles','vertices','points','fps','frames','ramMiB'])
    assert.equal(r.fallback[key],requested[key])
  assert.deepEqual(r,JSON.parse(JSON.stringify(r)))
}
assert.equal(tryPlan({ss:3}).fallback.ss,2)
assert.equal(tryPlan({ss:3}).fallback.temporal,2)
assert.equal(tryPlan({ss:3}).fallback.width,input.width)
const tiny=tryPlan({ramMiB:512})
assert(!tiny.pass&&tiny.memory.deficitBytes>0)
assert.equal(tiny.fallback,null)
assert(tryPlan({width:16384,height:16384,frames:100000,temporal:8,ss:3}).work.pixelSamples<Number.MAX_SAFE_INTEGER)
for(const invalid of [undefined,null,[],1,'x',{},Object.create(input),
  new Proxy(input,{ownKeys(){assert.fail('proxy ran')}}),{...input,extra:1},
  {...input,get width(){assert.fail('getter ran')}},{...input,['__proto__']:1}])
  assert.throws(()=>run(invalid),TypeError)
for(const changes of [{ss:0},{ss:4},{temporal:1.5},{temporal:9},{ramMiB:0},{ramMiB:Infinity},
  {width:'100'},{width:0},{height:-1},{fps:NaN},{frames:0},{points:1.1},{vertices:Number.MAX_VALUE}])
  assert.throws(()=>tryPlan(changes),RangeError)
console.log('Studio 1.1 budget OK · pure estimates, hard limits, streaming memory and retry plans')
