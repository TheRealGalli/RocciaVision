// Request work for an existing velocity table. All scenes use a single tick in RAM.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Bilanci per velocità'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
function examples(title){
 const text=guideSection(guide,title)
 assert.ok(view(text).complete)
 return [...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
}
const [base]=examples('Confrontare due velocità di impatto')
const [start,edit,read]=examples(section)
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
// Include the dimensional comparison in discovery, without executing it.
registerShapeTools((name,title,description,properties,required)=>{
 if(name==='design_3d')tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}})
},{txt})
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
const field='rigid.compare.workInfo'
for(const name of [tool,'particle_video']){
 const parent=await call(help,{tool:name,field:'rigid.compare'})
 assert.ok(parent.related.includes(field))
 const note=await call(help,{tool:name,field})
 assert.deepEqual(note.guide,{topic:'ai',section})
 assert.match(note.description,/rigid.fracture.*rigid.workInfo.*selected launch/)
}
for(const query of ['bilanci per velocità','energy by speed','rigid.compare.workInfo:true','compare.workInfo',
 '/rigid/compare/workInfo','/compare/rows/1/workInfo','/rigid/compare/rows/1/workInfo/absorbed',
 'report.compare.rows[1].workInfo.dissipated','/compare/rows/0/workInfo/unit']){
 const found=await call(help,{query},query==='bilanci per velocità'?'lookup':undefined)
 assert.deepEqual(found.matches.slice(0,2).map(m=>m.tool).sort(),[tool,'particle_video'])
 for(const m of found.matches.slice(0,2))assert.equal(m.fields[0],field,query)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
}
for(const query of ['workInfo','rigid.workInfo','/workInfo/absorbed','bilancio energetico']){
 const found=await call(help,{query})
 assert.equal(found.matches[0]?.fields[0],'rigid.workInfo',query)
 assert.equal(found.hint.guide.section,'Bilancio del lavoro di frattura')
}
assert.equal((await call(help,{query:'/compare/rows/0/massKg'})).matches[0].tool,'design_3d')
assert.equal((await call(help,{query:'/compare/rows/0/skipped'})).matches[0].fields[0],'rigid.compare')
assert.equal(calls,0)

assert.deepEqual([start.base,edit.base,read.ref],['B','R','W'])
assert.deepEqual(edit.edits,[{path:'/rigid/compare/workInfo',value:true}])
const original=await call(run,base,'base')
const before=rigidCacheInfo()
const series=await call(run,{...start,base:original.ref},'series')
assert.equal(series.value,1)
const built=rigidCacheInfo()
const seriesRuns=built.runs-before.runs
assert.equal(seriesRuns,3)
const work=await call(run,{...edit,base:series.ref},'work')
assert.equal(work.value,'solver')
const after=rigidCacheInfo()
assert.equal(after.runs,built.runs)
const {page}=await call(get,{...read,ref:work.ref},'columns')
const all=await call(get,{ref:work.ref,path:read.path},'rows')
assert.deepEqual(rigidCacheInfo(),after)
assert.equal(calls,3)
assert.equal(page.total,4)
assert.deepEqual(page.columns,['#',...read.columns])
assert.equal(all.value.length,4)
assert.ok(costs.columns[2]<costs.rows[2])
const plain=store.read(series.ref),withWork=store.read(work.ref)
const expected=structuredClone(plain.args)
expected.rigid.compare.workInfo=true
assert.deepEqual(withWork.args,expected)
assert.equal(withWork.result.workInfo,undefined)
assert.equal(plain.result.workInfo,undefined)
assert.deepEqual(plain.result.compare.rows,all.value.map(({workInfo,...row})=>row))
const literal=request(run,{tool,args:expected,path:edit.path})
assert.ok(literal>costs.work[0])
const speeds=[12,20,-19,20]
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' != '+y)
function verify(rows,scale){
 assert.deepEqual(rows.map(r=>r.value),speeds)
 assert.deepEqual(rows[1],rows[3])
 assert.equal(rows[2].first,null)
 for(const [i,{value,workInfo:w}] of rows.entries()){
  const available=value>0 ? .28125*value**2 : 0
  const absorbed=Math.min(100,available),extra=available-absorbed
  assert.equal(w.unit,scale===1?'solver':'SI')
  assert.equal(w.mode,'peak')
  assert.equal(w.eligible,value>0?1:0)
  assert.equal(w.hits,w.eligible)
  near(w.normal,w.limited+w.available)
  near(w.available,w.absorbed+w.separation+w.dissipated)
  near(w.limited,0)
  near(w.skipped,0)
  for(const [k,v] of Object.entries({available,absorbed,separation:.25*extra,dissipated:.75*extra}))near(w[k],v*scale)
  if(scale===1)assert.deepEqual(page.value[i],[i,value,w.available,w.absorbed,w.separation,w.dissipated])
 }
}
verify(all.value,1)

// Check both switches independently and together. Reproject the same
// launches in joules with an empty event list, including duplicate speeds.
const single=await call(run,{tool,base:series.ref,edits:[{path:'/rigid/workInfo',value:true}],path:'/workInfo'})
assert.deepEqual(single.value,all.value[series.value].workInfo)
assert.deepEqual(store.read(single.ref).result.compare,plain.result.compare)
const metric=await call(run,{tool,base:work.ref,edits:[{path:'/rigid',ops:[
 ['/workInfo',true],['/eventLimit',0],['/exchange',{metresPerUnit:2,kilogramsPerUnit:3}]
]}],path:'/workInfo'})
const projected=store.read(metric.ref).result
assert.deepEqual(projected.events,[])
verify(projected.compare.rows,12)
assert.deepEqual(metric.value,projected.compare.rows[series.value].workInfo)
assert.deepEqual(store.read(work.ref).result.compare.rows,all.value)
assert.deepEqual(store.read(series.ref).args,plain.args)
const end=rigidCacheInfo()
assert.equal(end.runs,built.runs)
assert.equal(calls,5)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,seriesRuns,projectionRuns:end.runs-built.runs,
 cacheHits:end.hits-built.hits,table:page.value,calls}))
