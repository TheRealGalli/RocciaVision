// Reuse one rigid fracture result with and without a work report. No project I/O.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Bilancio del lavoro di frattura'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const text=guideSection(guide,section)
assert.ok(view(text).complete)
const examples=text=>[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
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
   assert.ok(++calls<=5)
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
const [start,speed]=examples(guideSection(guide,'Confrontare due velocità di impatto'))
const [edit,read]=examples(text)
const field='rigid.workInfo'
const energy=['normal','limited','available','skipped','absorbed','separation','dissipated']
for(const name of [tool,'particle_video']){
 assert.ok((await call(help,{tool:name,field:'rigid'})).related.includes(field))
 const direct=await call(help,{tool:name,field})
 assert.deepEqual(direct.guide,{topic:'ai',section})
 assert.match(direct.description,/rigid.fracture.*normal = limited \+ available.*skipped is included in dissipated/)
 for(const query of ['bilancio energetico','lavoro disponibile','energia dissipata','work balance','energy balance',
  'rigid.workInfo:true','report.workInfo','/rigid/workInfo','/rigid/workInfo/dissipated',
  ...['unit','mode','eligible','hits',...energy].map(k=>'/workInfo/'+k)]){
  const found=await call(help,{tool:name,query},name===tool&&query==='bilancio energetico'?'lookup':undefined)
  assert.equal(found.matches[0]?.fields[0],field,query)
  assert.deepEqual(found.hint.guide,direct.guide)
 }
}
// Keep the local work field and the residual capacity of a bond distinct.
for(const [query,target] of [['ripartizione del lavoro','fracture.bonds.distributed'],
 ['lavoro residuo','fracture.bonds.detail'],['lavoro residuo per gruppo','groupInfo']]){
 assert.equal((await call(help,{tool,query})).matches[0]?.fields[0],'rigid.'+target)
}
assert.equal(calls,0)
assert.deepEqual(edit.edits,[{path:'/rigid/workInfo',value:true}])
assert.equal(edit.path,'/workInfo')
assert.equal(edit.base,'R')
assert.equal(read.ref,'W')
const low=await call(run,start,'low')
const before=rigidCacheInfo()
const high=await call(run,{...speed,base:low.ref},'high')
const base=store.read(high.ref)
assert.equal(base.args.rigid.bodies[0].velocity[0],20)
const ledger=await call(run,{...edit,base:high.ref},'work')
const after=rigidCacheInfo()
const flow={runs:after.runs-before.runs,hits:after.hits-before.hits}
assert.deepEqual(flow,{runs:1,hits:1})
const changed=store.read(ledger.ref)
assert.deepEqual(changed.args,{rigid:{...base.args.rigid,workInfo:true}})
assert.notEqual(high.ref,ledger.ref)
const literal=request(run,{tool,args:changed.args,path:edit.path})
assert.ok(literal>costs.work[0])
const {workInfo,...unchanged}=changed.result
assert.deepEqual(unchanged,base.result)
assert.deepEqual(ledger.value,workInfo)
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' != '+y)
function verify(w,scale){
 assert.equal(w.unit,scale===1?'solver':'SI')
 assert.equal(w.mode,'peak')
 assert.equal(w.eligible,1)
 assert.equal(w.hits,base.result.damage.hits)
 assert.equal(w.hits,1)
 near(w.normal,w.limited+w.available)
 near(w.available,w.absorbed+w.separation+w.dissipated)
 assert.ok(w.skipped>=0&&w.skipped<=w.dissipated)
 // Reduced mass 0.75, restitution 0.5. One quarter of the excess
 // above the 100-unit threshold goes into fragment motion.
 near(w.normal,.5*.75*20**2*(1-.5**2)*scale)
 near(w.limited,0)
 near(w.available,112.5*scale)
 near(w.absorbed,100*scale)
 near(w.absorbed,base.result.damage.absorbed*scale)
 near(w.separation,3.125*scale)
 near(w.dissipated,9.375*scale)
 near(w.skipped,0)
}
verify(workInfo,1)
assert.deepEqual((await call(get,{ref:high.ref,pick:[edit.path]})).missing,[edit.path])
const scalarRead=await call(get,{...read,ref:ledger.ref},'scalar')
near(scalarRead.value,9.375)
assert.deepEqual(rigidCacheInfo(),after)
// Independent display control. 3 kg per mass unit and 2 m per length
// unit multiply all work by 12, including with an empty event preview.
const si=await call(run,{tool,base:ledger.ref,edits:[{path:'/rigid',ops:[
 ['/eventLimit',0],['/exchange',{metresPerUnit:2,kilogramsPerUnit:3}]
]}],path:edit.path})
verify(si.value,12)
assert.deepEqual(store.read(si.ref).result.events,[])
assert.equal(store.read(ledger.ref).result.workInfo.unit,'solver')
assert.equal(store.read(high.ref).result.workInfo,undefined)
assert.deepEqual(rigidCacheInfo(),{runs:after.runs,hits:after.hits+1})
// A caller interested only in dissipation can select it on the first run.
const one=await call(run,{...edit,base:high.ref,path:read.path},'direct')
near(one.value,scalarRead.value)
assert.ok(costs.direct[2]<costs.work[2])
assert.deepEqual(rigidCacheInfo(),{runs:after.runs,hits:after.hits+2})
assert.equal(calls,5)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,flow,workInfo,calls}))
