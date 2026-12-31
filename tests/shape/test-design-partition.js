// End-to-end RVP partition in RAM. Only file operations are substituted.
// Packing, decoding, selection, rest transforms and cut classification are
// performed by the same modules as a normal partition.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mock} from 'node:test'
import {design3d,designCloud} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'
// Load partitionRigid's lazy imports before substituting the file layer.
import '../../engine/rigid-design.js'
import '../../engine/core/rigid-break.js'
import {partitionRigid} from '../../engine/rigid-partition.js'
import {readParticlePack,writeParticleRows} from '../../engine/particle-pack.js'

async function inMemory(run){
 const root=path.resolve('design-test-memory'),assets=path.join(root,'assets')
 const files=new Map(),mocks=[]
 const methods={
  existsSync:f=>f===assets||files.has(f),
  realpathSync:f=>f,
  lstatSync:f=>({isFile:()=>files.has(f)}),
  openSync(f,mode){
   assert.equal(path.dirname(f),assets)
   if(mode==='wx'){
    assert(!files.has(f))
    files.set(f,Buffer.alloc(0))
   }else assert(mode==='r'&&files.has(f))
   return {f,pos:0}
  },
  fstatSync:({f})=>({isFile:()=>true,size:files.get(f).length}),
  closeSync:()=>{},
  writeFileSync:({f},b)=>files.set(f,Buffer.concat([files.get(f),b])),
  writeSync:({f},b,start,n,pos)=>b.copy(files.get(f),pos,start,start+n),
  readSync(fd,b,start,n){
   const read=files.get(fd.f).copy(b,start,fd.pos,fd.pos+n)
   fd.pos+=read
   return read
  },
  linkSync(from,to){
   assert(files.has(from)&&!files.has(to))
   files.set(to,files.get(from))
  },
  unlinkSync:f=>assert(files.delete(f))
 }
 try{
  for(const [name,fn] of Object.entries(methods))mocks.push(mock.method(fs,name,fn))
  return await run(root)
 }finally{
  for(const m of mocks)m.mock.restore()
 }
}

const firstPart=4400
const cuts=[[.2,.7],[.6],[.25,.75]]
const world=([x,y,z],turn)=>turn?[z,y,-x]:[x,y,z]
function fixture(x,z,turn){
 const design={unit:'mm',frame:{center:[0,0,0],span:900},parts:[
  {name:'beam',part:71,size:[800,200,400],at:[0,0,0],rotate:[0,turn?90:0,0],density:100},
  {name:'tip',part:305,at:world([x,125,z],turn),radius:25,density:500}]}
 return {design,fracture:{body:'beam',cuts,energy:1,firstPart},
  properties:{tip:{velocity:[0,-1,0]}},hz:100,seconds:.01,gravity:[0,0,0],floor:null,
  contactWet:{body:'beam',radius:.05,depth:.02}}
}

// Local X, Z and expected cell index for impacts on the upper face.
const impacts=[[-240,-100,10],[160,100,17],[-240.0001,-100,9],[-239.9999,-100,10]]
const justBelow=-240.000001

// The parent has two Y layers. Every cell has an original outer face.
// Reserve an interior point of each patch plus exact cut/edge probes.
// The rest of the 120 rows are the original design surface samples.
async function partition(turn){
 const rigid=fixture(-240,-100,turn)
 const model=design3d({design:rigid.design,bom:{contacts:true},detail:'summary'})
 assert.equal(model.pass,true)
 const pair=model.bom.contacts.pairs.touching[0]
 const side=[pair.a,pair.b].indexOf(rigid.fracture.body)
 assert.deepEqual(pair.groups,[1,2])
 assert.deepEqual(pair.parts,[71,305])
 const part=pair.parts[side]
 assert.equal(part,71)
 const rows=designCloud({design:rigid.design},120)
 const expected=[],indices=[]
 let cursor=0
 function probe(point,cell){
  while(cursor<rows.length&&rows[cursor+11]!==part)cursor+=12
  const normal=Math.abs(point[1])===100?[0,Math.sign(point[1]),0]:[1,0,0]
  indices.push(cursor/12)
  rows.set([...world(point,turn),1,...world(normal,turn),.5,.5,.5,.5,part],cursor)
  cursor+=12
  expected.push(firstPart+cell)
 }
 for(const z of [-150,0,150])for(const y of [-100,100])for(const x of [-320,-40,280])
  probe([x,y,z],expected.length)
 probe([-400,-100,-200],0)
 probe([400,100,200],17)
 const firstImpact=expected.length
 for(const [x,z,cell] of impacts)probe([x,100,z],cell)
 probe([-240,100,-100.0001],4)
 probe([-240,100,-99.9999],10)
 probe([400,20,-200],5)
 // Distinct doubles round to one float32 coordinate just left of the cut.
 probe([justBelow,100,-100],10)
 assert.equal(Math.fround(justBelow),impacts[0][0])
 assert(rows.some((v,i)=>i%12===11&&v===305))
 return inMemory(async root=>{
  const file='assets/input.rvp',name='cells'
  writeParticleRows(root,file,rows,{storage:'exact'})
  const result=await partitionRigid(root,{file,name,part,rigid})
  const out=readParticlePack(path.join(root,result.file)).rows
  assert.deepEqual(readParticlePack(path.join(root,file)).rows,rows)
  assert.equal(result.firstPart,firstPart)
  assert.equal(result.lastPart,firstPart+17)
  assert(result.counts.every(n=>n>0))
  const ids=[]
  for(let i=0;i<rows.length;i+=12){
   assert.deepEqual(out.subarray(i,i+11),rows.subarray(i,i+11))
   const id=out[i+11]
   if(rows[i+11]!==part)assert.equal(id,305)
   else assert(id>=firstPart&&id<=firstPart+17)
   ids.push(id)
  }
  const probes=indices.map(i=>ids[i])
  assert.deepEqual(probes,expected)
  return probes.slice(firstImpact)
 })
}

for(const turn of [false,true]){
 const ids=await partition(turn)
 for(const [i,[x,z]] of impacts.entries()){
  const {report}=await rigidScene(fixture(x,z,turn))
  assert.equal(report.events[0].tick,1)
  assert.equal(report.contact.contactWet.part,ids[i])
 }
 if(!turn){
  const {report}=await rigidScene(fixture(justBelow,-100,false))
  const mark=report.contact.contactWet
  assert(mark.center[0]<-240)
  assert.equal(Math.fround(mark.center[0]),-240)
  assert.equal(mark.part,firstPart+9)
  assert.equal(ids.at(-1),ids[0])
  assert.equal(ids[0],firstPart+10)
 }
}
console.log('design_3d partition OK · original IDs, exact RVP in RAM, irregular cuts, rotation and float32 edge')
