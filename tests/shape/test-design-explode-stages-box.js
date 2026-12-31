// Three translations, four oriented boxes. A different sequence can
// avoid either crossing or both, with exactly the same final assembly.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleMotion,motionRows,writeParticleMotion,motionPoint} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'
const angle=Math.atan2(3,4)*180/Math.PI
const design={unit:'mm',params:{stroke:8},parts:[
 {name:'base',at:[0,0,0],size:[24,2,6],rotate:[0,0,angle]},
 {name:'lid',at:[15,1.8,0],size:[24,2,6],rotate:[0,0,90-angle]},
 {name:'pin',at:[15,1.8,5],size:[2,2,4],rotate:[0,0,45]},
 {name:'stop',at:[23,28.2,5],size:[2,2,2],rotate:[0,0,45]}
]}
const steps=[
 {parts:['lid','pin'],axis:'y',travel:26.4},
 {parts:['stop'],axis:'x',travel:'-2*stroke'},
 {parts:['base'],axis:'z',travel:-10}
]
const shifts=[[0,26.4,0],[-16,0,0],[0,0,-10]]
const pairs=[{a:'base',b:'lid'},{a:'pin',b:'stop'}]
const saved=structuredClone({design,steps})
const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)

// lid centre (15, 1.8+26.4u). The two transverse face normals have
// combined support 5.32 mm. Entry is 12-.6y=5.32 and exit is .8y-9=5.32.
// The stop and pin are parallel squares at 45 degrees. Once aligned on Y
// their centres overlap in projection when |8-16u| < 2 sqrt(2).
const windows=[[35/99,161/264],[.5-Math.SQRT2/8,.5+Math.SQRT2/8]]
function checkWindow(hit,index,slot){
 const {a,b}=pairs[index]
 assert.equal(hit.step,slot)
 assert.deepEqual([hit.a,hit.b].sort(),[a,b].sort())
 const [enter,exit]=windows[index]
 near(hit.enter,(slot+enter)/3)
 near(hit.exit,(slot+exit)/3)
}

// Check the actual CPU joint output as well as the nominal collision path.
function checkGroup(result,slot){
 const joints=compileParticleMotion(result.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 for(const p of [0,(slot+.5)/3,1,0]){
   writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
   const dy=26.4*Math.max(0,Math.min(1,3*p-slot))
   for(const name of ['lid','pin']){
     const {part,pivot}=result.parts.find(q=>q.name===name)
     const joint=joints.find(j=>j.first<=part&&part<=j.last)
     const moved=motionPoint(rows,joint.slot,pivot)
     const delta=moved.map((x,k)=>(x-pivot[k])/result.frame.scale)
     assert(Math.hypot(delta[0],delta[1]-dy,delta[2])<1e-5)
   }
 }
}

function run(order,blocked){
 const explode=order?{steps,order}:{steps}
 const sequence=order??[0,1,2]
 const motionCheck={pairs:[...pairs,{a:'lid',b:'pin'}],samples:7}
 const result=design3d({design,explode,detail:'full',motionCheck})
 const {path,steps:plan}=result.explode
 assert.equal(result.explode.movingCount,4)
 assert.equal(path.tested,10)
 assert.deepEqual(plan.map(s=>s.index),sequence)
 assert.equal(path.status,blocked.length?'interference':'clear')
 assert.equal(path.blocked,blocked.length)
 assert.equal(path.unresolved,0)
 assert.equal(path.tested,plan.reduce((sum,s)=>sum+s.path.tested,0))
 assert.equal(path.blocked,plan.reduce((sum,s)=>sum+s.path.blocked,0))
 for(const [slot,s] of plan.entries()){
   const i=s.index
   assert.deepEqual(s.parts,steps[i].parts)
   assert.deepEqual(s.shift,shifts[i])
   near(s.from,slot/3)
   near(s.to,(slot+1)/3)
   assert.equal(s.path.tested,s.parts.length*(4-s.parts.length))
   assert.equal(s.path.unresolved,0)
   assert.equal(s.path.blocked,blocked.includes(i)?1:0)
   if(blocked.includes(i))checkWindow(s.path.first,i,slot)
   else assert.equal(s.path.status,'clear')
 }
 if(blocked.length){
   const first=blocked[0],slot=sequence.indexOf(first)
   assert.equal(path.first.step,slot)
   checkWindow(path.first,first,slot)
 }else assert.equal(path.first,undefined)

 // Test the generated motion separately at the endpoints and midpoints
 // of the three stages. A moving pin must stay attached to the lid.
 const checked=result.motionCheck.pairs
 assert.equal(checked.length,3)
 for(const [i,pair] of checked.slice(0,2).entries()){
   const mid=(sequence.indexOf(i)+.5)/3
   assert.deepEqual(pair.contactAt,blocked.includes(i)?[mid]:[])
   if(blocked.includes(i))near(pair.minimumObserved.gap,[-2.32,-2][i])
 }
 for(const sample of checked[2].observations)assert.equal(sample.status,'touching')
 if(order)checkGroup(result,sequence.indexOf(0))
 assert.deepEqual({design,steps},saved)
 return result.explode
}

const original=run(undefined,[0,1])
run([1,0,2],[0])
run([2,0,1],[1])
run([2,1,0],[])
assert.deepEqual(run(undefined,[0,1]),original)
console.log('✓ Staged box sweep, global intervals, signed travel and restart')
