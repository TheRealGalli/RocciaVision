import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleMotion,writeParticleMotion,motionRows,motionPoint} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const design={unit:'mm',params:{travel:2,angle:90},parts:[
 {name:'door',repeat:2,size:[8,10,1],at:['i*10',0,0]},
 {name:'knob',repeat:2,radius:.4}],constraints:[{a:'knob[*]',b:'door[*].right'}]}
const joints=[
 {part:'knob[*]',parent:'door[*]',shift:[0,'travel',0],drive:'kick'},
 {part:'door[*]',pivot:'door[*].left',rotate:[0,'angle*(1-2*i)',0]}]
const {set,parts,frame}=design3d({design,joints,detail:'full'})
const compiled=compileParticleMotion(set.motion)
assert.equal(compiled.length,4)
const rows=Array.from({length:motionRows(4)},()=>[0,0,0,0])
const evaluate=x=>typeof x==='number'?x:fn(x,['p','kick'])(1,.5)
writeParticleMotion(rows,34,compiled,evaluate)
function near(a,b){a.forEach((v,i)=>assert(Math.abs(v-b[i])<1e-4))}
for(let i=0;i<2;i++){
 const pivot=parts[i].anchors.left.pivot
 near(motionPoint(rows,i,pivot),pivot)
 near(motionPoint(rows,i+2,parts[i+2].pivot),[pivot[0],frame.scale,(i?8:-8)*frame.scale])
}
for(const bad of [
 [{part:'door[0]',rotate:[1,2,3],pivot:'bad'}],
 [{...joints[0]}],[joints[1],joints[1]],
 [{...joints[1],parent:'door[*]'}],
 [{part:'door[0]',shift:[1,2]}],
 [{part:'door[0]'}],[{...joints[1],drive:'bad('}]
])assert.throws(()=>design3d({design,joints:bad}))
console.log('design_3d joints OK · two fixed hinges, inherited rotation and independent drive')
