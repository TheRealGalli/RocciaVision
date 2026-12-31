import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleMotion,motionRows,writeParticleMotion,motionPoint} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
const door={name:'door',at:[1,1,0],size:[2,2,.1]},stop={name:'stop',at:[1,1,-1],radius:.1}
const design={unit:'m',parts:[door,stop],audit:true}
const joints=[{part:'door',pivot:'door.left',rotate:[0,90,0]}]
const pairs=[{a:'door',b:'stop'}]
const motionCheck={pairs,samples:5}
const query={design,joints,motionCheck,detail:'full'},original=structuredClone(query)
const report=design3d(query),check=report.motionCheck
assert.deepEqual(query,original)
assert.equal(report.pass,true)
assert.deepEqual(report.source,{design})
assert.equal(check.continuous,false)
assert.equal(check.status,'interference')
assert.equal(check.interiorContact,true)
assert.deepEqual(check.endpoints,['sampledClear','sampledClear'])
assert.equal(check.firstSampledContact.p,.5)
near(check.firstSampledContact.gap,-.15)
assert.deepEqual(check.pairs[0].contactAt,[.5])
for(const i of [0,4])near(check.pairs[0].observations[i].gap,.85)
const sparse=design3d({...query,motionCheck:{pairs,samples:2}}).motionCheck
assert.equal(sparse.status,'sampledClear')
assert.equal(sparse.firstSampledContact,null)
assert.deepEqual(sparse.unsampled,[[0,1]])
const focused=design3d({...query,motionCheck:{pairs,progress:[0,.49,.5,.51,1]},detail:'summary'}).motionCheck
assert.equal(focused.firstSampledContact.p,.49)
assert.deepEqual(focused.unsampled,[[0,.49],[.49,.5],[.5,.51],[.51,1]])
assert.equal(focused.pairs,undefined)

// Translation through exact tangency. Distinguish a positive gap below the
// requested minimum from actual contact.
const slide=(y,min=0)=>design3d({
 design:{unit:'mm',params:{travel:10},parts:[
  {name:'a',at:[-5,y,0],radius:1},{name:'b',at:[0,0,0],radius:1}]},
 joints:[{part:'a',shift:['travel',0,0]}],
 motionCheck:{pairs:[{a:'a',b:'b'}],samples:3,min}}).motionCheck
assert.equal(slide(2).status,'touching')
assert.equal(slide(1.9).status,'interference')
assert.equal(slide(2.1).status,'sampledClear')
assert.equal(slide(2.1,.2).status,'belowMinimum')
assert.deepEqual(slide(2.1,.2).pairs[0].belowMinimumAt,[.5])
assert.equal(slide(2.1,.2).firstSampledContact,null)

// A skew cylinder cannot always be resolved analytically. An uncertain
// sample must not turn into either a confirmed hit or a clear interval.
const cylinder={...query,design:{unit:'m',parts:[
 {name:'door',at:[0,0,0],height:2,radius:1},
 {name:'stop',at:[0,0,0],size:[1,1,1]}]},
 joints:[{part:'door',rotate:[0,0,90]}],motionCheck:{pairs,samples:3}}
const uncertain=design3d(cylinder).motionCheck
assert.equal(uncertain.status,'interference')
assert.equal(uncertain.uncertainCount,1)
assert.deepEqual(uncertain.pairs[0].uncertainAt,[.5])
assert.equal(uncertain.pairs[0].observations[1].gap,null)
const skew=structuredClone(cylinder)
skew.design.parts[0].rotate=[0,0,10]
skew.joints[0].rotate=[0,0,20]
assert.equal(design3d(skew).motionCheck.status,'uncertain')
skew.design.parts[1].at=[0,0,5]
const bound=design3d(skew).motionCheck
assert.equal(bound.status,'sampledClear')
assert.equal(bound.pairs[0].hasBounds,true)
assert.equal(bound.boundCount,3)
assert.equal(bound.pairs[0].minimumObserved,undefined)

// Compare the nominal trajectory with the actual affine joint table on
// CPU. Both objects move. A child inherits a compound rotation and shift.
const chain=design3d({design:{unit:'cm',parts:[
 {name:'parent',at:[2,1,-3],size:[4,3,2]},
 {name:'child',at:[3,2,1],radius:.1},
 {name:'other',at:[-1,4,0],radius:.25}]},
 joints:[{part:'child',parent:'parent',pivot:'parent.top',rotate:[15,-30,45],shift:[.2,0,1]},
 {part:'other',shift:[4,0,2]},{part:'parent',pivot:'parent.left',rotate:[30,90,0],drive:'smooth(0,1,p)'}],
 motionCheck:{pairs:[{a:'child',b:'other'}],samples:5},detail:'full'})
const compiled=compileParticleMotion(chain.set.motion)
const rows=Array.from({length:motionRows(compiled.length)},()=>[0,0,0,0])
for(const {p,gap} of chain.motionCheck.pairs[0].observations){
 writeParticleMotion(rows,34,compiled,x=>typeof x==='number'?x:fn(x,['p'])(p))
 const center=i=>motionPoint(rows,i,chain.parts[i].pivot)
 const b=center(2)
 near(gap,Math.hypot(...center(1).map((v,i)=>v-b[i]))/chain.frame.scale-.35,1e-5)
}
const repeat={design:{unit:'m',parts:[
 {...door,repeat:2,at:[1,'1+3*i',0]},{...stop,repeat:2,at:[1,'1+3*i',-1]}]},
 joints:[{part:'door[*]',pivot:'door[*].left',rotate:[0,90,0]}],
 motionCheck:{pairs:[{a:'door[*]',b:'stop[*]'}],samples:3}}
const repeated=design3d(repeat).motionCheck
assert.equal(repeated.pairCount,2)
assert(repeated.pairs.every(p=>p.contactAt[0]===.5))
const floating=structuredClone(query)
floating.design.parts[0].at[1]=null
assert.equal(design3d(floating).motionCheck.status,'unresolved')
for(const bad of [{samples:1},{samples:34},{samples:2.5},{progress:[0,.5,.5,1]},
 {progress:[.1,1]},{samples:3,progress:[0,1]},{min:-1},{tolerance:-1},{pairs:[]},
 {pairs:[...pairs,{a:'stop',b:'door'}]},{pairs:[{a:'door',b:'bad'}]},{pairs:[{a:'door',b:'door'}]}])
 assert.throws(()=>design3d({...query,motionCheck:{pairs,...bad}}),/motionCheck/)
const excess=structuredClone(repeat)
for(const part of excess.design.parts)part.repeat=17
assert.throws(()=>design3d(excess),/1..16 pairs/)
assert.throws(()=>design3d({...query,joints:undefined}),/needs joints/)
assert.throws(()=>design3d({...query,joints:[{...joints[0],drive:'kick'}]}),/only p and constants/)
console.log('design_3d motion OK · sampled door, skipped intervals, uncertain cylinders, parent and child poses')
