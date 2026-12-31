// Synthetic materials and independent N/mm calculations for one member.
// The marker has its own mass and must not contribute to the member load.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const base={density:2700,youngGPa:70}
const variants=[
 {name:'lighter',density:1350,youngGPa:70},
 {name:'stiffer',density:2700,youngGPa:140},
 {name:'dense',density:7800,youngGPa:200}
]
const tube={length:1500,depth:40,area:Math.PI*(40**2-32**2)/4,I:Math.PI*(40**4-32**4)/64,
 shape:{radius:'outer/2',innerRadius:'inner/2',height:'span',rotate:[0,0,90]},
 load:{axis:'y',loadAxis:'x',support:'simplySupported',forceN:18,uniformNPerM:7.5,selfWeight:true}}
const bar={length:1200,depth:30,area:20*30,I:20*30**3/12,
 shape:{size:['span','depth','width'],rotate:[180,0,0]},
 load:{axis:'x',loadAxis:'y',support:'cantilever',forceN:0,selfWeight:true}}

function recipe(unit,k,beam){
 const params=beam===tube?{outer:40*k,inner:32*k}:{depth:30*k,width:20*k}
 return {unit,params:{span:beam.length*k,...params},parts:[
  {name:'marker',part:64,radius:10*k,at:[0,-100*k,0],density:500},
  {name:'rail',part:3,at:[0,50*k,0],...beam.shape,density:base.density}
 ]}
}
function near(actual,expected,key){
 if(expected===null||expected===0)return assert.equal(actual,expected,key)
 assert(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-10*Math.abs(expected),
  key+' '+actual+' != '+expected)
}
function expected({length:L,area,I,depth},load,{density,youngGPa}){
 const massKg=density===undefined?null:area*L*1e-9*density
 const selfWeightN=load.selfWeight?massKg*9.81:0
 const w=(load.uniformNPerM??0)/1000+selfWeightN/L // N/mm
 const F=load.forceN,EI=youngGPa*1000*I
 const tip=load.support==='cantilever'
 const moment=tip?F*L+w*L**2/2:F*L/4+w*L**2/8
 const deflection=tip?F*L**3/3+w*L**4/8:F*L**3/48+5*w*L**4/384
 const maxDeflectionMm=deflection/EI
 return {massKg,selfWeightN,totalUniformNPerM:w*1000,totalForceN:F+w*L,
  maxMomentNm:moment/1000,maxStressMPa:moment*depth/(2*I),maxDeflectionMm,deflectionToSpan:maxDeflectionMm/L}
}
const solve=(design,bending)=>design3d({design,bending,detail:'full',bom:true})
function check(design,beam,load){
 const options={part:'rail',...load,youngGPa:base.youngGPa,variants}
 const before=structuredClone({design,options})
 const plain=solve(design)
 const result=solve(design,options)
 const b=result.bending
 assert(result.pass&&b.status==='estimate')
 assert.deepEqual(result.source,{design:before.design})
 for(const key of ['parts','source','bom','bounds','frame','massProperties'])
  assert.deepEqual(result[key],plain[key],key)
 const {axes,bomGroup}=result.parts[1]
 assert.equal(axes['xyz'.indexOf(load.axis)][1],0)
 assert.deepEqual(axes['xyz'.indexOf(load.loadAxis)],[0,beam===tube?1:-1,0])
 near(b.massKg,result.bom.groups.find(g=>g.id===bomGroup).mass,'BOM mass')
 near(b.spanM,beam.length/1000,'span')
 near(b.secondMomentM4,beam.I*1e-12,'I')
 const material={density:design.parts[1].density,youngGPa:base.youngGPa}
 for(const [key,value] of Object.entries(expected(beam,load,material)))near(b[key],value,key)
 assert.equal(b.variants.length,variants.length)
 for(const alt of variants){
  const row=b.variants.find(v=>v.name===alt.name)
  assert(row)
  assert.equal(row.density,alt.density)
  assert.equal(row.youngGPa,alt.youngGPa)
  const copy=structuredClone(design)
  copy.parts[1].density=alt.density
  const individual=solve(copy,{part:'rail',...load,youngGPa:alt.youngGPa})
  assert(individual.pass)
  near(row.massKg,individual.parts[1].mass,'individual mass')
  assert.deepEqual(row.reactionsN,individual.bending.reactionsN)
  const supports=load.support==='cantilever'?1:2
  assert.equal(row.reactionsN.length,supports)
  for(const force of row.reactionsN)near(force,row.totalForceN/supports,'support reaction')
  for(const [key,value] of Object.entries(expected(beam,load,alt))){
   near(row[key],value,alt.name+' '+key)
   near(row[key],individual.bending[key],'individual '+key)
  }
 }
 assert.deepEqual({design,options},before)
 return b
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 for(const beam of [tube,bar]){
  const design=recipe(unit,k,beam)
  const b=check(design,beam,beam.load)
  const stiff=b.variants.find(v=>v.name==='stiffer')
  near(stiff.maxDeflectionMm,b.maxDeflectionMm/2,'double modulus')
  near(stiff.maxStressMPa,b.maxStressMPa,'equal mass')
 }
}
// A distributed external load also works without a known base density.
// Material substitution alone must never turn on self-weight.
const unknown=recipe('mm',1,tube)
delete unknown.parts[1].density
const uniform={axis:'y',loadAxis:'x',support:'cantilever',forceN:0,uniformNPerM:12}
const noWeight=check(unknown,tube,uniform)
assert.equal(noWeight.massKg,null)
for(const v of noWeight.variants)near(v.totalForceN,18,'uniform only')
const gravity={part:'rail',...tube.load,youngGPa:base.youngGPa,variants}
assert.throws(()=>solve(unknown,gravity),/density/)
assert.throws(()=>solve(recipe('mm',1,tube),{...gravity,loadAxis:'z'}),/bending|vertical/)
console.log('design_3d bending variants OK · mm/cm/m, horizontal tube, beam, SI loads and independent material solves')
