import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:1,minOverlap:8}
const bore={kind:'bore',a:'pin',b:'sleeve',fit,min:.2}
const pin={name:'pin',at:[.1,0,0],height:8,radius:'r'}
const sleeve={name:'sleeve',at:[0,0,0],height:12,radius:7,innerRadius:5}
const design={unit:'mm',params:{r:4.5},parts:[pin,sleeve],checks:[bore]}
const joints=[{part:'pin',shift:[.4,20,0]}]
const motionCheck={insertion:0,samples:2}
const base={design,joints,motionCheck}
const original=structuredClone(base)
const tune={param:'r',range:[4.2,4.6],target:.2,check:'insertion',epsilon:1e-11}
const result=design3d(base)
assert(result.pass&&result.source&&result.set)
const q=result.motionCheck.insertion
assert.equal(q.status,'belowMinimum')
assert(!q.nominalInterference)
assert.deepEqual(q.possible,[[0,.55]])
assert.deepEqual(q.nominal,[[0,.5]])
assert.deepEqual(q.guaranteed,[[0,.45]])
near(q.minimum.gap,.11)
near(q.nominalMinimum.gap,.2)
near(q.maximum.gap,.45)
assert.deepEqual(q.peakOverlap,{value:8,p:0})
const end=design3d({...base,tune})
assert(end.tune.reached&&end.pass)
assert.equal(end.motionCheck.insertion.status,'clear')
near(end.tune.value,4.41)
near(end.source.design.params.r,4.41)
near(end.motionCheck.insertion.minimum.gap,.2)
assert.deepEqual(base,original)
const explode={steps:[{parts:['sleeve'],axis:'x',travel:-.22},{parts:['pin'],axis:'y',travel:20}]}
const fixed=design3d({design,motionCheck,explode,tune})
near(fixed.tune.value,4.41)
assert.equal(fixed.motionCheck.insertion.status,'clear')
assert.throws(()=>design3d({design,motionCheck,explode:{...explode,order:'auto'},tune}),/fixed order/)
assert.throws(()=>design3d({...base,tune:{...tune,target:-1}}),/nonnegative/)
const run=(at,shift,limits=fit,changes={})=>design3d({...base,
 design:{...design,parts:[{...pin,at,...changes},sleeve],checks:[{...bore,fit:limits}]},
 joints:[{part:'pin',shift}],detail:'summary'}).motionCheck.insertion
// The entire stroke is beyond the end face, including axial tolerance.
const far=run([0,11,0],[1,0,0])
assert.equal(far.status,'noOverlap')
assert.deepEqual(far.possible,[])
assert.equal(far.minimum,null)
assert.equal(far.maximum,null)
const maybe=run([0,10,0],[0,2,0])
assert.deepEqual(maybe.possible,[[0,.5]])
assert.deepEqual(maybe.nominal,[])
assert.deepEqual(maybe.guaranteed,[])
assert.equal(maybe.nominalMinimum,null)
assert.equal(maybe.status,'insufficientOverlap')
assert.deepEqual(maybe.peakOverlap,{value:0,p:0})
// Full overlap and maximum radial clearance each have a flat top.
const flat=run([-.4,-20,0],[.8,40,0],{radial:.1,axial:.5})
near(flat.peakOverlap.p,18.5/40)
near(flat.peakOverlap.value,8)
near(flat.maximum.gap,.5)
near(flat.maximum.p,.375)
// Failing to enter the bore need not imply hitting a wall. A lateral
// crossing, though, can hit both sides between two clear endpoints.
assert(!run([-20,0,0],[0,1,0]).nominalInterference)
assert(run([-20,0,0],[40,0,0]).nominalInterference)
assert(!run([.5,0,0],[0,1,0]).nominalInterference)
assert(!run([0,10,0],[10,0,0]).nominalInterference)
assert(run([.51,0,0],[0,1,0]).nominalInterference)
assert(!run([0,0,0],[0,1,0],{}, {radius:9,innerRadius:8}).nominalInterference)
assert.equal(run([0,0,0],[0,1,0],fit,{rotate:[1,0,0]}).reason,'axesNotParallel')
for(const joint of [{drive:'p*p'},{rotate:[0,5,0]}]){
 const arg={...base,joints:[{...joints[0],...joint}]}
 assert.equal(design3d(arg).motionCheck.insertion.reason,'unsupportedMotion')
 assert.throws(()=>design3d({...arg,tune}),/supported motion/)
}
for(const insertion of [-1,.5,'0',1,null,true])assert.throws(
 ()=>design3d({...base,motionCheck:{insertion}}),/insertion/)
assert.throws(()=>design3d({...base,design:{...design,checks:[{...bore,fit:undefined}]}}),/requires bore.fit/)
assert.throws(()=>design3d({...base,design:{...design,checks:[{...bore,min:-1}]}}),/nonnegative bore/)
console.log('Insertion OK · endpoint limits, uncertain engagement, wall crossing, flat extrema and inverse dimension')
