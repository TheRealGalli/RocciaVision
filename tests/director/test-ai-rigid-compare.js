// Compare signed launch speeds and apply one by index in the read-only catalog.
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

const section='Serie di velocità iniziali'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
function examples(title){
 const text=guideSection(guide,title)
 assert.ok(view(text).complete)
 return [...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
}
const [base]=examples('Confrontare due velocità di impatto')
const [start,read,edit]=examples(section)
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
   assert.ok(++calls<=3)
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
const field='rigid.compare'
for(const name of [tool,'particle_video']){
 assert.ok((await call(help,{tool:name,field:'rigid'})).related.includes(field))
 for(const query of ['compare','confronto velocità','velocity sweep','/compare/rows','/compare/rows/1/first/time']){
  const found=await call(help,{tool:name,query},name===tool&&query==='confronto velocità'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],field)
  assert.deepEqual(found.hint.guide,{topic:'ai',section})
 }
}
for(const query of ['rigid.compare','compare speeds','/rigid/compare/rows/0/value','/compare/rows/0/first/impulse','report.compare.rows[0].peak']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],field)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
}
const parent=await call(help,{tool,field})
for(const key of ['body','axis','values','apply']){
 assert.ok(parent.related.includes(field+'.'+key))
 assert.equal((await call(help,{tool,field:field+'.'+key})).guide.section,section)
}
for(const query of ['rigid.compare.apply','/rigid/compare/apply']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],field+'.apply')
 assert.match(found.hint.description,/index/)
}
for(const query of ['compare.apply','/compare/rows/0/massKg','design_3d.compare']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].tool,'design_3d')
 assert.equal(found.hint.guide.topic,'design-3d')
}
assert.equal(calls,0)
assert.equal(start.base,'B')
assert.equal(edit.base,read.ref)
assert.deepEqual(edit.edits,[{path:'/rigid/compare/apply',value:1}])
const original=await call(run,base,'base')
const before=rigidCacheInfo().runs
const initial=await call(run,{...start,base:original.ref},'series')
const seriesRuns=rigidCacheInfo().runs-before
assert.equal(seriesRuns,3)
const {page}=await call(get,{...read,ref:initial.ref},'columns')
const rows=await call(get,{ref:initial.ref,path:read.path},'rows')
assert.equal(calls,2)
const revised=await call(run,{...edit,base:initial.ref},'apply')
// Only the new selection needs full pose capture. Reuse the other rows.
const applyRuns=rigidCacheInfo().runs-before-seriesRuns
assert.equal(applyRuns,1)
assert.equal(calls,3)
assert.equal(new Set([original.ref,initial.ref,revised.ref]).size,3)
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' != '+y)
const expected=structuredClone(base.args)
expected.rigid.bodies[0].id='hammer'
expected.rigid.compare={body:'hammer',axis:'x',values:[12,20,-19]}
const selected=structuredClone(expected)
selected.rigid.compare.apply=1
assert.deepEqual(store.read(original.ref).args,base.args)
assert.deepEqual(store.read(initial.ref).args,expected)
assert.deepEqual(store.read(revised.ref).args,selected)
const literal=[request(run,{tool,args:expected,pick:start.pick}),request(run,{tool,args:selected,pick:edit.pick})]
assert.ok(costs.series[0]<literal[0]&&costs.apply[0]<literal[1])
assert.equal(initial.values['/compare/apply'],0)
near(initial.values['/events/0/time'],.8/12)
near(initial.values['/damage/peak'],40.5)
assert.equal(revised.values['/compare/apply'],1)
near(revised.values['/events/0/time'],.04)
near(revised.values['/breaks/0/detachedAt'],.1)
assert.equal(store.read(initial.ref).result.breaks.length,0)
assert.deepEqual(store.read(revised.ref).result.compare.rows,rows.value)
assert.equal(page.total,3)
assert.equal(page.value.length,3)
assert.deepEqual(page.columns,['#',...read.columns])
for(const [i,v] of expected.rigid.compare.values.entries()){
 const row=rows.value[i]
 const [index,speed,time,impulse,peak,breaks,detachedAt]=page.value[i]
 assert.deepEqual([index,speed],[i,v])
 assert.equal(row.impacts,v>0?1:0)
 assert.equal(row.limitedTicks,1)
 assert.equal(row.skipped,0)
 assert.equal(row.exhausted,0)
 if(v>0){
  near(time,.8/v)
  near(impulse,1.125*v)
  near(row.first.speed,v)
  assert.deepEqual([row.first.a,row.first.b].sort(),['hammer','lastra'])
 }else{
  assert.equal(row.first,null)
  assert.deepEqual(time,{missing:true})
  assert.deepEqual(impulse,{missing:true})
 }
 const loss=v>0 ? .28125*v*v : 0
 near(peak,loss)
 near(row.remaining,Math.max(0,100-loss))
 assert.equal(breaks,loss>=100?1:0)
 if(breaks)near(detachedAt,.1)
 else assert.equal(detachedAt,null)
}
assert.ok(costs.columns[2]<costs.rows[2])
console.log(JSON.stringify({definitions:bytes(published),costs,literal,calls,seriesRuns,applyRuns,table:page.value}))
