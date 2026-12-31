import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
function slide(unit='mm',s=1){
 return {design:{unit,audit:true,parts:[
  {name:'base',at:[0,50*s,0],size:[200*s,100*s,200*s],density:1000},
  {name:'arm',at:[0,112.5*s,0],size:[800*s,25*s,200*s],density:1000}]},
  joints:[{part:'arm',shift:[400*s,0,0]}],motionBalance:true,balance:true,detail:'full'}
}
// The sliding arm and the base each weigh 4 kg. The centre moves through
// half the arm travel. A static audit says nothing about the moving parts.
for(const [unit,s] of [['mm',1],['cm',.1],['m',.001]]){
 const args=slide(unit,s),copy=structuredClone(args)
 const report=design3d(args),m=report.motionBalance
 assert.deepEqual(args,copy)
 assert.equal(report.pass,true)
 assert.equal(report.balance.status,'inside')
 assert.equal(report.massProperties.overlapCheck,'passedWithinTolerance')
 near(report.massProperties.mass,8)
 assert.equal(m.overlapCheck,'notChecked')
 assert.equal(m.unit,unit)
 assert.equal(m.status,'outside')
 assert.equal(m.continuous,false)
 assert.deepEqual(m.progress,[0,.25,.5,.75,1])
 assert.deepEqual(m.counts,{inside:2,edge:1,outside:2,unresolved:0})
 assert.deepEqual(m.unresolved,[])
 assert.equal(m.firstSampledOutside.p,.75)
 near(m.firstSampledOutside.margin,-50*s)
 assert.equal(m.minimumObserved.p,1)
 near(m.minimumObserved.margin,-100*s)
 for(const row of m.observations){
  near(row.margin,(100-200*row.p)*s)
  near(row.projection[0],200*row.p*s)
  near(row.centerHeight,81.25*s)
  assert.equal(row.contactCount,1)
  assert.equal(row.tip.pivot.length,3)
 }
 const summary=design3d({...args,detail:'summary'}).motionBalance
 const {observations,...expected}=m
 assert.deepEqual(summary,expected)
}

const args=slide()
const back={...args,joints:[{...args.joints[0],drive:'4*p*(1-p)'}]}
const sparse=design3d({...back,motionBalance:{samples:2}}).motionBalance
assert.equal(sparse.status,'inside')
assert.equal(sparse.firstSampledOutside,null)
const across=design3d({...back,motionBalance:{progress:[0,.5,1]},
 motionCheck:{pairs:[{a:'base',b:'arm'}],samples:2}})
assert.equal(across.motionBalance.firstSampledOutside.p,.5)
assert.equal(across.motionBalance.minimumObserved.p,.5)
assert.equal(across.motionCheck.progress.length,2)
assert.equal(across.balance.status,'inside')
const edge=design3d({...args,joints:[{part:'arm',shift:[200,0,0]}]}).motionBalance
assert.equal(edge.status,'edge')
assert.equal(edge.firstSampledOutside,null)

// A raised hinge swings the arm from vertical to horizontal. The equal
// masses put the projected centre at 1.5 sin(theta) from the foot centre.
const hinge=design3d({design:{unit:'m',parts:[
 {name:'base',at:[0,.5,0],size:[2,1,2],density:1},
 {name:'arm',at:[0,4.5,0],size:[.5,6,.5],density:8/3}]},
 joints:[{part:'arm',pivot:'arm.bottom',rotate:[0,0,-90]}],
 motionBalance:true}).motionBalance
assert.equal(hinge.firstSampledOutside.p,.5)
near(hinge.minimumObserved.margin,-.5)
for(const row of hinge.observations){
 const t=row.p*Math.PI/2
 near(row.margin,1-1.5*Math.sin(t))
 near(row.centerHeight,1+1.5*Math.cos(t))
 assert.equal(row.contactCount,1)
}

// Rotate the floor contact itself. Its half-width along Z grows from
// 0.5 m to 1 m. The projected mass centre remains at Z = 0.75 m.
const foot={name:'foot',size:[2,1,1],at:[0,.5,0],density:1}
const load={name:'load',size:[1,1,1],at:[0,1.5,1.5],density:2}
const turn={design:{unit:'m',parts:[foot,load]},joints:[{part:'foot',rotate:[0,90,0]}],
 motionBalance:{samples:2}}
const rotation=design3d(turn).motionBalance
near(rotation.observations[0].margin,-.25)
near(rotation.observations[1].margin,.25)
assert.equal(rotation.firstSampledOutside.p,0)
// Inheriting the rotation and translation leaves the relative geometry fixed.
const together=design3d({...turn,joints:[{...turn.joints[0],shift:[5,0,2]},
 {part:'load',parent:'foot',shift:[0,0,0]}],motionBalance:true}).motionBalance
for(const row of together.observations)near(row.margin,-.25)
near(together.observations.at(-1).projection[0],5.75)
near(together.observations.at(-1).projection[1],2)

// No projection on a substitute support plane when the whole foot lifts.
// A known outside sample remains visible beside unresolved positions.
const lift={...turn,joints:[{part:'foot',shift:[0,1,0]}]}
const mixed=design3d(lift).motionBalance
assert.equal(mixed.status,'outside')
assert.deepEqual(mixed.unresolved,[{reason:'noContact',progress:[1]}])
assert.equal(mixed.observations[1].margin,null)
assert.equal(mixed.minimumObserved.p,0)
const solo={...lift,design:{unit:'m',parts:[foot]}}
const airborne=design3d(solo).motionBalance
assert.equal(airborne.status,'unresolved')
assert.equal(airborne.minimumObserved.status,'inside')
assert.equal(airborne.firstSampledOutside,null)
const down=design3d({...solo,joints:[{part:'foot',shift:[0,-.2,0]}],detail:'full'}).motionBalance
assert.equal(down.observations[1].issues[0].reason,'belowPlane')
const raised=design3d({...solo,design:{...solo.design,params:{alt:3},parts:[{...foot,at:[0,3.5,0]}]},
 balance:{floor:'alt',tolerance:.01},joints:[{part:'foot',shift:[0,.005,0]}]}).motionBalance
assert.equal(raised.status,'inside')
assert.equal(raised.floor,3)
assert.equal(raised.tolerance,.01)
const override=design3d({...solo,balance:{floor:-2},motionBalance:{floor:0,samples:2}}).motionBalance
assert.equal(override.floor,0)
for(const [design,reason] of [
 [{...turn.design,parts:[foot,{...load,density:undefined}]},'missingDensity'],
 [{...turn.design,parts:[{...foot,at:[null,.5,0]}]},'unresolvedPlacement'],
 [{...turn.design,parts:[foot,{...load,at:[0,.5,0]}],audit:true},'rejectedDesign']
]){
 const result=design3d({...turn,design,detail:'summary'}).motionBalance
 assert.equal(result.status,'unresolved')
 assert.equal(result.minimumObserved,null)
 assert.equal(result.firstSampledOutside,null)
 assert.equal(result.counts.unresolved,2)
 assert.deepEqual(result.unresolved,[{reason,progress:[0,1]}])
}
assert.equal(design3d({...args,motionBalance:false}).motionBalance,undefined)
assert.throws(()=>design3d({...args,joints:undefined}),/needs joints/)
assert.throws(()=>design3d({...args,joints:[{...args.joints[0],drive:'kick'}]}),/unknown parameter/)
for(const motionBalance of [null,1,{samples:18},{samples:1},{progress:[0,.2,.2,1]},
 {progress:[0,1],samples:2},{floor:'unknown'},{tolerance:-1},{adaptive:true}])
 assert.throws(()=>design3d({...args,motionBalance}),/motionBalance/)
console.log('design_3d motion balance OK · SI, moving supports, rigid hierarchy, partial and unresolved poses')
