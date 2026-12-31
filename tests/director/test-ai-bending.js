// Compare two materials and prepare one inline 128-point particle plan.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const tool='design_3d',tools=[],store=memory(),costs={}
const txt=v=>({type:'text',text:JSON.stringify(v)})
let calls=0
registerShapeTools((name,title,description,properties,required,handler,readOnly)=>{
 if(name!==tool)return
 assert.equal(readOnly,true)
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){assert.ok(++calls<=3);return handler(args)}})
},{txt})
// Only the project lookup is a stand-in. The registered planning handler
// remains real. A file as the root cannot contain a project or a preset.
let plans=0
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
const P={HOME:import.meta.filename,inside(project,path){
 assert.deepEqual([project,path],['studio','.'])
 assert.equal(++plans,1)
 return this.HOME
}}
registerParticles((name,title,description,properties,required,handler)=>{
 if(name!=='particles')return
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){
   assert.deepEqual(Object.keys(args).sort(),['count','project','set','source','target'])
   assert.equal(args.count,128)
   assert.deepEqual(args.set,{morph:'p'})
   assert.ok(args.source.design&&args.target.bending)
   return handler(args)
  }})
},{proj:s('project name'),s,n,txt,P})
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
const section='Confrontare massa e freccia'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,read,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
for(const [field,queries] of [
 ['bending',['flessione','freccia','beam bending','design_3d.bending']],
 ['bending.variants',['confronto materiali','compare materials','/bending/variants','/bending/variants/0/maxDeflectionMm']],
 ['bending.selfWeight',['peso proprio','selfWeight']],
 ['bending.uniformNPerM',['carico distribuito','uniform load']]
]){
 const exact=await call(help,{tool,field,full:true})
 assert.deepEqual(exact.guide,{topic:'ai',section})
 for(const query of queries){
  const found=await call(help,{query},query==='confronto materiali'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],field)
  assert.deepEqual(found.hint.guide,exact.guide)
 }
}
assert.equal((await call(help,{tool,query:'density'})).hint.guide.section,'Massa e inerzia')
assert.equal((await call(help,{tool,query:'bending.variants[0].density'})).matches[0].fields[0],'bending.variants[].density')
assert.equal(calls,0)
const first=await call(run,start,'start')
const next=await call(run,{...edit,base:first.ref},'edit')
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const tables=[]
for(const [r,h] of [[first,20],[next,24]]){
 const {args,result}=store.read(r.ref)
 const expected=structuredClone(start.args)
 expected.design.params.h=h
 assert.deepEqual(args,expected)
 assert.deepEqual(r.values,{'/pass':true,'/bending/status':'estimate'})
 assert.deepEqual(result.source.design,expected.design)
 const volume=1*(h/1000)*.03
 near(result.bom.totals.mass,5000*volume)
 near(result.bending.massKg,result.bom.totals.mass)
 const {page}=await call(get,{...read,ref:r.ref},'table'+h)
 assert.deepEqual(page.columns,['#','/name','/massKg','/maxDeflectionMm'])
 assert.equal(page.value.length,2)
 const full=await call(get,{ref:r.ref,path:read.path},'full'+h)
 assert.ok(costs['table'+h][2]<costs['full'+h][2])
 for(const [i,{name,density,youngGPa}] of expected.bending.variants.entries()){
  const [index,label,mass,deflection]=page.value[i]
  assert.deepEqual([index,label],[i,name])
  near(mass,volume*density)
  near(full.value[i].selfWeightN,mass*9.81)
  // 1 m cantilever, end displacement w L^4/(8 E I) in mm.
  const w=8+mass*9.81,I=.03*(h/1000)**3/12
  near(deflection,1000*w/(8*youngGPa*1e9*I))
 }
 tables.push(page.value)
}
assert.equal(calls,2)
const literal=request(run,{...start,args:store.read(next.ref).args})
assert.ok(literal>costs.edit[0])

const deform='Dalla trave alla posa deformata'
const guide=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),deform)
assert.ok(view(guide).complete)
const [enable,plan]=[...guide.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
for(const query of ['posa deformata','bending.deform','deformedSource','/deformedSource']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],'bending.deform')
 assert.equal(found.hint.guide.section,deform)
}
const pair=await call(run,{...enable,base:first.ref},'enable')
assert.equal(pair.value,true)
assert.equal(store.read(first.ref).result.deformedSource,undefined)
const {source,deformedSource}=store.read(pair.ref).result
assert.deepEqual(source,store.read(first.ref).result.source)
assert.deepEqual(deformedSource.design,source.design)
const {variants,...baseMaterial}=start.args.bending
assert.deepEqual(deformedSource.bending,baseMaterial)
const edits=plan.edits.map(e=>({...e,from:pair.ref}))
const {project,...args}=plan.args
const draft=await call(run,{tool:plan.tool,args,edits,validateOnly:true},'draft')
assert.equal(draft.valid,true)
assert.equal(draft.engineChecked,false)
assert.equal(draft.executed,false)
assert.deepEqual(store.read(draft.ref).args,{...args,source,target:deformedSource})
assert.equal(plans,0)
const ready=await call(run,{...plan,edits},'plan')
assert.equal(ready.value,128)
const stored=store.read(ready.ref)
assert.deepEqual(stored.args,{project,...store.read(draft.ref).args})
const {set}=stored.result.act
assert.deepEqual(set.scene,source)
assert.deepEqual(set.target,deformedSource)
assert.equal(set.morph,'p')
const expanded=request(run,{tool:plan.tool,args:stored.args,path:plan.path})
assert.ok(expanded>costs.plan[0])
assert.deepEqual([calls,plans],[3,1])
console.log(JSON.stringify({definitions:bytes(published),costs,literal,tables,calls,plans,expanded}))
