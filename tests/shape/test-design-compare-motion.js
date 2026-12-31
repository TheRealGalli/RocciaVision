// The only moving part is the probe. Its two endpoint poses are clear
// even when its straight path crosses the rail at midspan.
import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'

const design={unit:'mm',params:{h:12},parts:[
 {name:'rail',part:41,size:[1000,'h',20],at:[0,0,0],density:2700},
 {name:'probe',part:7,radius:5,at:[0,13,-50],density:1000}
]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'simplySupported',
 forceN:4,youngGPa:200,deform:true}
const joints=[{part:'probe',drive:'p',shift:[0,0,100]}]
const motionCheck={pairs:[{a:'probe',b:'rail'}],samples:2,min:2,sweep:true}
const options={design,bending,joints,motionCheck,detail:'full'}
const compare={param:'h',values:[14,8,12,10,16,18],check:'sweep',maxDeflectionMm:.3}
const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const single=h=>design3d({...options,design:{...design,params:{h}}})
const saved=structuredClone({options,compare})
const statuses=['belowMinimum','clear','clear','clear','touching','interference']
const independent=compare.values.map((h,i)=>{
 const result=single(h)
 assert(result.pass)
 const {motionCheck:m}=result
 assert.equal(m.status,'sampledClear')
 assert.equal(m.sweep.status,statuses[i])
 near(m.sweep.minimum.p,.4)
 near(m.sweep.minimum.gap,8-h/2)
 // I = 20*h³/12 mm⁴. A 4 N midpoint load gives 250/h³ mm deflection.
 near(result.bending.maxDeflectionMm,250/h**3)
 near(result.bending.maxStressMPa,300/h**2)
 near(result.bending.massKg,.054*h)
 return result
})

// An unsorted list makes the first feasible entry heavier than the winner.
const preview=design3d({...options,compare})
const applied=design3d({...options,compare:{...compare,apply:true}})
for(const result of [preview,applied]){
 const {rows,lightest}=result.compare
 assert.equal(lightest,10)
 assert.deepEqual(rows.map(row=>row.value),compare.values)
 for(const [i,row] of rows.entries()){
  const {bending:b,motionCheck:m}=independent[i]
  for(const key of ['massKg','totalForceN','maxStressMPa','maxDeflectionMm'])
   near(row[key],b[key])
  near(row.checkValue,m.sweep.minimum.gap)
  const failed=row.value===8?['maxDeflectionMm']:m.sweep.status==='clear'?[]:['sweep']
  assert.deepEqual(row.failed,failed)
  assert.equal(row.status,failed.length?'outsideLimits':'withinLimits')
 }
}
for(const [result,h] of [[preview,12],[applied,10]]){
 const expected=independent[compare.values.indexOf(h)]
 assert(result.pass)
 assert.equal(result.params.h,h)
 assert.equal(result.parts[0].size[1],h)
 assert.equal(result.source.design.params.h,h)
 assert.equal(result.deformedSource.design.params.h,h)
 for(const key of ['parts','source','deformedSource','bending','motionCheck','set'])
  assert.deepEqual(result[key],expected[key],key)
}

// Resolve the chosen source after JSON. Only the rail should bend. All
// material labels and the probe's surface must match the selected rest pose.
const target=JSON.parse(JSON.stringify(applied.deformedSource))
const rest=designCloud(applied.source,100),bent=designCloud(target,100)
assert.deepEqual(bent,designCloud(single(10).deformedSource,100))
let moved=0,still=0
for(let i=0;i<rest.length;i+=12){
 const id=rest[i+11]
 assert.equal(bent[i+11],id)
 if(id===7){
  assert.deepEqual(bent.slice(i,i+12),rest.slice(i,i+12))
  still++
 }else{
  assert.equal(id,41)
  if(bent[i+1]>rest[i+1])moved++
 }
}
assert(moved>0&&still>0)

// A measured gap on one pair cannot approve an unresolved second pair.
// Both checks use the same straight probe motion.
const sleeve={name:'sleeve',part:9,at:[200,80,0],height:20,radius:8,density:500}
const unknown={...options,design:{...design,parts:[...design.parts,sleeve]},
 motionCheck:{...motionCheck,pairs:[...motionCheck.pairs,{a:'probe',b:'sleeve'}]}}
assert.equal(design3d(unknown).motionCheck.sweep.status,'unresolved')
const none=design3d({...unknown,compare:{...compare,values:[10,12]}})
assert.equal(none.compare.lightest,null)
for(const row of none.compare.rows){
 assert.notEqual(row.status,'withinLimits')
 assert(row.failed.includes('sweep'))
}
assert.deepEqual({options,compare},saved)
console.log('design_3d compare motion OK · 10 mm rail, 0.54 kg, 0.25 mm deflection, 3 mm gap and selected deformation')
