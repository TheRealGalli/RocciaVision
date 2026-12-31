// Evaluate the actual point transforms in memory. Joint order, part IDs and
// the removal order are intentionally different. The frame is 5 units/mm.
import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'
import {compileParticleMotion,writeParticleMotion,motionPoint,motionRows} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const design={unit:'mm',frame:{span:180,center:[4,-8,2]},parts:[
 {name:'base',part:27,at:[0,0,0],size:[42,4,20]},
 {name:'pin',part:91,at:[10,8,0],radius:2,height:10},
 {name:'clip',part:13,at:[-24,0,0],size:[4,4,4]},
 {name:'cap',part:0,at:[10,14,0],radius:3,height:2},
 {name:'panel',part:56,at:[0,0,14],size:[18,6,2]}
]}
const steps=[
 {parts:['pin','cap'],axis:'y',travel:20},
 {parts:['clip'],axis:'x',travel:-8},
 {parts:['panel'],axis:'z',travel:3}
]
const cloud=designCloud({design},100)
const original=structuredClone({design,steps})

function verify(explode,order){
 const report=design3d({design,explode})
 assert(report.pass)
 const joints=compileParticleMotion(report.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 const slot=id=>joints.find(j=>j.first<=id&&id<=j.last)?.slot
 assert.equal(joints.length,4)
 assert.equal(slot(27),undefined)
 for(const id of [91,0,13,56])assert(Number.isInteger(slot(id)))
 const seen=new Set()
 // At each boundary and midpoint, including the same times in reverse,
 // previous stages must hold at full travel and later ones stay still.
 for(const tick of [0,1,2,3,4,5,6,5,4,3,2,1,0]){
  const p=tick/6
  writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  const fraction=i=>Math.max(0,Math.min(1,tick/2-order.indexOf(i)))
  const pins=[0,100*fraction(0),0]
  const shifts={27:[0,0,0],91:pins,0:pins,13:[-40*fraction(1),0,0],56:[0,0,15*fraction(2)]}
  for(let i=0;i<cloud.length;i+=12){
   const id=cloud[i+11],index=slot(id),point=cloud.subarray(i,i+3)
   const result=index===undefined?point:motionPoint(rows,index,point)
   seen.add(id)
   for(let k=0;k<3;k++)assert(Math.abs(result[k]-point[k]-shifts[id][k])<3e-5,
    'part '+id+' axis '+k+' at '+p+' in order '+order)
  }
 }
 assert.deepEqual(seen,new Set([27,91,13,0,56]))
}
verify({steps},[0,1,2])
// A cyclic permutation catches interpreting the order as the inverse map.
verify({steps,order:[2,0,1]},[2,0,1])
assert.deepEqual({design,steps},original)
console.log('Staged explosion OK · native point shifts, grouped pins, fixed base, permutation and reverse playback')
