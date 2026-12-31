// Exercise the documented correction, using only small read-only catalog calls.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Correggere una rotazione rapida'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,read,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const tools=[],tool='particle_catalog',store=memory(),costs={}
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number'),txt=v=>({type:'text',text:JSON.stringify(v)})
let calls=0
registerParticles((name,title,description,properties,required,handler,readOnly)=>{
 const t={name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}
 if(name===tool){
  assert.equal(readOnly,true)
  t.run=args=>{
   assert.deepEqual(Object.keys(args),['rigid'])
   assert.ok(++calls<=4)
   return handler(args)
  }
 }
 tools.push(t)
},{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt,store)
const [help,run,get]=published
const request=(t,args)=>bytes({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args}})+1
async function call(t,args,key){
 valid(t.inputSchema,args)
 const content=await t.run(args)
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 if(key){
  const i=request(t,args),o=bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1
  costs[key]=[i,o,i+o]
 }
 return data
}
// Measure only the two catalog requests in the guide, before the controls
// change the physics. These are process counters, outside the MCP payload.
const delta=(a,b)=>({runs:b.runs-a.runs,hits:b.hits-a.hits})
const before=rigidCacheInfo()
const first=await call(run,start,'start')
const afterFirst=rigidCacheInfo()
assert.deepEqual(delta(before,afterFirst),{runs:1,hits:0})
const warning=first.values['/warnings'][0],sampling=first.values['/sampling']
assert.match(warning,/^Rotation may exceed half a turn per sample\./)
assert.equal(first.notices['/warnings'],1)
assert.ok(Math.abs(sampling.peakRadPerSec-80)<1e-6)
assert.equal(sampling.recommendedFps,30)
assert.equal(sampling.poses,4)
const inspect=ref=>({...read,ref})
assert.deepEqual((await call(get,inspect(first.ref),'cached')).values['/sampling'],sampling)
assert.equal(edit.base,edit.edits[0].from)
const correct=ref=>({...edit,base:ref,edits:edit.edits.map(e=>({...e,from:ref}))})
assert.deepEqual(rigidCacheInfo(),afterFirst) // vision_get only read the snapshot
const revised=await call(run,correct(first.ref),'edit')
const afterEdit=rigidCacheInfo()
const guideFlow={calls,...delta(before,afterEdit)}
assert.deepEqual(delta(afterFirst,afterEdit),{runs:0,hits:1})
assert.deepEqual(guideFlow,{calls:2,runs:1,hits:1})
assert.notEqual(first.ref,revised.ref)
const {values}=revised
assert.deepEqual(values['/warnings'],[])
assert.equal(revised.notices,undefined)
assert.deepEqual((await call(get,inspect(revised.ref))).missing,['/sampling'])
assert.deepEqual(rigidCacheInfo(),afterEdit)
const original=store.read(first.ref),changed=store.read(revised.ref)
assert.deepEqual(original.args,start.args)
assert.deepEqual(changed.args.rigid,{...original.args.rigid,fps:sampling.recommendedFps})
assert.equal(changed.result.hz,original.result.hz)
assert.equal(values['/fps'],sampling.recommendedFps)
assert.equal(values['/poses'],sampling.poses)
assert.equal(original.result.poses,3)
assert.equal(changed.result.diagnostics.limitedTicks,0)
assert.ok(changed.result.diagnostics.maxSubsteps>1)
assert.deepEqual(changed.result.diagnostics,original.result.diagnostics)
const literal=request(run,{tool,args:changed.args,pick:edit.pick})
assert.ok(literal>costs.edit[0])

// Two ticks. Already sampling every tick, so no higher fps fits this hz.
const blocked=await call(run,{tool,base:first.ref,edits:[{path:'/rigid/hz',value:20}],path:'/sampling'})
assert.equal(blocked.value.reason,'hz')
assert.equal(blocked.value.recommendedFps,undefined)
await assert.rejects(call(run,correct(blocked.ref)),/Path not found/)
await assert.rejects(call(run,correct(revised.ref)),/Path not found/)
assert.equal(calls,3)

// Force a separate substep warning at the already corrected pose rate.
const limited=await call(run,{tool,base:revised.ref,edits:[{path:'/rigid/maxSubsteps',value:1}],path:'/warnings'})
assert.equal(limited.value.length,1)
assert.match(limited.value[0],/Substep limit/)
assert.ok(store.read(limited.ref).result.diagnostics.limitedTicks>0)
for(const name of [tool,'particle_video']){
 const root=await call(help,{tool:name,field:'rigid'})
 for(const [field,queries] of [
  ['rigid.fps',[warning,'Rotation may exceed half a turn per sample.','mezzo giro','rigid.fps',
   'fps must divide hz and be in 1..480','/sampling','report.sampling','/sampling/recommendedFps','/rigid/sampling/reason','peakRadPerSec']],
  ['rigid.hz',['rigid.hz','frequenza fisica']],
  ['rigid.maxSubsteps',[limited.value[0],'/diagnostics/limitedTicks','/rigid/diagnostics/maxSubsteps']]
 ]){
  assert.ok(root.related.includes(field))
  for(const query of queries){
   const found=await call(help,{tool:name,query},name===tool&&query==='mezzo giro'?'help':undefined)
   assert.equal(found.matches[0].fields[0],field)
   assert.deepEqual(found.hint.guide,{topic:'ai',section})
   if(field==='rigid.fps')assert.ok(found.hint.description.includes('/sampling/recommendedFps'))
  }
 }
}
assert.equal((await call(help,{tool,query:'hz'})).hint,undefined) // contact.hz is also declared
assert.equal(calls,4)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,values,sampling,warning,reason:blocked.value.reason,guideFlow,totalCalls:calls}))
