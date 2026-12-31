// One 2 m member. Compute the reference in N and mm by virtual work.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-10*Math.max(1,Math.abs(y)),x+' != '+y)
const rail={name:'rail',at:[0,0,0],size:[2000,40,30],density:2500,rotate:[180,0,0]}
const design={unit:'mm',parts:[rail]}
const variants=[
 {name:'lighter',youngGPa:200,density:1250},
 {name:'softer',youngGPa:100,density:2500}
]
const base={part:'rail',axis:'x',loadAxis:'y',youngGPa:200,forceN:24}
const original=structuredClone({design,variants})
const baseline=design3d({design,bom:true,detail:'full'})
near(baseline.bom.totals.mass,6)

// For the cantilever x starts at the free end. For the simple span,
// integrate from one support to midspan and reflect the other half.
// The product M(x) m(x) of real and unit-load moments is cubic, so one
// Simpson panel integrates it exactly. Section modulus = 8000 mm³.
function reference(support,P,uniform,weight,material){
 const L=2000,I=160000,E=material.youngGPa*1000
 const massKg=.0024*material.density
 const selfWeightN=weight?massKg*9.81:0
 const q=uniform/1000+selfWeightN/L
 const totalForceN=P+q*L
 const free=support==='cantilever'
 const span=free?L:L/2
 const moment=x=>free?P*x+q*x*x/2:totalForceN*x/2-q*x*x/2
 const product=x=>moment(x)*(free?x:x/2)
 const integral=span*(product(0)+4*product(span/2)+product(span))/6
 return {massKg,selfWeightN,totalUniformNPerM:1000*q,totalForceN,
   maxMomentNm:moment(span)/1000,maxStressMPa:moment(span)/8000,
   maxDeflectionMm:(free?1:2)*integral/(E*I)}
}
function compare(actual,expected){
 for(const [key,value] of Object.entries(expected))near(actual[key],value)
}

for(const support of ['cantilever','simplySupported']){
 function solve(forceN,uniformNPerM,weight){
   const bending={...base,support,forceN,uniformNPerM,samples:5}
   if(weight)bending.selfWeight=true
   if(weight||(forceN&&uniformNPerM))bending.variants=variants
   const result=design3d({design,bending,bom:true,detail:'full'})
   const b=result.bending
   const expected=material=>reference(support,forceN,uniformNPerM,weight,material)
   compare(b,expected({youngGPa:200,density:2500}))
   const supports=support==='cantilever'?1:2
   assert.equal(b.reactionsN.length,supports)
   for(const reaction of b.reactionsN)near(reaction,b.totalForceN/supports)
   assert.equal(b.profile.length,5)
   if(bending.variants){
     assert.deepEqual(result.parts,baseline.parts)
     assert.deepEqual(result.bom,baseline.bom)
     assert.deepEqual(result.massProperties,baseline.massProperties)
     assert.deepEqual(result.source,baseline.source)
     assert.equal(b.variants.length,variants.length)
     for(const m of variants){
       const row=b.variants.find(v=>v.name===m.name)
       compare(row,{youngGPa:m.youngGPa,density:m.density,...expected(m)})
     }
   }
   return b
 }
 const point=solve(24,0,false),line=solve(0,15,false),own=solve(0,0,true)
 const both=solve(24,15,false),all=solve(24,15,true)
 for(const key of ['totalForceN','maxMomentNm','maxStressMPa','maxDeflectionMm']){
   near(both[key],point[key]+line[key])
   near(all[key],both[key]+own[key])
 }
 for(const [i,sample] of all.profile.entries()){
   for(const key of ['momentNm','stressMPa','deflectionMm']){
     near(both.profile[i][key],point.profile[i][key]+line.profile[i][key])
     near(sample[key],both.profile[i][key]+own.profile[i][key])
   }
   near(sample.point[1],-sample.deflectionMm)
 }
 console.log('✓ Combined beam loads',support,all.totalForceN,all.maxMomentNm,all.maxDeflectionMm)
}
assert.deepEqual({design,variants},original)

// Local X is world +Y after this rotation. The tube's empty core must
// contribute neither mass nor weight, even though its outer span is 2 m.
const tube={name:'rail',height:2000,radius:20,innerRadius:10,at:[0,0,0],rotate:[0,0,90],density:2500}
const load={...base,support:'cantilever',axis:'y',loadAxis:'x',forceN:0,selfWeight:true}
const t=design3d({design:{unit:'mm',parts:[tube]},bending:load}).bending
near(t.massKg,1.5*Math.PI)
near(t.selfWeightN,1.5*Math.PI*9.81)
near(t.totalUniformNPerM,t.selfWeightN/2)
near(t.maxMomentNm,t.selfWeightN)

const solve=(part,patch)=>design3d({design:{unit:'mm',parts:[part]},
 bending:{...base,support:'simplySupported',...patch}}).bending
const withoutDensity={...rail}
delete withoutDensity.density
const unknown=solve(withoutDensity,{uniformNPerM:15})
assert.equal(unknown.massKg,null)
near(unknown.selfWeightN,0)
near(unknown.totalForceN,54)
assert.throws(()=>solve(withoutDensity,{selfWeight:true}),/density/)
assert.throws(()=>solve({...rail,rotate:[15,0,0]},{selfWeight:true}),/design_3d/)
const alternatives=Array.from({length:9},(_,i)=>({...variants[0],name:'v'+i}))
assert.equal(solve(rail,{variants:alternatives.slice(0,8)}).variants.length,8)
for(const patch of [{forceN:0},{uniformNPerM:-1},{variants:[]},{variants:alternatives},
 {variants:[{name:'incomplete',youngGPa:100}]}])
 assert.throws(()=>solve(rail,patch),/design_3d/)
