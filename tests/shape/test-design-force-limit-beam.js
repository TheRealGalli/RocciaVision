import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const rail={name:'rail',size:[1000,20,30],at:[0,0,0],rotate:[180,0,0],density:2500}
const design={unit:'mm',parts:[rail]}
const base={part:'rail',axis:'x',loadAxis:'y',support:'simplySupported',
 youngGPa:100,forceN:36,uniformNPerM:25.285,selfWeight:true,samples:5,deform:true}
const solve=options=>design3d({design,bending:{...base,...options},detail:'full'})

// Independent reference in N and mm. On the left half the unit-load
// moment is x/2. One Simpson panel exactly integrates the cubic M(x)x/2.
// The rectangle has I = 20000 mm^4 and section modulus 2000 mm^3.
function response(P,W,E){
 const M=x=>(P+W)*x/2-W*x*x/2000
 const integrand=x=>M(x)*x/2
 const integral=500*(integrand(0)+4*integrand(250)+integrand(500))/6
 return {stress:M(500)/2000,deflection:2*integral/(E*1000*20000)}
}
function check(limit,status,governing,stress,deflection,P){
 assert.equal(limit.status,status)
 assert.equal(limit.governing,governing)
 for(const [field,want] of [['byStressN',stress],['byDeflectionN',deflection]]){
  if(want===null)assert.equal(limit[field],null)
  else near(limit[field],want)
 }
 const total=Math.min(stress??Infinity,deflection??Infinity)
 if(total<0){
  assert.equal(limit.forceN,null)
  assert.equal(limit.marginN,null)
 }else{
  near(limit.forceN,total)
  near(limit.marginN,total-P)
 }
}

// 1.5 kg adds 14.715 N to the 25.285 N line load. The heavier
// alternative doubles only the self-weight, not the imposed load.
const variants=[{name:'soft',youngGPa:50,density:2500},{name:'heavy',youngGPa:40,density:5000}]
const criteria={maxStressMPa:8,maxDeflectionMm:.75}
const plain=solve({variants})
const result=solve({variants,forceLimit:criteria})
assert.ok(result.pass&&plain.pass)
assert.deepEqual(result.parts,plain.parts)
assert.deepEqual(result.source,plain.source)
assert.deepEqual(result.bending.profile,plain.bending.profile)
assert.ok(!('forceLimit' in plain.bending))
const [soft,heavy]=result.bending.variants
for(const [row,W,E,status,governing] of [
 [result.bending,40,100,'withinLimits','stress'],
 [soft,40,50,'aboveLimit','deflection'],
 [heavy,54.715,40,'distributedOverLimit','deflection']
]){
 const loaded=response(36,W,E),line=response(0,W,E),unit=response(1,0,E)
 near(row.totalForceN,36+W)
 near(row.maxStressMPa,loaded.stress)
 near(row.maxDeflectionMm,loaded.deflection)
 check(row.forceLimit,status,governing,(8-line.stress)/unit.stress,(.75-line.deflection)/unit.deflection,36)
}
near(result.bending.forceLimit.forceN,44)
near(result.bending.forceLimit.marginN,8)
near(soft.forceLimit.marginN,-25)
near(heavy.forceLimit.byDeflectionN,-5.396875)

// W = 48 N alone gives exactly 3 MPa and .3125 mm. At equality the
// permitted point force is zero, still distinct from an impossible load.
function lineCase(forceN,forceLimit){
 const report=solve({selfWeight:false,uniformNPerM:48,forceN,forceLimit})
 assert.ok(report.pass)
 return report.bending.forceLimit
}
const edge={maxStressMPa:3,maxDeflectionMm:.3125}
check(lineCase(0,edge),'withinLimits','both',0,0,0)
check(lineCase(1,edge),'aboveLimit','both',0,0,1)
check(lineCase(0,{maxStressMPa:2.75}),'distributedOverLimit','stress',-2,null,0)
check(lineCase(0,{maxDeflectionMm:.25}),'distributedOverLimit','deflection',null,-6,0)
check(lineCase(18,{maxStressMPa:5.25,maxDeflectionMm:.5}),'withinLimits','both',18,18,18)

// No imposed load. The member's weight alone uses the full allowance.
const gravityOnly=solve({uniformNPerM:0,forceN:0,
 forceLimit:{maxDeflectionMm:response(0,14.715,100).deflection}})
near(gravityOnly.bending.totalForceN,14.715)
check(gravityOnly.bending.forceLimit,'withinLimits','deflection',null,0,0)
