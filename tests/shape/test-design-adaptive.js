import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const pairs=[{a:'tip',b:'pin'}]
function slide(y,options={},drive='p'){
 const design={unit:'mm',parts:[
  {name:'tip',at:[0,y,0],radius:.01},{name:'pin',at:[3.7,0,0],radius:.01}]}
 return design3d({design,joints:[{part:'tip',shift:[10,0,0],drive}],
  motionCheck:{pairs,adaptive:true,...options},detail:'full'}).motionCheck
}
function partition(result){
 const {separated,unresolved,evaluated}=result.adaptive
 assert.equal(evaluated,result.progress.length)
 assert.deepEqual([...separated,...unresolved].sort((a,b)=>a.from-b.from).map(q=>[q.from,q.to]),result.unsampled)
 assert.equal(result.adaptive.allSeparated,unresolved.length===0)
 assert.equal(result.continuous,false)
 assert.equal(result.pairs[0].observations.length,evaluated)
}

// The exact intersection interval of the two spheres is [.368,.372].
// Nine uniform positions miss the entire crossing.
const fixed=slide(0,{adaptive:false})
assert.equal(fixed.status,'sampledClear')
assert.equal(fixed.progress.length,9)
assert.equal(fixed.adaptive,undefined)
const hit=slide(0)
partition(hit)
assert.equal(hit.status,'interference')
assert(hit.firstSampledContact.p>=.368&&hit.firstSampledContact.p<=.372)
assert(hit.adaptive.unresolved.length>0)
assert.equal(hit.adaptive.pairs[0].speed,10)
assert.equal(hit.adaptive.evaluated,17)
assert.deepEqual(hit.endpoints,['sampledClear','sampledClear'])
for(const {from,to,lower} of hit.adaptive.separated){
 const closest=Math.min(to,Math.max(from,.37))
 assert(lower>0&&lower<=Math.abs(10*closest-3.7)-.02+1e-14)
}
const far=slide(20)
partition(far)
assert.equal(far.adaptive.allSeparated,true)
assert.equal(far.adaptive.evaluated,2)
assert.equal(far.adaptive.budgetReached,false)
assert(far.adaptive.separated[0].lower>0)
const short=slide(0,{adaptive:{budget:4}})
assert.equal(short.status,'uncertain')
assert.equal(short.firstSampledContact,null)
assert.equal(short.adaptive.budgetReached,true)
assert(short.adaptive.unresolved.some(s=>s.from<.37&&s.to>.37))
const requested=slide(0,{progress:[0,.37,1],adaptive:{budget:3}})
assert.deepEqual(requested.progress,[0,.37,1])
assert.equal(requested.firstSampledContact.p,.37)
assert.equal(requested.status,'interference')
assert.equal(slide(.025,{min:.01}).status,'belowMinimum')
assert.equal(slide(.025,{tolerance:.01}).status,'touching')
const backwards=slide(0,{},'1-p')
assert.equal(backwards.status,'interference')
assert(backwards.firstSampledContact.p>=.628&&backwards.firstSampledContact.p<=.632)
const eased=slide(0,{},'smooth(0,1,p)')
assert.equal(eased.adaptive.pairs[0].speed,15)
assert.equal(eased.status,'interference')

// Discontinuities and arbitrary formulas cannot borrow a linear speed
// bound, even if they look stationary at every observed position.
const jump=slide(20,{adaptive:{budget:5}},'p<.51?0:1')
partition(jump)
assert.equal(jump.status,'uncertain')
assert.equal(jump.adaptive.separated.length,0)
assert(jump.adaptive.unresolved.every(s=>s.reason==='unsupportedDrive'))
assert.equal(jump.adaptive.pairs[0].joint,'tip')
assert.equal(slide(20,{adaptive:{budget:2}},'p+sin(tau*p)').adaptive.allSeparated,false)

// A 2 mm panel rotating about its left edge passes through a tiny stop
// at 28.125 degrees. Its nearest face stays opposite the stop throughout.
const angle=5*Math.PI/32
function swing(adaptive){
 return design3d({design:{unit:'m',parts:[
  {name:'tip',at:[1,1,0],size:[2,2,.002]},
  {name:'pin',at:[Math.cos(angle),1,-Math.sin(angle)],radius:.001}]},
  joints:[{part:'tip',pivot:'tip.left',rotate:[0,90,0]}],
  motionCheck:{pairs,adaptive},detail:'full'}).motionCheck
}
assert.equal(swing(false).status,'sampledClear')
const panel=swing(true)
partition(panel)
assert.equal(panel.status,'interference')
assert.equal(panel.firstSampledContact.p,5/16)
assert(Math.abs(panel.firstSampledContact.gap+.002)<1e-14)
for(const {from,to,lower} of panel.adaptive.separated){
 const closest=Math.min(to,Math.max(from,5/16))
 assert(lower>0&&lower<=Math.abs(Math.sin(closest*Math.PI/2-angle))-.002+1e-14)
}

// The child's rotation is inherited from a parent with a different pivot.
// The pin is reached at p=3/8, not at either endpoint or the midpoint.
const theta=Math.PI*3/16
const design={unit:'m',parts:[
 {name:'base',at:[0,0,0],size:[1,1,1]},
 {name:'tip',at:[3,0,0],radius:.01},
 {name:'pin',at:[3*Math.cos(theta),0,-3*Math.sin(theta)],radius:.01}]}
const joints=[{part:'base',rotate:[0,90,0]},{part:'tip',parent:'base',rotate:[0,0,90]}]
const rotated=design3d({design,joints,motionCheck:{pairs,adaptive:{budget:11}}}).motionCheck
assert.equal(rotated.status,'interference')
assert(rotated.pairs[0].contactAt.includes(.375))
assert(rotated.adaptive.pairs[0].speed>=3*Math.PI/2)
const farChild=structuredClone(design)
farChild.parts[2].at=[30,0,0]
const shifted=design3d({design:farChild,joints:[joints[0],{...joints[1],shift:[2,0,0]}],
 motionCheck:{pairs,adaptive:true}}).motionCheck
assert(shifted.adaptive.pairs[0].speed>=2+5*Math.PI/2)
assert.equal(shifted.adaptive.evaluated,2)

// Both tips move. The relative bound must include both translations.
const opposed=design3d({design:{unit:'m',parts:design.parts.slice(1).map((part,i)=>({...part,at:[i*2,0,0]}))},
 joints:[{part:'tip',shift:[1.2,0,0]},{part:'pin',shift:[-1.2,0,0]}],
 motionCheck:{pairs,adaptive:true}}).motionCheck
assert.equal(opposed.adaptive.pairs[0].speed,2.4)
assert.equal(opposed.status,'interference')
for(const adaptive of [1,null,{budget:1},{budget:34},{budget:2.5},{extra:1}])
 assert.throws(()=>slide(0,{adaptive}),/adaptive/)
assert.throws(()=>slide(0,{samples:4,adaptive:{budget:3}}),/adaptive/)

// A near collision should not force repeated evaluations of a distant pair.
const multi=design3d({design:{unit:'mm',parts:[
 {name:'tip',at:[0,0,0],radius:.01},{name:'pin',at:[3.7,0,0],radius:.01},
 {name:'far',at:[5,30,0],radius:1}]},
 joints:[{part:'tip',shift:[10,0,0]}],
 motionCheck:{pairs:[...pairs,{a:'tip',b:'far'}],adaptive:true},detail:'full'}).motionCheck
assert.equal(multi.status,'interference')
assert.equal(multi.adaptive.pairs[1].evaluated,2)
assert.equal(multi.adaptive.pairs[1].allSeparated,true)
assert.equal(multi.adaptive.pairs[0].allSeparated,false)
assert.equal(multi.adaptive.pairTests,19)
assert.equal(multi.pairs[1].observations[1].method,'interval-bound')
assert.equal(multi.pairs[1].observations[1].gap,null)
assert(multi.pairs[1].observations[1].lower>0)
assert.equal(multi.pairs[1].minimumObserved.p,0)
console.log('design_3d adaptive OK · narrow crossing, separated bounds, short budget, reverse, easing and hierarchy')
