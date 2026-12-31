// Four ticks. Test the read-only catalog and the portable table in RAM.
import assert from 'node:assert/strict'
import {rigidCacheInfo,rigidScene} from '../../engine/rigid-scene.js'
import {rigidMotion} from '../../engine/core/rigid-player.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {bytes} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const tool='particle_catalog',tools=[],costs={}
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number'),txt=v=>({type:'text',text:JSON.stringify(v)})
let calls=0
registerParticles((name,title,description,properties,required,handler,readOnly)=>{
 const t={name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}
 if(name===tool){
  assert.equal(readOnly,true)
  t.run=args=>{
   assert.deepEqual(Object.keys(args),['rigid'])
   assert.ok(++calls<=2)
   return handler(args)
  }
 }
 tools.push(t)
},{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt)
const [help,run,get]=published
async function call(t,args,key){
 valid(t.inputSchema,args)
 const content=await t.run(args)
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 if(key){
  const i=bytes({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args}})+1
  const o=bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1
  costs[key]=[i,o,i+o]
 }
 return data
}
const field='rigid.motionInfo',path='/motionInfo'
for(const name of [tool,'particle_video']){
 const parent=await call(help,{tool:name,field:'rigid'})
 assert.ok(parent.related.includes(field))
 for(const query of ['rigidMotion','--motion --compact','tracce condivise',path,'/rigid/motionInfo/tracks/0','expandedPoses']){
  const found=await call(help,{tool:name,query},name===tool&&query==='rigidMotion'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],field)
  assert.equal(found.hint.guide.section,'Riprodurre il movimento in un altro programma')
 }
}
assert.equal((await call(help,{query:'compact'})).matches[0].tool,'particles')

const rigid={seconds:.04,hz:100,fps:25,gravity:[0,0,0],floor:null,eventLimit:0,
 bodies:[{id:'pad',size:[1,1,1],position:[0,0,0],mass:4},
  {id:'init',radius:.06,position:[.58,0,0],velocity:[-1,0,0]},
  {id:'fixed',part:7,radius:.1,position:[3,0,0],fixed:true}],
 fracture:{body:'pad',mode:'groups',firstPart:10,progressive:true,accumulate:true,
  cuts:[[],[.2,.5,.8],[]],bonds:{radius:.025},energyPerArea:.3}}
const before=rigidCacheInfo()
const original=await call(run,{tool,args:{rigid},path:'/breaks/0/groups'},'original')
assert.deepEqual(original.value,[[10,11],[12,13]])
const {ref,value}=await call(run,{tool,base:original.ref,edits:[{path:'/rigid/motionInfo',value:true}],path},'add')
assert.deepEqual((await call(get,{ref:original.ref,pick:[path]})).missing,[path])
assert.deepEqual((await call(get,{ref,path:path+'/tracks'},'tracks')).value,value.tracks)
assert.deepEqual((await call(get,{ref,path},'info')).value,value)
const after=rigidCacheInfo()
assert.equal(calls,2)
assert.deepEqual([after.runs-before.runs,after.hits-before.hits],[1,1])

// Two separate physical groups still have identical curves at this instant.
// The compact format shares those curves, including track index zero.
const doc=rigidMotion(await rigidScene(rigid),{compact:true})
const partsAt=i=>doc.parts.filter(p=>p.track===i).map(p=>p.part)
const tracks=doc.tracks.map((_,i)=>partsAt(i))
assert.deepEqual(tracks,[[10,11,12,13],[0]])
assert.deepEqual(partsAt(undefined),[7])
const counts=doc.tracks.map(t=>t.poses.length)
assert.deepEqual(value,{tracks,still:[7],clocks:doc.clocks.length,
 poses:counts.reduce((sum,n)=>sum+n,0),expandedPoses:counts.reduce((sum,n,i)=>sum+n*tracks[i].length,0)})
console.log(JSON.stringify({definitions:bytes(published),costs,value,calls,runs:after.runs-before.runs,hits:after.hits-before.hits}))
