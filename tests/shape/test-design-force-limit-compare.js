import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {comparisonCacheInfo} from '../../engine/design-compare.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const design={unit:'mm',params:{h:24},parts:[
 {name:'rail',size:[1000,'h',30],at:[0,0,0],density:7800}
]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',youngGPa:200,
 forceN:9,uniformNPerM:8,samples:5}
const compare={param:'h',values:[24,16,20],maxDeflectionMm:1.1,apply:true}
const base=design3d({design,bending,compare})
assert(base.pass&&base.compare.applied)
assert.equal(base.compare.lightest,20)
assert.equal(base.source.design.params.h,20)
assert.equal(base.bending.forceLimit,undefined)
near(base.bending.maxDeflectionMm,1)
near(base.bending.maxStressMPa,6.5)

// The selected 30 × 20 section has I = 20,000 mm⁴ and Z = 2,000 mm³.
// For its 1 m span, tip force P gives stress (P+4)/2 MPa and deflection
// (P+3)/12 mm with the uniform load held at 8 N/m. The initial 24 mm
// section would give different limits.
function revise(forceLimit){
 const before=comparisonCacheInfo()
 const next=design3d({design,bending:{...bending,forceLimit},compare})
 // Only the selected assembly is rebuilt to project the new limit.
 assert.deepEqual(comparisonCacheInfo(),{solves:before.solves+1,hits:before.hits+1})
 assert.equal(next.pass,true)
 assert.deepEqual(next.compare,base.compare)
 assert.deepEqual(next.source,base.source)
 assert.deepEqual(next.bending.profile,base.bending.profile)
 assert.equal(design.params.h,24)
 return next.bending.forceLimit
}
const first=revise({maxStressMPa:8,maxDeflectionMm:1.5})
assert.equal(first.status,'withinLimits')
assert.equal(first.governing,'stress')
near(first.byStressN,12)
near(first.byDeflectionN,15)
near(first.forceN,12)
near(first.marginN,3)

const second=revise({maxStressMPa:8,maxDeflectionMm:.75})
assert.equal(second.status,'aboveLimit')
assert.equal(second.governing,'deflection')
near(second.forceN,6)
near(second.marginN,-3)
near(first.forceN,12)

const third=revise({maxDeflectionMm:.125})
assert.equal(third.status,'distributedOverLimit')
assert.equal(third.byStressN,null)
near(third.byDeflectionN,-1.5)
assert.equal(third.forceN,null)
assert.equal(third.marginN,null)
console.log('Force limits on selected section OK · cache reuse, unchanged eligibility, fixed distributed load')
