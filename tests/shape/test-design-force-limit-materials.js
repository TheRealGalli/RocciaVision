// A horizontal cantilever tube carries an end load, a fixed external
// line load and its own weight. Limits are user inputs for this fixture.
import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const base={density:2700,youngGPa:70}
const variants=[
 {name:'lighter',density:1350,youngGPa:70},
 {name:'stiffer',density:7850,youngGPa:210},
 {name:'flexible',density:1400,youngGPa:7}
]
const limits={maxStressMPa:16,maxDeflectionMm:3}
const length=1200,outer=40,inner=32
const area=Math.PI*(outer**2-inner**2)/4,I=Math.PI*(outer**4-inner**4)/64
const load={part:'tube',axis:'y',loadAxis:'x',support:'cantilever',
 forceN:20,uniformNPerM:6,selfWeight:true,youngGPa:base.youngGPa,samples:5,deform:true}
function fixture(unit,k){
 const design={unit,parts:[{name:'tube',part:41,at:[0,80*k,-30*k],rotate:[0,0,-90],
  height:length*k,radius:outer*k/2,innerRadius:inner*k/2,density:base.density}]}
 return {design,bending:{...load,variants},detail:'full',bom:true}
}

// Independent calculations in N and mm. At fixed distributed load,
// invert the root bending stress and the free-end displacement separately.
function check(row,material,status,governing){
 const E=material.youngGPa*1000,L=length
 const mass=material.density*area*L*1e-9
 const W=load.uniformNPerM*L/1000+mass*9.81
 const stress=limits.maxStressMPa*I/(outer/2)/L-W/2
 const deflection=3*E*I*limits.maxDeflectionMm/L**3-3*W/8
 near(row.massKg,mass)
 near(row.selfWeightN,mass*9.81)
 near(row.totalForceN,W+load.forceN)
 near(row.maxStressMPa,(load.forceN+W/2)*L*(outer/2)/I)
 near(row.maxDeflectionMm,(load.forceN/3+W/8)*L**3/(E*I))
 const f=row.forceLimit
 assert.equal(f.status,status)
 assert.equal(f.governing,governing)
 near(f.byStressN,stress)
 near(f.byDeflectionN,deflection)
 const total=Math.min(stress,deflection)
 if(total<0){
  assert.equal(f.forceN,null)
  assert.equal(f.marginN,null)
 }else{
  near(f.forceN,total)
  near(f.marginN,total-load.forceN)
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const args=fixture(unit,k)
 const saved=structuredClone({args,limits})
 const without=design3d(args)
 const run=forceLimit=>design3d({...args,bending:{...args.bending,forceLimit}})
 const result=run(limits),b=result.bending
 assert(without.pass&&result.pass)
 assert(!Object.hasOwn(without.bending,'forceLimit'))
 for(const key of ['parts','bounds','frame','massProperties','bom','source','deformedSource'])
  assert.deepEqual(result[key],without[key],key)
 assert.deepEqual(b.profile,without.bending.profile)
 near(b.profile.at(-1).point[1]/k,80-b.maxDeflectionMm)
 near(b.massKg,result.bom.totals.mass)
 check(b,base,'aboveLimit','deflection')
 const [lighter,stiffer,flexible]=b.variants
 check(lighter,variants[0],'withinLimits','deflection')
 check(stiffer,variants[1],'withinLimits','stress')
 check(flexible,variants[2],'distributedOverLimit','deflection')
 assert(b.forceLimit.marginN<0&&lighter.forceLimit.marginN>0)
 assert(flexible.forceLimit.byDeflectionN<0&&flexible.forceLimit.byStressN>0)

 // Each alternative must also reproduce the result of a standalone
 // solve with its own density. Reapply the admissible force and check
 // the active criterion directly, keeping W unchanged.
 for(const row of [b,...b.variants]){
  const design=structuredClone(args.design)
  design.parts[0].density=row.density
  const bending={...load,youngGPa:row.youngGPa}
  const direct=design3d({design,bending:{...bending,forceLimit:limits}})
  assert(direct.pass)
  assert.deepEqual(direct.bending.forceLimit,row.forceLimit)
  const forceN=row.forceLimit.forceN??0
  const atBound=design3d({design,bending:{...bending,forceN}}).bending
  near(atBound.totalUniformNPerM,row.totalUniformNPerM)
  if(row.forceLimit.forceN===null)assert(atBound.maxDeflectionMm>limits.maxDeflectionMm)
  else if(row.forceLimit.governing==='stress')near(atBound.maxStressMPa,limits.maxStressMPa)
  else near(atBound.maxDeflectionMm,limits.maxDeflectionMm)
 }

 const stressOnly=run({maxStressMPa:16}).bending
 const deflectionOnly=run({maxDeflectionMm:3}).bending
 assert.equal(stressOnly.forceLimit.byDeflectionN,null)
 assert.equal(deflectionOnly.forceLimit.byStressN,null)
 near(stressOnly.forceLimit.forceN,b.forceLimit.byStressN)
 near(deflectionOnly.forceLimit.forceN,b.forceLimit.byDeflectionN)
 assert.equal(stressOnly.variants[2].forceLimit.status,'withinLimits')
 assert.equal(deflectionOnly.variants[2].forceLimit.status,'distributedOverLimit')

 // The diagnostic must not clip the applied 20 N force. Even the
 // over-limit case retains the identical sampled deformation after JSON.
 const cloud=source=>designCloud(JSON.parse(JSON.stringify(source)),100)
 const bent=cloud(result.deformedSource)
 assert.deepEqual(bent,cloud(without.deformedSource))
 assert.notDeepEqual(bent,cloud(result.source))
 assert.deepEqual({args,limits},saved)
}
console.log('design_3d force limits OK · cantilever tube, self-weight, material variants and unchanged deformation in mm/cm/m')
