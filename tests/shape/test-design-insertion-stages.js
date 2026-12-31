// The nominal radial clearance is 0.5 mm before eccentricity. Diameter
// limits change it by -0.04 / +0.02 mm, then positioning adds ±0.03 mm.
// The pin starts 3 mm along Y. Axial reach is (12+10)/2 = 11 mm.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleMotion,motionPoint,motionRows,writeParticleMotion} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const near=(x,y,tol=1e-9)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
function fixture(unit,k,order,travel=16,across=false){
 const mm=x=>x*k
 const fit={shaft:[-.02,.04].map(mm),hole:[-.04,.02].map(mm),
  radial:mm(.03),axial:mm(.2),minOverlap:mm(7.8)}
 const design={unit,tolerance:mm(1e-9),parts:[
  {name:'pin',part:7,at:(across?[.08,3,.06]:[.1,3,0]).map(mm),radius:mm(4.5),height:mm(12)},
  {name:'bush',part:41,at:[0,0,0],radius:mm(8),innerRadius:mm(5),height:mm(10)}
 ],checks:[{kind:'bore',a:'pin',b:'bush',min:mm(.2),max:mm(.47),fit}]}
 const steps=[{parts:['pin'],axis:'y',travel:mm(travel)},
  {parts:['bush'],axis:'x',travel:mm(across ? .16 : -.2)}]
 return {design,explode:{steps,order},motionCheck:{insertion:0,samples:2},detail:'full'}
}

// Read both centres from the native particle transforms at the boundaries
// and critical poses. Revisit p=0 to catch accidental pose accumulation.
function native(report,k){
 const joints=compileParticleMotion(report.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 const slots=report.parts.map(({part})=>joints.find(j=>part>=j.first&&part<=j.last).slot)
 return p=>{
  writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  const [pin,bush]=report.parts.map(({pivot},i)=>motionPoint(rows,slots[i],pivot))
  const [x,y,z]=pin.map((v,i)=>(v-bush[i])/(k*report.frame.scale))
  return {axial:y,eccentricity:Math.hypot(x,z)}
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 function run(order,travel=16,across=false){
  const args=fixture(unit,k,order,travel,across)
  const saved=structuredClone(args)
  const report=design3d(args)
  assert.deepEqual(args,saved)
  assert(report.pass&&report.checks[0].pass)
  assert.equal(report.explode.path.status,'clear')
  assert.deepEqual(report.explode.steps.map(s=>s.index),order)
  const {motionCheck:m}=report
  assert.equal(m.status,'sampledClear')
  assert.deepEqual(m.pairs.map(({a,b})=>[a,b]),[['pin','bush']])
  const pose=native(report,k)
  const phase=order.indexOf(0)
  // Pin displacement in the axial phase is travel*(2*p-phase).
  // At t=0 the guaranteed engagement is 11-3-0.2 = 7.8 mm.
  const ends={possible:8.2,nominal:8,guaranteed:7.8}
  near(pose(.5).eccentricity,phase&&!across ? .3 : .1,2e-5)
  near(pose(.25).eccentricity,across ? .06 : phase ? .2 : .1,2e-5)
  near(pose(1).eccentricity,across ? .1 : .3,2e-5)
  near(pose(0).axial,3,2e-5)
  const s=m.insertion
  assert.deepEqual([s.check,s.a,s.b],[0,'pin','bush'])
  for(const [key,distance] of Object.entries(ends)){
   assert.equal(s[key].length,1,key)
   const [[start,end]]=s[key]
   near(start,0)
   near(end,distance>travel?1:(phase+distance/travel)/2)
   near(pose(end).axial,3+Math.min(travel,distance),2e-5)
  }
  near(s.peakOverlap.value/k,7.8)
  near(pose(s.peakOverlap.p).axial,3,2e-5)
  for(const [hit,base,end] of [[s.minimum,.43,s.possible[0][1]],
   [s.maximum,.55,s.possible[0][1]],[s.nominalMinimum,.5,s.nominal[0][1]]]){
   assert(hit.p>=0&&hit.p<=end+1e-10)
   near(hit.gap/k,base-pose(hit.p).eccentricity,2e-5)
  }
  near(s.maximum.gap/k,across ? .49 : .45)
  return s
 }

 // When the pin clears the bore first, all lateral motion lies outside
 // even the longest possible engagement window.
 const out=run([0,1])
 assert.equal(out.status,'clear')
 near(out.minimum.gap/k,.33)
 near(out.nominalMinimum.gap/k,.4)
 assert.equal(out.minimum.step,0)

 // Reversing the phases retains the same end poses. Eccentricity rises
 // to 0.3 mm at p=1/2, reducing nominal clearance to the specified limit.
 const drift=run([1,0])
 assert.equal(drift.status,'belowMinimum')
 near(drift.minimum.gap/k,.13)
 near(drift.nominalMinimum.gap/k,.2)

 // Only 8.1 mm of extraction leaves 0.1 mm potential overlap throughout
 // the second phase. The nominal minimum must exclude that whole phase.
 const short=run([0,1],8.1)
 assert.equal(short.status,'belowMinimum')
 near(short.minimum.gap/k,.13)
 near(short.nominalMinimum.gap/k,.4)
 near(short.minimum.p,1)
 assert.equal(short.minimum.step,1)

 // Drift across the axis with a constant Z offset. Equal eccentricities
 // at both ends conceal an interior maximum clearance at global p=1/4.
 const middle=run([1,0],16,true)
 assert.equal(middle.status,'aboveMaximum')
 near(middle.maximum.p,.25)
 assert.equal(middle.maximum.step,0)
 near(middle.minimum.gap/k,.33)
 near(middle.nominalMinimum.gap/k,.4)
}
console.log('design_3d staged insertion OK · extraction order, axial uncertainty and radial extrema in mm/cm/m')
