import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
function interval(xs,a,b){
 assert.equal(xs.length,2)
 near(xs[0],a)
 near(xs[1],b)
}
const thermal={deltaK:[-20,80],shaftPPM:23,holePPM:12}
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:.1,minOverlap:5}
const design={unit:'mm',params:{r:4.7},tolerance:0,parts:[
 {name:'pin',at:[.1,0,0],height:8,radius:'r'},
 {name:'bush',at:[0,0,0],height:12,radius:8,innerRadius:5}]}
function run(t,limits={},options=fit,args={}){
 const check={kind:'bore',a:'pin',b:'bush',...limits,fit:{...options,thermal:t}}
 return design3d({design:{...design,checks:[check]},...args})
}
const base=run(undefined).checks[0]
assert(!('thermal' in base.fit))
const limits={min:.128,max:.2505}
const original=structuredClone(thermal)
const scene=run(thermal,limits)
const c=scene.checks[0],q=c.fit.thermal
assert.deepEqual(thermal,original)
assert.equal(scene.pass,false)
assert(!scene.source)
assert.deepEqual(q.criticalK,[80,-20])
assert.deepEqual(q.reference,base.fit.diametral)
assert.deepEqual(c.fit.overlap,base.fit.overlap)
assert.equal(c.nominal,base.nominal)
near(c.value,.126096)
interval(c.fit.radial,.126096,.250955)
interval(q.radialWindowK,-.0005/.00004775,.002/.0000488)
assert.equal(run(thermal,{min:.14}).checks[0].fit.thermal.radialWindowK,null)
assert.equal(run(thermal,{max:.249,min:.13}).checks[0].fit.thermal.radialWindowK,null)
assert.match(run(thermal,{max:.2505}).checks[0].reason,/above maximum/)

// Enumerate common temperatures and independent diameter corners. At
// every temperature in the radial window both limits must hold.
for(const [shaftPPM,holePPM] of [[23,12],[12,23],[0,0],[11,11],[-1,10],[13,12]]){
 const row=run({...thermal,shaftPPM,holePPM},limits).checks[0]
 const window=row.fit.thermal.radialWindowK
 let low=Infinity,high=-Infinity
 for(let d=-20;d<=80;d++){
   const gaps=[]
   for(const a of fit.shaft)for(const b of fit.hole){
     const dia=(10+b)*(1+holePPM*d/1e6)-(9.4+a)*(1+shaftPPM*d/1e6)
     for(const offset of [.07,.13])gaps.push(dia/2-offset)
   }
   const lo=Math.min(...gaps),hi=Math.max(...gaps)
   low=Math.min(low,lo);high=Math.max(high,hi)
   assert.equal(Boolean(window&&window[0]<=d&&window[1]>=d),lo>=limits.min&&hi<=limits.max)
 }
 interval(row.fit.radial,low,high)
}
const equal=run({...thermal,shaftPPM:12}).checks[0]
near(equal.fit.diametral[0],.52*(1-20*12e-6))
near(equal.fit.diametral[1],.64*(1+80*12e-6))
const fixed=run({...thermal,deltaK:[40,40]}).checks[0]
interval(fixed.fit.thermal.radialWindowK,40,40)
interval(fixed.fit.radial,.13-.0000488*40,.25-.00004775*40)
const zero={deltaK:[10,90],shaftPPM:0,holePPM:0}
assert.deepEqual(run(zero).checks[0].fit.thermal.criticalK,[10,10])
assert.deepEqual(run(zero).checks[0].fit.radial,base.fit.radial)
assert.equal(run(zero,{max:.24}).checks[0].fit.thermal.radialWindowK,null)
// Opposite signs of the two slopes put both extremes at the hot end.
assert.deepEqual(run({...thermal,shaftPPM:12.75}).checks[0].fit.thermal.criticalK,[80,80])
const short=run(thermal,{}, {...fit,minOverlap:9}).checks[0]
assert.equal(short.pass,false)
assert.deepEqual(short.fit.thermal.radialWindowK,thermal.deltaK)

// During the lateral movement the radial lower limit loses .001 mm.
// The upper limit is attained at rest. The temperature is shared by
// both parts at all poses, so their two ranges must be intersected.
const motion={joints:[{part:'pin',shift:[.001,0,0]}],motionCheck:{insertion:0,samples:2}}
const insertion=run(thermal,limits,fit,motion).motionCheck.insertion
interval(insertion.radialWindowK,-.0005/.00004775,.001/.0000488)
assert.equal(insertion.minimum.deltaK,80)
assert.equal(insertion.maximum.deltaK,-20)
assert(!('deltaK' in insertion.nominalMinimum))
assert.equal(run(thermal,{min:.15},fit,motion).motionCheck.insertion.radialWindowK,null)
const tune={param:'r',range:[4.4,4.8],check:0,target:.13,epsilon:1e-12}
const sized=run(thermal,{min:.12999},fit,{tune})
assert(sized.tune.reached&&sized.pass)
near(sized.source.design.params.r,((9.96*(1+12*80e-6)-.52)/(1+23*80e-6)-.04)/2)
for(const bad of [false,null,[],{}, {...thermal,other:0},{...thermal,shaftPPM:undefined},
 {...thermal,holePPM:'unknown'}, {...thermal,shaftPPM:Infinity},
 {...thermal,deltaK:[1]}, {...thermal,deltaK:[0,-1]}, {...thermal,deltaK:[0,null]},
 {...thermal,shaftPPM:50000},{...thermal,holePPM:-12500}]){
 assert.throws(()=>run(bad),/design_3d/)
}
console.log('Thermal bore OK · common temperatures, radial windows, limits, tuning and validation')
