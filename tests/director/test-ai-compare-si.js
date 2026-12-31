// Read SI columns from one cached table. Only one-tick catalogs run, entirely in RAM.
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

const section='Velocità e impulsi in SI'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
function examples(title){
 const text=guideSection(guide,title)
 assert.ok(view(text).complete)
 return [...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
}
const [base]=examples('Confrontare due velocità di impatto')
const [start]=examples('Bilanci per velocità')
const [edit,read,direct]=examples(section)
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
   assert.ok(++calls<=7)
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
const field='rigid.compare.si'
for(const name of [tool,'particle_video']){
 const parent=await call(help,{tool:name,field:'rigid.compare'})
 assert.ok(parent.related.includes(field))
 assert.ok(parent.related.includes('rigid.compare.workInfo'))
 const note=await call(help,{tool:name,field})
 assert.deepEqual(note.guide,{topic:'ai',section})
 assert.match(note.description,/rigid.design.*metresPerUnit.*kilogramsPerUnit.*workInfo/)
}
for(const query of ['velocità in SI','SI velocities','rigid.compare.si:true','compare.si','/rigid/compare/si',
 'report.compare.rows[1].si','/compare/rows/2/si/firstSpeedMps','/rigid/compare/rows/3/si/firstImpulseNs',
 '/si/peakJ','valueMps','compare.rows[].si.remainingJ']){
 const found=await call(help,{query},query==='velocità in SI'?'lookup':undefined)
 assert.deepEqual(found.matches.slice(0,2).map(m=>m.tool).sort(),[tool,'particle_video'])
 for(const m of found.matches.slice(0,2))assert.equal(m.fields[0],field,query)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
}
for(const [query,target] of [['/compare/rows/0/peak','rigid.compare'],['/compare/rows/0/workInfo/unit','rigid.compare.workInfo'],
 ['workInfo','rigid.workInfo'],['/compare/rows/0/massKg','compare']])
 assert.equal((await call(help,{query})).matches[0]?.fields[0],target,query)
assert.equal(calls,0)

assert.deepEqual([start.base,edit.base,read.ref],['B','R','S'])
const original=await call(run,base,'base')
const before=rigidCacheInfo()
const series=await call(run,{...start,base:original.ref},'series')
const raw=store.read(series.ref).result.compare.rows
assert.deepEqual(raw.map(r=>r.value),[12,20,-19,20])
const built=rigidCacheInfo()
assert.equal(built.runs-before.runs,3)
const metric=await call(run,{...edit,base:series.ref},'metric')
assert.equal(metric.value,40)
const projected=rigidCacheInfo()
assert.equal(projected.runs,built.runs)
const {page}=await call(get,{...read,ref:metric.ref},'columns')
const all=await call(get,{ref:metric.ref,path:read.path},'rows')
// If the caller already knows the row count, four direct pointers
// retrieve exactly the same fields as the projection.
const pick=raw.map((_,i)=>'/compare/rows/'+i+'/si')
const selected=await call(get,{ref:metric.ref,pick},'pick')
assert.deepEqual(pick.map(path=>selected.values[path]),all.value.map(r=>r.si))
assert.deepEqual(rigidCacheInfo(),projected)
assert.equal(calls,3)
assert.equal(page.total,4)
assert.deepEqual(page.columns,['#',...read.columns])
assert.equal(all.value.length,4)
assert.ok(costs.columns[2]<costs.rows[2])
assert.ok(costs.columns[2]<costs.pick[2])
const expected=store.read(series.ref).args
expected.rigid.compare.si=true
expected.rigid.exchange={metresPerUnit:2,kilogramsPerUnit:3}
assert.deepEqual(store.read(metric.ref).args,expected)
const literal=request(run,{tool,args:expected,path:edit.path})
assert.ok(literal>costs.metric[0])
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' != '+y)
function verify(rows,length,mass,withWork){
 const energy=length**2*mass
 assert.deepEqual(rows[1],rows[3])
 for(const [i,{si,workInfo,...row}] of rows.entries()){
  assert.deepEqual(row,raw[i])
  // Reduced mass 0.75, restitution 0.5. Compute impulse and work
  // from the fixture, independently of the unscaled report.
  const v=row.value,hit=v>0,loss=hit ? .28125*v**2 : 0
  near(si.valueMps,v*length)
  if(hit){
   near(si.firstSpeedMps,v*length)
   near(si.firstImpulseNs,1.125*v*length*mass)
  }else{
   assert.equal(si.firstSpeedMps,null)
   assert.equal(si.firstImpulseNs,null)
  }
  near(si.peakJ,loss*energy)
  near(si.remainingJ,Math.max(0,100-loss)*energy)
  if(withWork){
   assert.equal(workInfo.unit,'SI')
   near(workInfo.available,si.peakJ)
  }else{
   assert.equal(workInfo,undefined)
   assert.deepEqual(page.value[i],[i,si.valueMps,si.firstSpeedMps,si.firstImpulseNs,si.peakJ,si.remainingJ])
  }
 }
}
verify(all.value,2,3,false)

// One round trip if the four indices are known in advance.
assert.deepEqual(direct,{tool,base:'R',edits:edit.edits,pick})
const once=await call(run,{...direct,base:series.ref},'once')
assert.deepEqual(once.values,selected.values)
assert.equal(rigidCacheInfo().runs,built.runs)
assert.ok(costs.once[2]<costs.metric[2]+costs.columns[2])

// Changing scales and adding work only changes projections.
const next=await call(run,{tool,base:metric.ref,edits:[{path:'/rigid',ops:[
 ['/eventLimit',0],['/compare/workInfo',true],['/exchange',{metresPerUnit:.5,kilogramsPerUnit:4}]
]}],path:'/compare/rows/1/si'})
const together=store.read(next.ref).result
assert.deepEqual(together.events,[])
verify(together.compare.rows,.5,4,true)
assert.deepEqual(store.read(metric.ref).result.compare.rows,all.value)
assert.deepEqual(store.read(series.ref).result.compare.rows,raw)
const end=rigidCacheInfo()
assert.equal(end.runs,built.runs)
// The open rigid object passes structural validation. Its scale
// requirements are enforced by the engine before any simulation.
const incomplete={tool,base:metric.ref,edits:[{path:'/rigid/exchange/kilogramsPerUnit',remove:true}]}
const draft=await call(run,{...incomplete,validateOnly:true})
assert.equal(draft.valid,true)
assert.equal(draft.engineChecked,false)
assert.equal(calls,5)
await assert.rejects(call(run,{tool,base:draft.ref}),/metresPerUnit.*kilogramsPerUnit/)
assert.equal(rigidCacheInfo().runs,built.runs)

// Native SI velocities with millimetre geometry. There is no fracture.
const native=await call(run,{tool,args:{rigid:{design:{unit:'mm',parts:[
 {name:'box',at:[0,0,0],size:[100,100,100],density:1000}
]},seconds:.01,hz:100,fps:100,floor:null,gravity:[0,0,0],compare:{body:'box',axis:'x',values:[-2,0],si:true}}},
 path:'/compare/rows'})
assert.deepEqual(native.value.map(row=>row.si),[-2,0].map(valueMps=>({
 valueMps,firstSpeedMps:null,firstImpulseNs:null,peakJ:null,remainingJ:null
})))
assert.equal(calls,7)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,seriesRuns:built.runs-before.runs,
 projectionRuns:end.runs-built.runs,cacheHits:end.hits-built.hits,table:page.value,calls}))
