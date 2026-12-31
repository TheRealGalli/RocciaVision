// Compare two snapshots of the same progressive split, using only small read-only catalog calls.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Leggere la massa dei gruppi'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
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
const [first,end,read]=examples(text)
const field='rigid.groupInfo',path='/groupInfo/groups'
for(const name of [tool,'particle_video']){
 assert.ok((await call(help,{tool:name,field:'rigid'})).related.includes(field))
 for(const query of ['gruppi finali','massa dei gruppi','group mass','lavoro residuo per gruppo',
  'inerzia dei gruppi','group inertia','rigid.groupInfo.geometry','groupInfo','report.groupInfo','/rigid/groupInfo/groups/0/remaining','rigid.groupInfo.after']){
  const found=await call(help,{tool:name,query},name===tool&&query==='gruppi finali'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],query.endsWith('.after')?query:field)
  assert.deepEqual(found.hint.guide,{topic:'ai',section})
 }
}
for(const [query,target] of [['groups','fracture.mode'],['lavoro residuo','fracture.bonds.detail'],['shared tracks','motionInfo']])
 assert.equal((await call(help,{tool,query})).matches[0].fields[0],'rigid.'+target)

// Use the published fixture directly, without changing its units or enabling faces.
const guide=readFileSync(new URL('../../guides/granular.md',import.meta.url),'utf8')
const [{rigid}]=examples(guideSection(guide,'Distacco di gruppi'))
const [fracture]=examples(guide.split(/^#{2,3} Distacchi successivi$/m)[1])
rigid.fracture=fracture
assert.equal(fracture.bonds.detail,undefined)
const before=rigidCacheInfo()
const original=await call(run,{tool,args:{rigid},pick:['/breaks/0/tick','/breaks/1/tick']},'base')
assert.deepEqual(original.values,{'/breaks/0/tick':4,'/breaks/1/tick':22})
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,JSON.stringify([x,y]))
async function inspect(edit,key,parts,masses,tick){
 assert.equal(edit.base,'P')
 const data=await call(run,{...edit,base:original.ref},key)
 const info=store.read(data.ref).result.groupInfo
 assert.equal(info.unit,'solver')
 assert.equal(info.massSource,'mass')
 assert.deepEqual(data.values,{'/groupInfo/unit':'solver',[path]:info.groups})
 const {groups,opened}=info
 assert.equal(info.tick,tick)
 assert.equal(info.after,parts.length-1)
 assert.deepEqual(groups.map(g=>g.parts),parts)
 assert.equal(opened.faces,info.after)
 near(opened.absorbed,.29*opened.faces)
 const sum=k=>groups.reduce((s,g)=>s+g[k],0)
 near(sum('mass'),4)
 near(sum('absorbed')+opened.absorbed,info.absorbed)
 near(sum('remaining'),info.remaining)
 near(info.remaining+info.absorbed,.58)
 const {page}=await call(get,{...read,ref:data.ref},key+'Columns')
 assert.deepEqual(page.columns,['#','/mass','/remaining'])
 assert.deepEqual(page.value,groups.map((g,i)=>[i,g.mass,g.remaining]))
 page.value.forEach(([i,m,r])=>{
  near(m,masses[i])
  if(parts[i].length===1)assert.equal(r,0)
  else assert.ok(Math.abs(r-.229)<.001)
 })
 const literal=request(run,{tool,args:{rigid:{...rigid,groupInfo:edit.edits[0].value}},pick:edit.pick})
 assert.ok(literal>costs[key][0])
 return {ref:data.ref,literal}
}
const a=await inspect(first,'first',[[10],[11,12]],[.8,3.2],4)
const b=await inspect(end,'end',[[10],[11],[12]],[.8,2.4,.8],32)
const after=rigidCacheInfo()
const flow={calls,runs:after.runs-before.runs,hits:after.hits-before.hits}
assert.deepEqual(flow,{calls:3,runs:1,hits:2})
assert.equal(new Set([original.ref,a.ref,b.ref]).size,3)
assert.deepEqual((await call(get,{ref:original.ref,pick:['/groupInfo']})).missing,['/groupInfo'])
assert.deepEqual((await call(get,{ref:a.ref,path:path+'/1/parts'})).value,[11,12])
assert.deepEqual(store.read(original.ref).args,{rigid})
assert.deepEqual(rigidCacheInfo(),after)

// Separate control. Convert the initial state with non-unit length and mass scales.
const initial=await call(run,{tool,base:original.ref,edits:[
 {path:'/rigid/groupInfo',value:{after:0}},
 {path:'/rigid/exchange',value:{metresPerUnit:2,kilogramsPerUnit:3}}],path:'/groupInfo'})
assert.equal(initial.value.unit,'SI')
assert.equal(initial.value.tick,0)
assert.equal(initial.value.massSource,'mass')
assert.deepEqual(initial.value.groups.map(g=>g.parts),[[10,11,12]])
near(initial.value.mass,12)
near(initial.value.remaining,.58*12)
assert.equal(store.read(a.ref).result.groupInfo.unit,'solver')
assert.deepEqual(rigidCacheInfo(),{runs:after.runs,hits:after.hits+1})
console.log(JSON.stringify({definitions:bytes(published),costs,literalInputs:[a.literal,b.literal],flow}))
