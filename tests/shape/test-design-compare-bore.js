import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' != '+y)
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:.1,minOverlap:9.9}
const bore={kind:'bore',a:'pin',b:'tube',fit,min:.1,max:1}
const design={unit:'mm',params:{r:8.5},parts:[
 {name:'tube',at:[0,0,0],height:500,radius:10,innerRadius:'r',density:7800},
 {name:'pin',at:[.1,250,0],height:20,radius:8,density:7800}
],checks:[bore]}
const bending={part:'tube',axis:'y',loadAxis:'x',support:'cantilever',forceN:10,youngGPa:200}
const values=[8.95,8.35,8.65,8.25,8.8,9.1,8.5]
const compare={param:'r',values,check:0,maxMassKg:.355,maxDeflectionMm:.63,maxStressMPa:17}
const original=structuredClone(design)
const result=design3d({design,bending,compare})
assert.deepEqual(result.compare.rows.map(row=>row.value),values)
assert.equal(result.source.design.params.r,8.5)
assert.equal(result.compare.lightest,8.65)

// Diameter corners: the smallest hole faces the largest shaft and
// .13 mm eccentricity. At the opposite corner eccentricity is .07 mm.
// Nominal clearance alone would wrongly admit both 8.25 and 9.10.
const expected=new Map([
 [8.25,['checks','maxMassKg']],[8.35,['maxMassKg']],[8.5,[]],[8.65,[]],
 [8.8,['maxDeflectionMm']],[8.95,['maxDeflectionMm','maxStressMPa']],
 [9.1,['checks','maxDeflectionMm','maxStressMPa']]
])
for(const row of result.compare.rows){
 const r=row.value,I=Math.PI*(20**4-(2*r)**4)/64 // mm⁴
 near(row.checkValue,(2*r-.04-16.04)/2-.13)
 near(row.totalForceN,10)
 near(row.massKg,Math.PI*(100-r*r)*500*7.8e-6) // tube only
 near(row.maxStressMPa,50000/I)
 near(row.maxDeflectionMm,10*500**3/(3*200000*I))
 const failed=expected.get(r)
 assert.deepEqual([...row.failed].sort(),failed)
 assert.equal(row.status,failed.length?'outsideLimits':'withinLimits')
}

// With only the mass ceiling, the lightest admissible tube is limited by
// the upper fit corner, not by the lower radial clearance shown in the row.
const loose={param:'r',values,check:0,maxMassKg:.355,apply:true}
const chosen=design3d({design,bending,compare:loose})
assert.equal(chosen.compare.lightest,8.95)
assert.equal(chosen.source.design.params.r,8.95)
near(chosen.checks[0].fit.radial[0],.78)
near(chosen.checks[0].fit.radial[1],.90)
near(chosen.checks[0].fit.overlap[0],9.9)

// check:0 selects the displayed measurement. A second geometric check
// and a stricter axial engagement must still exclude candidates.
const choose=checks=>design3d({design:{...design,checks},bending,compare:{...loose,apply:false}}).compare
assert.equal(choose([bore,{kind:'clearance',a:'pin',b:'tube',max:.6}]).lightest,8.65)
assert.equal(choose([{...bore,fit:{...fit,minOverlap:9.95}}]).lightest,null)
assert.deepEqual(design,original)
console.log('Tube comparison OK · radial limits, axial overlap, mass, deflection, stress and selection')
