// Exercise the documented calls on stdio. The compiler only prepares
// a local film description. No frames, audio or GPU are requested.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-contacts-'))
const server=spawn(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],
  {env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:''},stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:server.stdout})[Symbol.asyncIterator]()
const exit=once(server,'exit')
let id=0
async function call(name,args,refusal){
 server.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method:'tools/call',params:{name,arguments:args}})+'\n')
 const msg=JSON.parse((await lines.next()).value)
 assert.equal(id,msg.id)
 assert(!msg.error,JSON.stringify(msg.error))
 const text=msg.result.content[0].text
 if(refusal){
   assert(msg.result.isError)
   return assert.match(text,refusal)
 }
 assert(!msg.result.isError,text.slice(0,200))
 return name==='guide'?text:JSON.parse(text)
}
try{
 const guide=await call('guide',{topic:'granular'})
 const sectionRecipe=(heading,index=0)=>{
   const section=guide.split('## '+heading)[1]?.split('\n## ')[0]
   const data=section&&[...section.matchAll(/```json\s*([^`]+)```/g)][index]
   assert(data,'Missing example '+index+' in '+heading)
   return JSON.parse(data[1])
 }
 const catalog=sectionRecipe('Un solo calcolo per le camere')
 const film=sectionRecipe('Un solo calcolo per le camere',1)
 const design=sectionRecipe('Dalle quote alla caduta')
 const partition=sectionRecipe('Dividere un modello esistente')
 const cuts=JSON.parse(guide.split('## Tagli non uniformi')[1].match(/```json\s*([^`]+)```/)[1])
 const irregular=await call('particle_catalog',cuts)
 assert.deepEqual(irregular.fracture.masses.map(x=>Math.round(x*10)),[4,9,7,4,9,7])
 assert.equal(irregular.breaks[0].tick,77)
 const damage=JSON.parse(guide.split('## Danno fra celle')[1].match(/```json\s*([^`]+)```/)[1])
 const diagnostic=await call('particle_catalog',damage)
 assert.deepEqual(diagnostic.damage.bonds.groups,[[10],[11,12]])
 assert.equal(diagnostic.damage.bonds.exhausted,1)
 assert.equal(diagnostic.breaks.length,0)
 const groupRecipe=JSON.parse(guide.split('## Distacco di gruppi')[1].match(/```json\s*([^`]+)```/)[1])
 const grouped=await call('particle_catalog',groupRecipe)
 assert.deepEqual(grouped.breaks[0].groups,[[10],[11,12]])
 assert.equal(grouped.events[1].b,'fragment-12')
 assert.equal(grouped.events[1].time,.22)
 const example=guide.split('## Ridurre i campioni delle pose')[1].match(/```json\s*([^`]+)```/)[1]
 const reduced=await call('particle_catalog',JSON.parse(example))
 assert.ok(reduced.reduction.afterBytes<reduced.reduction.beforeBytes)
 assert.ok(reduced.reduction.beforePoses>reduced.poses)
 assert.ok(reduced.reduction.maxPosition<=.25&&reduced.reduction.maxAngle<=.001)
 const report=await call('particle_catalog',catalog)
 assert.equal(report.breaks[0].tick,77)
 assert.equal(report.parts.length,4)
 assert(!('tracks' in report))
 assert.equal((await call('particle_catalog',design)).exchange.format,'vision-rigid-events-1')
 const {project}=film
 await call('particle_catalog',{...catalog,project},/rigid alone/)
 await call('project',{name:project})
 const saved=await call('particle_video',{...catalog,...film})
 assert.deepEqual(saved.rigid,report)
 const read=name=>fs.readFileSync(path.join(home,project,name))
 const data=JSON.parse(read(film.name+'.json'))
 assert.equal(data.rigidTracks.length,4)
 assert.deepEqual(data.acts[0].set.motion,data.acts[1].set.motion)
 const original=await call('particles',{project,name:'originale',count:512,source:{
   rigidBodies:[{firstPart:7,position:[0,240,0],size:[240,240,240]}]}})
 // A fixed contact surface has no joint, but it still needs points.
 const stamp={seconds:.15,hz:100,bodies:[
  {id:'pad',position:[0,-.1,0],size:[1,.2,1],fixed:true,part:8},
  {id:'ball',position:[0,.13,0],radius:.1,part:7}],
  floor:null,contactWet:{body:'pad',radius:.03,depth:.01}}
 const wet=await call('particle_catalog',{rigid:stamp})
 assert.equal(wet.contact.contactWet.part,8)
 await call('particle_video',{project,name:'dry',rigid:stamp,shots:[{source:original.file,count:512}]},/contact part 8/)
 assert(!fs.existsSync(path.join(home,project,'dry.json')))
 const before=read(original.file)
 const unequal=await call('particles',{...partition,name:'varied',partition:{
   ...partition.partition,grid:undefined,cuts:cuts.rigid.fracture.cuts}})
 assert.equal(unequal.counts.length,6)
 assert.equal(unequal.counts.reduce((sum,n)=>sum+n,0),512)
 const binding={file:partition.partition.file,part:7,rigid:{...cuts.rigid,units:240}}
 const automatic=await call('particles',{project,name:'layout',partition:binding})
 assert.deepEqual(automatic.counts,unequal.counts)
 assert.deepEqual(read(automatic.file),read(unequal.file))
 const model={unit:'mm',frame:{center:[0,0,0],span:3750},
   parts:[{name:'block',at:[0,1000,0],size:[1000,1000,1000],density:4,part:7}]}
 const designed=await call('particles',{project,name:'layout-mm',partition:{
   file:binding.file,part:7,rigid:{design:model,fracture:cuts.rigid.fracture}}})
 assert.deepEqual(read(designed.file),read(unequal.file))
 const held=await call('particles',{project,name:'layout-held',partition:{...binding,rigid:{
   ...binding.rigid,bodies:[{...binding.rigid.bodies[0],position:[5,5,5],release:.05,track:[[0,0,1,0]]}]}}})
 assert.deepEqual(read(held.file),read(unequal.file))
 assert.deepEqual(before,read(original.file))
 await call('particles',{project,name:'err',partition:{...binding,grid:[2,1,1]}},/use only/)
 assert(!fs.existsSync(path.join(home,project,'assets','err.rvp')))
 const revised=await call('particle_video',{project,name:'unequal',shots:[unequal.shot],rigid:{...cuts.rigid,units:240}})
 assert.deepEqual(revised.rigid.fracture,irregular.fracture)
 const result=await call('particles',partition)
 assert.deepEqual(before,read(original.file))
 assert.equal(result.counts.reduce((a,b)=>a+b),512)
 await call('particles',partition,/exist|EEXIST|available|replace/i)
 const rigid={...catalog.rigid,fracture:{...catalog.rigid.fracture,firstPart:10}}
 await call('particle_video',{project,name:'mismatch',shots:[result.shot],rigid:catalog.rigid},/moving part/)
 assert(!fs.existsSync(path.join(home,project,'mismatch.json')))
 const copy=await call('particle_video',{project,name:'copy',shots:[result.shot],rigid})
 assert.deepEqual(copy.rigid.parts.map(p=>p.part),[10,11,12,13])
 assert.equal(copy.rigid.breaks[0].tick,77)
 assert(!copy.warnings.some(w=>w.includes('no sampled points')))
 console.log('Rigid MCP OK · guide, shared poses, design, partition, original preserved')
}finally{
 server.stdin.end()
 await exit
 fs.rmSync(home,{recursive:true,force:true})
}
