import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {comparisonCacheInfo} from '../../engine/design-compare.js'

const rail={name:'rail',at:[0,0,0],size:[500,'h',20],density:5000}
const design={unit:'mm',params:{h:9},parts:[rail]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',youngGPa:100,forceN:2}
const compare={param:'h',values:[12,8,10],maxDeflectionMm:.55,apply:true}
const request={design,bending,compare}
const saved=structuredClone(request)
const before=comparisonCacheInfo()
const a=design3d(request)
assert.equal(a.compare.lightest,10)
assert.equal(a.source.design.params.h,10)
assert.deepEqual(comparisonCacheInfo(),{solves:before.solves+4,hits:before.hits})
a.compare.rows[0].massKg=0
a.compare.rows[0].failed.push('bogus')
a.compare.rows[0].status='unresolved'
a.source.design.params.h=100
assert.deepEqual(request,saved)
const revise=maxDeflectionMm=>design3d({...request,compare:{...compare,maxDeflectionMm}})
const b=revise(.35)
assert.equal(b.compare.lightest,12)
assert.equal(b.source.design.params.h,12)
assert.equal(b.compare.rows[0].status,'withinLimits')
assert.deepEqual(b.compare.rows[0].failed,[])
assert(Math.abs(b.compare.rows[0].massKg-.6)<1e-12)
assert.deepEqual(comparisonCacheInfo(),{solves:before.solves+5,hits:before.hits+1})
const none=revise(.001)
assert.equal(none.compare.lightest,null)
assert.equal(none.compare.applied,false)
assert.equal(none.pass,false)
assert.equal(none.source,undefined)
assert.equal(none.params.h,9)
const base=design3d({...request,compare:{...compare,maxDeflectionMm:.001,apply:false}})
assert(base.pass)
assert.equal(base.source.design.params.h,9)
assert.equal(base.compare.lightest,null)
const altered=design3d({...request,bending:{...bending,forceN:4}})
assert.equal(altered.compare.lightest,null)
assert.equal(comparisonCacheInfo().hits,before.hits+3)
assert.equal(comparisonCacheInfo().solves,before.solves+11)
const conflict={...design,parts:[rail,{name:'stop',radius:1,at:[0,6.5,0]}],audit:true}
const audited=design3d({...request,design:conflict})
assert.equal(audited.compare.lightest,10)
assert.deepEqual(audited.compare.rows[0].failed,['audit'])
const free={...design,parts:[{...rail,at:[0,null,0]}]}
assert(design3d({...request,design:free}).compare.rows.every(r=>r.status==='unresolved'&&r.failed.includes('placement')))
const missing={...design,parts:[{name:'rail',at:rail.at,size:rail.size}]}
const unknown=design3d({...request,design:missing})
assert.equal(unknown.compare.lightest,null)
assert(unknown.compare.rows.every(r=>r.massKg===null&&r.failed.includes('density')))
const same={...design,parts:[{...rail,size:[500,10,20],at:['h',0,0]}]}
assert.equal(design3d({...request,design:same}).compare.lightest,12)
for(const patch of [{values:[]},{values:[10,10]},{values:[NaN]},{values:[-1]},
 {values:Array.from({length:13},(_,i)=>i+1)},{param:'other'},{check:1},{check:'sweep'},
 {maxMassKg:-.1},{maxDeflectionMm:undefined},{maxStressMPa:Infinity},{apply:'yes'},{extra:1}]){
 assert.throws(()=>design3d({...request,compare:{...compare,...patch}}),/compare/)
}
assert.throws(()=>design3d({...request,tune:{}}),/choose compare/)
assert.throws(()=>design3d({...request,bending:{...bending,variants:[]}}),/one material/)
assert.throws(()=>design3d({...request,design:{...design,other:undefined}}),/unknown field/)
console.log('compare OK · 4 solves on first query, 1 per revised limit, isolation, audits, missing data and invalid inputs')
