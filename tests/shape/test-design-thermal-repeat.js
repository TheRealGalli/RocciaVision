import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
function interval(pair,lo,hi){
 assert.equal(pair.length,2)
 near(pair[0],lo)
 near(pair[1],hi)
}

// The bush axes point along (0,.8,.6). The second pin faces the other
// way. Both centres are 6 mm along the bush axis plus .10 mm across it.
const thermal={deltaK:[-20,80],shaftPPM:'23-11*i',holePPM:'12+11*i'}
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:.1,minOverlap:5.9,thermal}
const design={unit:'mm',params:{angle:Math.atan2(3,4)*180/Math.PI,pitch:25},
 parts:[
   {name:'bush',repeat:2,rotate:['angle',0,0],at:['pitch*i',0,0],height:10,radius:8,innerRadius:'5+i'},
   {name:'pin',repeat:2,rotate:['angle+180*i',0,0],height:14,radius:'4.7+i'}
 ],
 constraints:[{a:'pin[*]',b:'bush[*]',offset:[.1,4.8,3.6]}],
 checks:[{kind:'bore',a:'pin[*]',b:'bush[*]',min:.128,fit}]}
const original=structuredClone(design)
const plain=structuredClone(design)
delete plain.checks[0].fit.thermal
const reference=design3d({design:plain,detail:'full'})
assert(reference.pass)
const result=design3d({design,detail:'full'})
assert.deepEqual(design,original)
assert.deepEqual(result.parts,reference.parts)
assert.equal(result.failedCount,1)

// Actual diameter pairs at the two tolerance corners are 9.96/9.44
// and 10.02/9.38 mm for pair 0. Pair 1 adds 2 mm to each diameter.
// In pair 0 the minimum changes by (9.96*12 - 9.44*23)*80e-6 mm.
// Pair 1 has its smallest clearance at -20 K instead.
const cases=[
 {shaft:23,hole:12,critical:[80,-20],diameters:[.512192,.64191],radial:[.126096,.250955]},
 {shaft:12,hole:23,critical:[-20,80],diameters:[.517244,.651192],radial:[.128622,.255596]}
]
for(const [i,want] of cases.entries()){
 const row=result.checks[i],t=row.fit.thermal
 assert.equal(row.a,'pin['+i+']')
 assert.equal(row.b,'bush['+i+']')
 assert.equal(row.pass,i===1)
 assert.equal(t.shaftPPM,want.shaft)
 assert.equal(t.holePPM,want.hole)
 assert.deepEqual(t.deltaK,[-20,80])
 assert.deepEqual(t.criticalK,want.critical)
 interval(t.reference,.52,.64)
 interval(row.fit.diametral,...want.diameters)
 interval(row.fit.radial,...want.radial)
 near(row.value,want.radial[0])
 near(row.nominal,.2)
 near(row.eccentricity,.1)
 near(row.overlap,6)
 interval(row.fit.overlap,5.9,6.1)
}
console.log('Repeated thermal fits OK · inclined and reversed shafts, opposite temperature limits and nominal poses')
