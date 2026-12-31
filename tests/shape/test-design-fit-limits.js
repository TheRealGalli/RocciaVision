// All dimensions in mm. The independent limits below use actual diameters
// at the two opposite tolerance corners, not a rescaled nominal clearance.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
function interval(actual,lo,hi){
 assert.equal(actual.length,2)
 near(actual[0],lo)
 near(actual[1],hi)
}
const angle=Math.atan2(3,4)*180/Math.PI
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:.1,minOverlap:5}
function model({offset=6,turn=180,inner=0,limits={min:.15},budget=fit}={}){
 // Sleeve axis (0,.8,.6). A transverse displacement (.06,-.048,.064)
 // has length .1 and zero projection on the sleeve axis.
 const at=[.06,.8*offset-.048,.6*offset+.064]
 return {unit:'mm',params:{r:4.7},parts:[
   {name:'sleeve',at:[0,0,0],height:10,radius:7,innerRadius:5,rotate:[angle,0,0]},
   {name:'pin',at,height:14,radius:'r',innerRadius:inner,rotate:[angle+turn,0,0]}],
   checks:[{kind:'bore',a:'pin',b:'sleeve',...limits,...(budget?{fit:budget}:{})}]}
}
const run=opts=>design3d({design:model(opts)}).checks[0]
const nominal=run({budget:null})
near(nominal.value,.2)
assert(nominal.pass)

// Diameters 9.96 - 9.44 and 10.02 - 9.38. The minimum-side radial
// clearance loses .13 at one extreme and .07 at the other. The sleeve
// spans [-5,5], the pin [-1,13] before axial uncertainty.
for(const opts of [{},{turn:0},{inner:2},{offset:-6}]){
 const c=run(opts)
 near(c.eccentricity,.1)
 near(c.overlap,6)
 near(c.nominal,.2)
 near(c.value,.13)
 interval(c.fit.diametral,.52,.64)
 interval(c.fit.radial,.13,.25)
 interval(c.fit.overlap,5.9,6.1)
 assert.equal(c.pass,false)
}
const exact={min:.13,max:.25}
assert(run({limits:exact,budget:{...fit,minOverlap:5.9}}).pass)
assert.equal(run({limits:{min:.13,max:.249}}).pass,false)
assert.equal(run({limits:exact,budget:{...fit,minOverlap:5.901}}).pass,false)

// Missing fields default to zero. A fully enclosed sleeve cannot gain
// insertion beyond its own length, nor can eccentricity become negative.
const zero=run({budget:{}})
near(zero.value,nominal.value)
interval(zero.fit.diametral,.6,.6)
interval(zero.fit.radial,.2,.2)
interval(zero.fit.overlap,6,6)
const enclosed=run({offset:0,budget:{radial:.15,axial:.1}})
interval(enclosed.fit.overlap,10,10)
interval(enclosed.fit.radial,.05,.3)

// Positive nominal engagement can disappear even without minOverlap.
const almost=run({offset:11.95,budget:null})
near(almost.overlap,.05)
assert(almost.pass)
const uncertain=run({offset:11.95,budget:{axial:.1}})
assert.equal(uncertain.pass,false)
assert.equal(uncertain.value,null)
interval(uncertain.fit.overlap,0,.15)
const clear=run({offset:13,budget:{}})
assert.equal(clear.pass,false)
interval(clear.fit.overlap,0,0)
const tilted=run({turn:181})
assert.equal(tilted.pass,false)
assert.equal(tilted.value,null)
// At the limiting diameters neither the hollow pin nor sleeve may lose
// its entire wall, even if the nominal component alone is well formed.
assert.throws(()=>run({inner:4.69}),/shaft.*wall/)
assert.throws(()=>run({budget:{hole:[0,4]}}),/hole.*wall/)

// Both solutions are exact bisection points. The diameter errors cost
// .04 radially and the position budget costs .03 more.
const tune={param:'r',range:[4.61,4.89],check:0,target:.15}
for(const [budget,radius] of [[null,4.75],[fit,4.68]]){
 const report=design3d({design:model({budget}),tune})
 assert(report.pass&&report.tune.reached)
 near(report.params.r,radius)
 near(report.checks[0].value,.15)
}

// Axis (0,-1/2,sqrt(3)/2). At 11.9 + .1 the ends only touch.
function edge(insertion){
 const design=model({budget:{axial:.1}})
 const h=(11.9-insertion)/2
 design.parts[0].rotate=[120,0,0]
 design.parts[1].rotate=[300,0,0]
 design.parts[1].at=[.1,-h,h*Math.sqrt(3)]
 return design3d({design}).checks[0]
}
const positive=edge(1e-8),tangent=edge(0)
assert(positive.pass)
near(positive.fit.overlap[0],1e-8)
assert.equal(edge(-1e-8).pass,false)
assert.equal(tangent.pass,false,'tangency does not guarantee positive insertion')
assert.equal(tangent.value,null)
assert.equal(tangent.fit.overlap[0],0)
console.log('✓ Bore limits, reversed axes, hollow pin, loss of engagement and worst-case tuning')
