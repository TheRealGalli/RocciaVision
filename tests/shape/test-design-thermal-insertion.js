import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:1,minOverlap:8}
const thermal={deltaK:[-20,80],shaftPPM:23,holePPM:12}
const parts=[
 {name:'pin',at:[.1,0,0],height:8,radius:'r'},
 {name:'sleeve',at:[0,0,0],height:12,radius:7,innerRadius:5}
]
const explode={assemble:true,steps:[
 {parts:['sleeve'],axis:'x',travel:-.13},
 {parts:['pin'],axis:'y',travel:20}
]}
function run(budget,tune){
 const checks=[{kind:'bore',a:'pin',b:'sleeve',min:.198,fit:budget}]
 const design={unit:'mm',params:{r:4.5},parts,checks}
 return design3d({design,explode,motionCheck:{insertion:0,samples:3},detail:'full',tune})
}

// During assembly the pin first descends from y=20 to y=0 while the
// axes are .23 mm apart. The sleeve then recentres to .10 mm offset.
// The two lengths sum to 20, and axial uncertainty moves entry by 1/40.
const plain=run(fit)
const hot=run({...fit,thermal})
const base=plain.motionCheck.insertion
const path=hot.motionCheck.insertion
assert.deepEqual(hot.explode.assemblyOrder,[1,0])
assert.deepEqual(hot.set.motion,plain.set.motion)
assert.deepEqual(hot.explode.steps,plain.explode.steps)
assert.deepEqual(hot.motionCheck.pairs,plain.motionCheck.pairs)
assert.ok(plain.pass&&hot.pass)
assert.equal(base.status,'clear')
assert.equal(path.status,'belowMinimum')
near(base.minimum.gap,.20)
near(base.maximum.gap,.45)
for(const field of ['possible','guaranteed','nominal','nominalMinimum','nominalInterference','peakOverlap'])
 assert.deepEqual(path[field],base[field])
for(const [field,start] of [['possible',.225],['nominal',.25],['guaranteed',.275]]){
 assert.equal(path[field].length,1)
 near(path[field][0][0],start)
 near(path[field][0][1],1)
}
near(path.peakOverlap.value,8)
near(path.peakOverlap.p,.475)
near(path.nominalMinimum.p,.25)
near(path.nominalMinimum.gap,.27)
assert.equal(path.nominalInterference,false)

// Expand the two actual diameters at the SAME temperature. Both gaps
// decrease with temperature, so the narrow corner is hot and the wide
// corner is cold. Neither axial overlap nor eccentricity changes.
const low=9.96*1.00096-9.04*1.00184
const high=10.02*.99976-8.98*.99954
const c=hot.checks[0],limits=c.fit
for(const key of ['nominal','overlap','eccentricity'])near(c[key],plain.checks[0][key])
assert.deepEqual(limits.overlap,plain.checks[0].fit.overlap)
assert.deepEqual(limits.thermal.criticalK,[80,-20])
assert.deepEqual(limits.thermal.deltaK,[-20,80])
assert.equal(limits.thermal.shaftPPM,23)
assert.equal(limits.thermal.holePPM,12)
near(limits.thermal.reference[0],.92)
near(limits.thermal.reference[1],1.04)
near(limits.diametral[0],low)
near(limits.diametral[1],high)
near(limits.radial[0],low/2-.13)
near(limits.radial[1],high/2-.07)
near(path.minimum.gap,low/2-.26)
near(path.maximum.gap,high/2-.07)
near(path.minimum.p,.225)
near(path.maximum.p,1)
assert.deepEqual([path.minimum.step,path.minimum.deltaK],[0,80])
assert.deepEqual([path.maximum.step,path.maximum.deltaK],[1,-20])

// Solve the hot entry equation for the nominal shaft radius. This target
// lies on the second bisection point, keeping the inverse test small.
const target=.2014732
const radius=((9.96*1.00096-2*(target+.26))/1.00184-.04)/2
const tuned=run({...fit,thermal},{param:'r',range:[4.49,4.51],check:'insertion',target,epsilon:1e-11})
assert.ok(tuned.pass&&tuned.tune.reached)
near(tuned.tune.value,radius)
near(tuned.source.design.params.r,radius)
const result=tuned.motionCheck.insertion
assert.equal(result.status,'clear')
near(result.minimum.gap,target)
near(result.minimum.p,.225)
assert.equal(result.minimum.deltaK,80)
near(result.nominalMinimum.gap,5-radius-.23)
