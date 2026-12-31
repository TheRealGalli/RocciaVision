// A steel rail and a carriage translating along X. In the overlapping
// X range the nearest edges are separated in both Y and Z. At h=10 mm
// the Euclidean gap is 5 mm, although no single axis gives more than 4.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const bending={part:'rail',axis:'x',loadAxis:'y',support:'simplySupported',
 forceN:4,youngGPa:200,deform:true}
const heights=[14,8,12,10]
const gap=h=>Math.hypot(8-h/2,4)

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const design={unit,params:{h:12*k},parts:[
  {name:'rail',part:41,size:[1000*k,'h',20*k],at:[0,0,0],density:7850},
  {name:'carriage',part:7,size:[80*k,10*k,30*k],at:[-600*k,13*k,29*k],density:2700}
 ]}
 const motionCheck={pairs:[{a:'carriage',b:'rail'}],samples:2,min:4.05*k,sweep:true}
 const compare={param:'h',values:heights.map(h=>h*k),check:'sweep',apply:true,
  maxDeflectionMm:.3,minLoadedGap:4.06*k}
 const tune={param:'h',range:[8*k,12*k],check:'sweep',target:5*k,epsilon:1e-10*k}
 const joints=[{part:'carriage',drive:'p',shift:[1200*k,0,0]}]
 const explode={steps:[
  {parts:['carriage'],axis:'x',travel:1200*k},
  {parts:['rail'],axis:'x',travel:-20*k}
 ],order:[1,0]}

 // The carriage initially needs 60 mm to reach the rail. In the staged
 // motion the rail advances 20 mm first, leaving 40 mm in phase two.
 for(const [motion,first] of [[{joints},60/1200],[{explode},.5+.5*40/1200]]){
  const options={design,bending,motionCheck,detail:'full',...motion}
  const saved=structuredClone({options,compare,tune})
  const chosen=design3d({...options,compare})
  assert(chosen.compare.applied)
  near(chosen.compare.lightest/k,10)
  assert.equal(chosen.compare.rows.length,heights.length)
  for(const [i,row] of chosen.compare.rows.entries()){
   const h=heights[i]
   // Simply supported span L=1000 mm, I=20*h³/12 mm⁴. The end
   // slope is 3*deflection/L under a central point load.
   const deflection=250/h**3
   const bound=deflection+h*Math.sin(Math.atan(3*deflection/1000)/2)
   near(row.value/k,h)
   near(row.massKg,.157*h)
   near(row.maxDeflectionMm,deflection)
   near(row.displacementBoundMm,bound)
   near(row.checkValue/k,gap(h))
   near(row.loadedGapLower/k,gap(h)-bound)
   assert.equal(row.sweepStatus,'clear')
   assert.deepEqual(row.failed,h===14?['minLoadedGap']:h===8?['maxDeflectionMm']:[])
   assert.equal(row.status,h===14?'unresolved':h===8?'outsideLimits':'withinLimits')
  }

  // Inverse dimensioning targets the nominal swept gap in a separate call.
  const inverse=design3d({...options,tune})
  assert(inverse.tune.reached)
  near(inverse.tune.value/k,10)
  near(inverse.tune.measured/k,5)
  near(inverse.tune.endpoints[0]/k,gap(8))
  near(inverse.tune.endpoints[1]/k,gap(12))
  for(const result of [chosen,inverse]){
   assert(result.pass)
   near(result.parts[0].size[1]/k,10)
   near(result.source.design.params.h/k,10)
   near(result.deformedSource.design.params.h/k,10)
   near(result.bending.maxDeflectionMm,.25)
   const {sweep,pairs}=result.motionCheck
   assert.equal(sweep.status,'clear')
   near(sweep.minimum.gap/k,5)
   near(sweep.minimum.p,first)
   assert(pairs[0].minimumObserved.gap/k>39)
   if(motion.explode)assert.deepEqual(result.explode.steps.map(s=>s.index),[1,0])
  }

  // Subtracting deflection alone gives 4.75 mm. Allowing for section
  // rotation makes this threshold unproven, even for the nominal winner.
  const strict=design3d({...options,compare:{...compare,minLoadedGap:4.75*k}})
  assert.equal(strict.compare.lightest,null)
  assert.equal(strict.compare.applied,false)
  assert.deepEqual(strict.compare.rows[3].failed,['minLoadedGap'])
  assert.deepEqual({options,compare,tune},saved)
 }
}
console.log('design_3d box comparison OK · 10 mm rail, 5 mm continuous gap, loaded bound and fixed stages in mm/cm/m')
