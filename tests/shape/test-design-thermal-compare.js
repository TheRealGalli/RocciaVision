// A 500 mm shaft sits 26 mm inside a 40 mm bushing. Both parts see
// the same temperature change. Only the free diameters vary with it.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {comparisonCacheInfo} from '../../engine/design-compare.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const diameters=[39.992,39.98,40,40.02,39.99]
const bending={part:'shaft',axis:'y',loadAxis:'x',support:'simplySupported',
 forceN:100,youngGPa:70}
const mass=d=>2700*.5*Math.PI*(d/2000)**2
function fixture(unit,k){
 const mm=x=>x*k
 const fit={shaft:[-.01,.03].map(mm),hole:[-.02,.01].map(mm),
  radial:mm(.01),axial:mm(.2),minOverlap:mm(25),
  thermal:{deltaK:[-20,80],shaftPPM:23,holePPM:12}}
 const design={unit,tolerance:mm(1e-9),params:{d:mm(39.992)},parts:[
  {name:'shaft',part:7,radius:'d/2',height:mm(500),at:[.012,244,.016].map(mm),density:2700},
  {name:'bush',part:41,radius:mm(28),innerRadius:mm(20.1),height:mm(40),at:[0,0,0],density:7850}
 ],checks:[{kind:'bore',a:'shaft',b:'bush',fit,min:mm(.03),max:mm(.111)}]}
 const compare={param:'d',values:diameters.map(mm),check:0,maxMassKg:2,apply:true}
 return {design,bending,compare,detail:'full'}
}

// The intercepts include manufacturing deviations. Compute each slope
// from that same pair of limiting diameters, in mm per kelvin.
function limits(d,thermal){
 const {shaftPPM,holePPM,deltaK}=thermal
 const ref=[40.18-(d+.03),40.21-(d-.01)]
 const slopes=[40.18*holePPM-(d+.03)*shaftPPM,40.21*holePPM-(d-.01)*shaftPPM]
 const critical=[slopes[0]<0?deltaK[1]:deltaK[0],slopes[1]>0?deltaK[1]:deltaK[0]]
 const diametral=ref.map((v,i)=>v+slopes[i]*critical[i]*1e-6)
 // Eccentricity is 0.02 mm with a further ±0.01 mm positioning error.
 const radial=[diametral[0]/2-.03,diametral[1]/2-.01]
 return {ref,critical,diametral,radial}
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const args=fixture(unit,k),saved=structuredClone(args)
 function pair(actual,mm){
  assert.equal(actual.length,2)
  near(actual[0]/k,mm[0])
  near(actual[1]/k,mm[1])
 }
 function verify(input,result,winner){
  const thermal=input.design.checks[0].fit.thermal
  assert(result.pass&&result.compare.applied)
  near(result.compare.lightest/k,winner)
  near(result.params.d/k,winner)
  near(result.source.design.params.d/k,winner)
  assert.deepEqual(result.source.design.checks,input.design.checks)
  assert.equal(result.compare.rows.length,diameters.length)
  for(const [i,row] of result.compare.rows.entries()){
   const d=diameters[i],{radial}=limits(d,thermal)
   const ok=radial[0]>=.03&&radial[1]<=.111
   near(row.value/k,d)
   near(row.massKg,mass(d))
   near(row.checkValue/k,radial[0])
   assert.equal(row.status,ok?'withinLimits':'outsideLimits')
   assert.deepEqual(row.failed,ok?[]:['checks'])
  }
  const check=result.checks[0],{fit}=check
  const expected=limits(winner,thermal)
  pair(fit.thermal.reference,expected.ref)
  assert.deepEqual(fit.thermal.criticalK,expected.critical)
  for(const key of ['deltaK','shaftPPM','holePPM'])assert.deepEqual(fit.thermal[key],thermal[key])
  pair(fit.diametral,expected.diametral)
  pair(fit.radial,expected.radial)
  near(check.value/k,expected.radial[0])
  near(check.nominal/k,(40.2-winner)/2-.02)
  near(check.eccentricity/k,.02)
  near(check.overlap/k,26)
  pair(fit.overlap,[25.8,26.2])

  // Resolve the selected source after JSON. Turning thermal checks off
  // must leave all nominal solids, IDs, masses and beam data intact.
  const design=JSON.parse(JSON.stringify(result.source.design))
  const direct=design3d({design,bending,detail:'full'})
  assert.deepEqual(direct.checks,result.checks)
  delete design.checks[0].fit.thermal
  const nominal=design3d({design,bending,detail:'full'})
  assert.deepEqual(nominal.parts,result.parts)
  assert.deepEqual(nominal.bending,result.bending)
  assert.deepEqual(nominal.massProperties,result.massProperties)
  assert.deepEqual(result.parts.map(p=>p.part),[7,41])
  near(result.parts[0].radius/k,winner/2)
  near(result.parts[1].innerRadius/k,20.1)
  near(result.parts[0].mass,mass(winner))
 }

 const cold=structuredClone(args)
 delete cold.design.checks[0].fit.thermal
 const initial=design3d(cold)
 near(initial.compare.lightest/k,39.98)
 const selected=design3d(args)
 verify(args,selected,39.99)
 // The smallest diameter fails the upper clearance bound at -20 K.
 // The 40 mm shaft instead fails the lower bound at +80 K.
 assert.equal(selected.compare.rows[1].status,'outsideLimits')
 assert.equal(selected.compare.rows[2].status,'outsideLimits')
 const cache=comparisonCacheInfo()
 const strict=design3d({...args,compare:{...args.compare,maxMassKg:1.6}})
 assert.equal(strict.compare.lightest,null)
 assert.equal(strict.compare.applied,false)
 assert.equal(strict.source,undefined)
 assert.deepEqual(strict.compare.rows[4].failed,['maxMassKg'])
 assert.equal(comparisonCacheInfo().hits,cache.hits+1)
 strict.compare.rows[4].failed.push('edited')
 strict.compare.rows[4].checkValue=99
 assert.deepEqual(design3d(structuredClone(args)),selected)
 assert.equal(comparisonCacheInfo().hits,cache.hits+2)

 // Temperature range and coefficients are part of the measurement key.
 const mild=structuredClone(args)
 mild.design.checks[0].fit.thermal.deltaK=[-1,1]
 verify(mild,design3d(mild),39.98)
 const swapped=structuredClone(args)
 Object.assign(swapped.design.checks[0].fit.thermal,{shaftPPM:12,holePPM:23})
 assert.deepEqual(design3d(args),selected)
 verify(swapped,design3d(swapped),40.02)
 assert.equal(comparisonCacheInfo().hits,cache.hits+2)
 assert.deepEqual(args,saved)
}
console.log('design_3d thermal compare OK · common temperature, diameter selection, cache and nominal source in mm/cm/m')
