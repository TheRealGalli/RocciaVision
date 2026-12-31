// Compare the same horizontal cantilever in three drawing units.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-10*Math.max(1,Math.abs(y)),x+' != '+y)
const bending={part:'tube',axis:'y',loadAxis:'x',support:'cantilever',
 youngGPa:70,forceN:0,uniformNPerM:80,selfWeight:true}
const radii=[18,13,6,15,16]
const limits={maxMassKg:3,maxStressMPa:17,maxDeflectionMm:5}

// Reference in N and mm from the annular diameters. The uniform load
// includes 96 N externally plus the weight of the material left in each tube.
function reference(r){
 const L=1200,D=40,d=2*r
 const area=Math.PI*(D**2-d**2)/4,I=Math.PI*(D**4-d**4)/64
 const massKg=area*L*2.7e-6
 const totalForceN=96+9.81*massKg
 const rootMoment=totalForceN*L/2
 const maxStressMPa=rootMoment*20/I
 const maxDeflectionMm=totalForceN*L**3/(8*70000*I)
 return {massKg,totalForceN,maxStressMPa,maxDeflectionMm}
}
function compareNumbers(row,r){
 for(const [key,value] of Object.entries(reference(r)))near(row[key],value)
}
const failures=[
 ['maxDeflectionMm','maxStressMPa'],[],['maxMassKg'],[],['maxStressMPa']
]
for(const [unit,mm] of [['mm',1],['cm',10],['m',1000]]){
 // Rotation takes local Y to world X and the local load axis to world -Y.
 const design={unit,params:{bore:13/mm},parts:[{name:'tube',at:[0,0,0],height:1200/mm,
   radius:20/mm,innerRadius:'bore',density:2700,rotate:[0,0,-90]}]}
 const compare={param:'bore',values:radii.map(r=>r/mm),...limits}
 const original=structuredClone({design,compare})
 const query={design,bending,detail:'full',bom:true}
 const preview=design3d({...query,compare})
 const applied=design3d({...query,compare:{...compare,apply:true}})
 for(const [result,selected] of [[preview,13],[applied,15]]){
   assert(result.pass)
   const {rows,lightest}=result.compare
   assert.equal(rows.length,radii.length)
   for(const [i,row] of rows.entries()){
     near(row.value*mm,radii[i])
     compareNumbers(row,radii[i])
     assert.deepEqual([...row.failed].sort(),failures[i])
     assert.equal(row.status,failures[i].length?'outsideLimits':'withinLimits')
   }
   // 13 and 15 mm both qualify. The 16 mm tube is lighter but fails stress.
   near(lightest*mm,15)
   near(result.params.bore*mm,selected)
   near(result.source.design.params.bore*mm,selected)
   near(result.parts[0].innerRadius*mm,selected)
   near(result.bom.totals.mass,reference(selected).massKg)
   compareNumbers(result.bending,selected)
 }
 assert.deepEqual({design,compare},original)
}
console.log('✓ Tube selection in mm, cm and m with distributed load and self-weight',reference(15))
