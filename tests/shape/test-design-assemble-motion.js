// Follow points in the native joint table, independent of the path report.
// The frame has 3 native units per mm and its origin is off the assembly.
import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'
import {compileParticleMotion,writeParticleMotion,motionPoint,motionRows} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const design={unit:'mm',frame:{span:300,center:[8,-2,7]},parts:[
 {name:'base',part:23,at:[0,0,0],size:[16,4,10]},
 {name:'rod',part:94,at:[0,6,0],radius:2,height:4},
 {name:'cap',part:0,at:[0,9,0],size:[6,2,6]},
 {name:'shoe',part:47,at:[0,-6,0],size:[8,4,6]},
 {name:'latch',part:6,at:[0,14,0],size:[8,4,6]}
]}
const cloud=designCloud({design},100)
const still=[0,0,0]
function reader(report){
 assert(report.pass)
 assert.deepEqual(report.source,{design})
 const joints=compileParticleMotion(report.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 const slots=new Map(joints.map(j=>[j.first,j.slot]))
 assert.deepEqual(new Set(slots.keys()),new Set([94,0,47,6]))
 assert(!joints.some(j=>j.first<=23&&j.last>=23))
 return p=>{
  writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  return (id,point)=>slots.has(id)?motionPoint(rows,slots.get(id),point):point
 }
}

function verify(explode,n,expected){
 const assembly=design3d({design,explode:{...explode,assemble:true},detail:'full'})
 const inward=reader(assembly),outward=reader(design3d({design,explode}))
 assert.equal(assembly.explode.assemble,true)
 if(n===3)assert.deepEqual(assembly.explode.assemblyOrder,[0,2,1])
 for(let i=0;i<=4*n;i++){
  const p=1-Math.abs(1-i/(2*n)),a=inward(p),b=outward(1-p)
  const [rod,shoe,latch]=expected(p)
  const moves={23:still,94:rod,0:rod,47:shoe,6:latch}
  for(let j=0;j<cloud.length;j+=12){
   const id=cloud[j+11],point=cloud.subarray(j,j+3)
   const pos=a(id,point),reverse=b(id,point)
   for(let k=0;k<3;k++){
    const target=point[k]+3*moves[id][k]
    assert(Math.abs(pos[k]-target)<2e-5&&Math.abs(reverse[k]-target)<2e-5,
     'part '+id+', axis '+k+', assembly p='+p+', expected '+target)
   }
  }
 }
}

// Pull the shoe first, then the latch and finally the rod with its cap.
// Assembly starts with all displacements present and removes them in reverse.
const steps=[{parts:['rod','cap'],axis:'y',travel:9},{parts:['shoe'],axis:'x',travel:-6},
 {parts:['latch'],axis:'z',travel:4}]
const left=t=>Math.max(0,Math.min(1,t))
verify({steps,order:[1,2,0]},3,p=>[
 [0,9*left(1-3*p),0],[-6*left(3-3*p),0,0],[0,0,4*left(2-3*p)]
])

// All three initial gaps are 2 mm. At 7 mm the outermost layer needs
// two extra 5 mm offsets, and the shoe travels below the fixed base.
verify({gap:7,axis:'y',fixed:'base',groups:[['rod','cap']]},1,p=>[
 [0,5*(1-p),0],[0,-5*(1-p),0],[0,10*(1-p),0]
])
console.log('Native assembly OK · reversed stages, coupled parts, two-sided gap and round trip')
