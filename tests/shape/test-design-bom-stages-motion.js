// One pin type appears in the fixed set and both moving stages. Its BOM
// group must never be treated as an RVP part or a single motion range.
import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'
import {compileParticleMotion,writeParticleMotion,motionPoint,motionRows} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const pin=(name,part,x)=>({name,part,radius:1,height:4,at:[x,6,0]})
const design={unit:'mm',frame:{span:180,center:[2,1,-1]},parts:[
 {name:'base',part:84,size:[28,4,8],at:[0,0,0]},
 pin('fixed',25,10),pin('right',91,4),pin('left',0,-4),pin('side',11,-10),
 {name:'cap',part:7,size:[12,2,6],at:[0,9,0]}
]}
const steps=[{parts:['cap','right','left'],axis:'y',travel:12},{parts:['side'],axis:'x',travel:-8}]
const cloud=designCloud({design},100)
const ids=new Set()
for(let i=11;i<cloud.length;i+=12)ids.add(cloud[i])
assert.deepEqual(ids,new Set([84,25,91,0,11,7]))

for(const assemble of [false,true]){
 const {set,bom,parts,explode}=design3d({design,explode:{steps,order:[1,0],assemble},bom:{stages:true,limit:1}})
 const {rows,fixed,status,direction}=bom.stages
 assert.equal(direction,assemble?'assemble':'extract')
 assert.equal(status,explode.path.status)
 assert.deepEqual(rows.map(row=>row.index),assemble?[0,1]:[1,0])
 assert.deepEqual(bom.groups.map(g=>g.id),[1])
 assert.deepEqual(fixed,[{group:1,quantity:1,ids:[84]},{group:2,quantity:1,ids:[25]}])
 const all=[...fixed,...rows.flatMap(row=>row.items)].flatMap(({group,quantity,ids})=>{
  assert.equal(quantity,ids.length)
  for(const id of ids)assert.equal(parts.find(p=>p.part===id).bomGroup,group)
  return ids
 })
 assert.equal(all.length,ids.size)
 assert.deepEqual(new Set(all),ids)
 const joints=compileParticleMotion(set.motion)
 const table=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 const slots=new Map([...ids].map(id=>[id,joints.find(j=>j.first<=id&&j.last>=id)?.slot]))
 for(const id of [84,25])assert.equal(slots.get(id),undefined)
 function positions(p){
  writeParticleMotion(table,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  return Array.from({length:100},(_,i)=>{
   const point=cloud.subarray(12*i,12*i+3),slot=slots.get(cloud[12*i+11])
   return slot===undefined?point:motionPoint(table,slot,point)
  })
 }
 for(const [i,row] of rows.entries()){
  assert.deepEqual([row.step,row.from,row.to,row.status],[i,i/2,(i+1)/2,explode.steps[i].path.status])
  const grouped=row.index===0
  assert.deepEqual(row.items.map(item=>item.group),grouped?[3,2]:[2])
  const moving=new Set(row.items.flatMap(item=>item.ids))
  assert.deepEqual(moving,new Set(grouped?[7,91,0]:[11]))
  const sign=assemble?-1:1
  assert.deepEqual(row.shift,grouped?[0,sign*12,0]:[-8*sign,0,0])
  const start=positions(row.from)
  for(const f of [.5,1]){
   const now=positions(row.from+(row.to-row.from)*f)
   for(const [j,point] of now.entries()){
    const id=cloud[j*12+11]
    for(let k=0;k<3;k++){
     const target=moving.has(id)?row.shift[k]*5*f:0
     assert(Math.abs(point[k]-start[j][k]-target)<2e-5,direction+' stage '+i+' part '+id+' axis '+k)
    }
   }
  }
 }
}
console.log('BOM stages OK · shared pin type, fixed IDs, coupled parts and native shifts in both directions')
