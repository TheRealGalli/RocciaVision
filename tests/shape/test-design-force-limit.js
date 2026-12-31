import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const design={unit:'mm',parts:[{name:'rail',at:[0,0,0],size:[300,10,20]}]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',
  forceN:10,youngGPa:200,uniformNPerM:8/.3,deform:true}
const solve=(forceLimit,options)=>design3d({design,bending:{...bending,forceLimit,...options}})
const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' vs '+y)

// I = 5000/3 mm^4. Stress is 0.9(P+4) MPa, tip deflection 0.027(P+3) mm.
const common={maxStressMPa:14.4,maxDeflectionMm:.405}
const material={name:'A',density:5000,youngGPa:200}
const variants=[{...material,stressLimitMPa:10.8},{...material,name:'B',stressLimitMPa:18},
  {...material,name:'C',youngGPa:400},{...material,name:'D',stressLimitMPa:1}]
const inputs=structuredClone({common,variants})
const result=solve(common,{variants}),base=solve(undefined)
const limit=result.bending.forceLimit
assert.equal(limit.status,'withinLimits')
assert.equal(limit.governing,'both')
const tiny=solve({maxStressMPa:.9*(4+1e-5),maxDeflectionMm:.027*(3+1e-5)}).bending.forceLimit
assert.equal(tiny.governing,'both')
near(tiny.forceN,1e-5)
near(limit.forceN,12)
near(limit.marginN,2)
assert.deepEqual(result.deformedSource,base.deformedSource)
assert.deepEqual(result.source,base.source)
assert(!('forceLimit' in base.bending))
const [a,b,c,d]=result.bending.variants.map(row=>row.forceLimit)
assert.equal(a.status,'aboveLimit')
near(a.marginN,-2)
assert.equal(b.governing,'deflection')
near(b.byStressN,16)
near(b.forceN,12)
assert.equal(c.governing,'stress')
near(c.forceN,12)
near(c.byDeflectionN,27)
assert.equal(d.status,'distributedOverLimit')
assert.equal(d.marginN,null)
assert.equal(d.forceN,null)
assert.deepEqual({common,variants},inputs)

// Re-evaluate the exact computed boundary under the same line load.
const at=solve(common,{forceN:limit.forceN}).bending
near(at.maxStressMPa,common.maxStressMPa)
near(at.maxDeflectionMm,common.maxDeflectionMm)
assert.equal(at.forceLimit.marginN,0)
assert.equal(at.forceLimit.status,'withinLimits')
const stressOnly=solve({maxStressMPa:9},{uniformNPerM:0}).bending.forceLimit
assert.equal(stressOnly.byDeflectionN,null)
assert.equal(stressOnly.forceN,10)
assert.equal(stressOnly.status,'withinLimits')
const zero=solve({maxStressMPa:3.6},{forceN:0}).bending.forceLimit
assert.equal(zero.forceN,0)
assert.equal(zero.marginN,0)
assert.equal(zero.status,'withinLimits')
assert.equal(solve({maxStressMPa:3.6}).bending.forceLimit.status,'aboveLimit')
const onlyDeflection=solve({maxDeflectionMm:.405},{variants}).bending
assert.equal(onlyDeflection.forceLimit.byStressN,null)
near(onlyDeflection.variants[0].forceLimit.forceN,8)
for(const bad of [false,null,[],{},{forceN:12},{maxStressMPa:0},{maxStressMPa:NaN},
 {maxDeflectionMm:Infinity},{maxStressMPa:'1'},{maxDeflectionMm:-1},{maxDeflectionMm:Number.MAX_VALUE}])
 assert.throws(()=>solve(bad),/forceLimit/)
assert.throws(()=>solve(undefined,{variants}),/forceLimit/)
assert.throws(()=>solve(common,{variants:[{...material,stressLimitMPa:0}]}),/stressLimitMPa/)
console.log('Point force limit OK · separate material criteria, simultaneous limits, zero margin and invalid inputs')
