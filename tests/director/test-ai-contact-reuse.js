// Exercise the AI guide verbatim. Only the read-only rigid catalog branch
// is registered. Observe the same Node process outside the MCP payloads.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {registerParticles} from '../../mcp/particles.js'
import {valid} from '../../mcp/stdio.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {bytes,view} from '../../mcp/ai-view.js'

const text=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const section=guideSection(text,'Confrontare due impronte sullo stesso urto')
assert.ok(view(section).complete)
const steps=[...section.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
assert.equal(steps.length,5)
const tool='particle_catalog',tools=[],store=memory()
const txt=v=>({type:'text',text:JSON.stringify(v)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
let calls=0
registerParticles((name,title,description,properties,required,handler,readOnly)=>{
 if(name!==tool)return
 assert.equal(readOnly,true)
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){
   assert.deepEqual(Object.keys(args),['rigid'])
   assert.ok(++calls<=4)
   return handler(args)
  }})
},{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt,store)
const [,run,get]=published
const snapshots=new Map(),costs=[],samples=[]
const snapshot=ref=>{
 const entry=store.read(ref)
 return {input:entry.args,output:entry.result}
}
async function send(target,args){
 valid(target.inputSchema,args)
 const id=costs.length+1
 const request=payload=>bytes({jsonrpc:'2.0',id,method:'tools/call',params:{name:target.name,arguments:payload}})+1
 const content=await target.run(args)
 samples.push(rigidCacheInfo())
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 const cost={in:request(args),out:bytes({jsonrpc:'2.0',id,result:{content,isError:false}})+1}
 if(target===run){
  assert.ok(data.ref&&!snapshots.has(data.ref))
  const snap=snapshot(data.ref)
  snapshots.set(data.ref,snap)
  // Cost of the identical selection with the exact prepared literal.
  // Never run the four catalog commands a second time for accounting.
  const {edits,base,...literal}=args
  cost.literal=request({...literal,args:snap.input})
 }
 costs.push(cost)
 return data
}
const before=rigidCacheInfo()
const r=await send(run,steps[0])
assert.ok(r.value>0)
assert.ok(r.notices['/warnings']>0)
const a=await send(run,{...steps[1],base:r.ref})
const b=await send(run,{...steps[2],base:a.ref})
assert.equal(a.value,2)
assert.equal(b.value,4)
const diff=await send(get,{...steps[3],ref:b.ref,compare:a.ref})
assert.equal(calls,3)
assert.equal(diff.changes.length,1)
assert.equal(diff.changes[0].path,'/contact/contactWet/radius')
assert.equal(diff.changes[0].delta,2)
const si=await send(run,{...steps[4],base:b.ref})
assert.equal(calls,4)
const after=samples.at(-1)
const delta=(a,b)=>({runs:b.runs-a.runs,hits:b.hits-a.hits})
const measured=delta(before,after)
const perCall=samples.map((sample,i)=>delta(i?samples[i-1]:before,sample))
// Standalone cold process. The comparison reads only the stored JSON.
assert.deepEqual(measured,{runs:1,hits:3})
assert.deepEqual(perCall.map(c=>[c.runs,c.hits]),[[1,0],[0,1],[0,1],[0,0],[0,1]])
for(const {output} of snapshots.values()){
 for(const field of ['runs','hits','rigidCacheInfo']){
  assert.ok(!Object.hasOwn(output,field))
  assert.ok(!Object.hasOwn(output.diagnostics,field))
 }
}
for(const [ref,expected] of snapshots)assert.deepEqual(snapshot(ref),expected)
const [root,first,second,metric]=[...snapshots.values()]
assert.deepEqual(root.output.events,[])
assert.equal(root.input.rigid.eventLimit,0)
assert.equal(root.output.contact,undefined)
assert.equal(root.input.rigid.contactWet,undefined)
assert.equal(first.input.rigid.contactWet.radius,.02)
assert.equal(second.input.rigid.contactWet.radius,.04)
assert.equal(first.output.events.length,1)
assert.equal(first.output.contact.event,0)
assert.equal(first.output.contact.body,'ball')
assert.equal(first.output.contact.sampleTime,first.output.events[0].time)
assert.deepEqual(first.output.events,second.output.events)
assert.deepEqual(first.output.contact.contactWet.center,second.output.contact.contactWet.center)
assert.deepEqual(first.output.contact.contactWet.normal,second.output.contact.contactWet.normal)
for(const entry of [root,first,second]){
 assert.equal(entry.input.rigid.exchange,undefined)
 assert.equal(entry.output.exchange,undefined)
}
const {exchange,...same}=metric.output
assert.deepEqual(same,second.output)
assert.deepEqual(metric.input.rigid.contactWet,second.input.rigid.contactWet)
const raw=second.output.events[0],hit=exchange.events[0]
assert.equal(hit.time,raw.time)
assert.equal(hit.speedMps,raw.speed*.5)
assert.equal(hit.impulseNs,raw.impulse*1.5)
assert.deepEqual(hit.pointMetres,raw.point.map(x=>x*.5))
assert.deepEqual(si.values,{'/exchange/events/0/speedMps':hit.speedMps,'/exchange/events/0/impulseNs':hit.impulseNs})
assert.equal(calls,4)
const total=costs.reduce((sum,c)=>sum+c.in+c.out,0)
const literal=costs.reduce((sum,c)=>sum+(c.literal??c.in)+c.out,0)
assert.ok(total<literal)
console.log(JSON.stringify({calls,cache:{before,after,measured,perCall},bytesWithLF:costs,total,literal,
 metric:si.values,time:hit.time,guide:bytes(section)}))
