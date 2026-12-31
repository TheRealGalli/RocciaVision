import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const options={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',forceN:12,youngGPa:200}
const solve=(design,extra={})=>design3d({design,bending:{...options,...extra}}).bending
const beam=(unit,shape)=>({unit,parts:[{name:'rail',at:[0,0,0],...shape}]})
function expect(result,I,M,stress,deflection){
 assert.equal(result.status,'estimate')
 const values={spanM:1,secondMomentM4:I,maxMomentNm:M,maxStressMPa:stress,maxDeflectionMm:deflection}
 for(const [key,value] of Object.entries(values))
   assert(Math.abs(result[key]-value)<=1e-8*value,key+' '+result[key]+' != '+value)
}

// Reference in N and mm. A 30 × 20 section has I = 20,000 mm⁴ and
// section modulus 2,000 mm³. Its 1,000 mm cantilever stiffness is 12 N/mm.
const rail=beam('mm',{size:[1000,20,30]})
for(const design of [rail,beam('cm',{size:[100,2,3],rotate:[35,80,-25]}),beam('m',{size:[1,.02,.03]})]){
 expect(solve(design),2e-8,12,6,1)
 expect(solve(design,{support:'simplySupported'}),2e-8,3,1.5,.0625)
 expect(solve(design,{loadAxis:'z'}),4.5e-8,12,4,4/9)
}
expect(solve(beam('cm',{size:[2,3,100]}),{axis:'z',loadAxis:'x'}),2e-8,12,6,1)

// Tube Ø40 / Ø20 mm. Subtract the inner disk from the outer disk.
const tube=beam('mm',{height:1000,radius:20,innerRadius:10,rotate:[0,0,90]})
expect(solve(tube,{axis:'y',loadAxis:'x'}),37500e-12*Math.PI,12,6.4/Math.PI,8/(15*Math.PI))

// An inclined member has local Y along the trimmed length (125 - 25 cm).
const member={unit:'cm',parts:[{name:'lo',radius:1,at:[0,0,0]},{name:'hi',radius:1,at:[75,100,0]}],
 members:[{name:'rail',a:'lo',b:'hi',trim:[10,15],section:[3,2]}]}
expect(solve(member,{axis:'y',loadAxis:'z'}),2e-8,12,6,1)

for(const extra of [{axis:'y'},{loadAxis:'w'},{part:'missing'},{youngGPa:0},{support:'unknown'},{forceN:Infinity}])
 assert.throws(()=>solve(rail,extra),/design_3d|bending/)
assert.throws(()=>solve(tube),/design_3d|bending/)
assert.throws(()=>solve(beam('m',{radius:.02})),/design_3d|bending/)
console.log('Design bending OK · SI scaling, support conditions, local axes, tube and trimmed member')
