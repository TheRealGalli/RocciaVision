// Compare three sections and change one deflection limit, entirely in memory.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerShapeTools} from '../../mcp/shape-tools.js'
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
const section='Scegliere la sezione più leggera'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,read,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const guide={topic:'design-3d',section:'Confrontare sezioni sotto carico'}
assert.deepEqual((await call(help,{tool,field:'compare',full:true})).guide,guide)
const field='compare.minLoadedGap'
const loaded=await call(help,{tool,field,full:true})
assert.deepEqual(loaded.guide,guide)
assert.equal(loaded.inputSchema.type,'number')
assert.equal(loaded.inputSchema.minimum,0)
for(const query of ['gioco sotto carico','loaded gap','loadedGapLower','minLoadedGap','design_3d.compare.minLoadedGap',
 '/compare/rows/0/loadedGapLower','compare.rows[2].displacementBoundMm']){
 const found=await call(help,{query},query==='gioco sotto carico'?'loadedLookup':undefined)
 assert.equal(found.matches[0].fields[0],field)
 assert.deepEqual(found.hint.guide,guide)
 assert.match(found.hint.description,/loadedGapLower.*unresolved.*cannot prove a collision/)
}
assert.ok((await call(help,{tool,field:'bending'})).related.includes('compare'))
for(const query of ['confronto sezioni','sezione più leggera','compare sections','design_3d.compare',
 '/compare/lightest','/compare/rows/1/failed','compare.rows[0].massKg']){
 const found=await call(help,{query},query==='confronto sezioni'?'lookup':undefined)
 assert.equal(found.matches[0].fields[0],'compare')
 assert.deepEqual(found.hint.guide,guide)
}
for(const query of ['design_3d.compare.maxDeflectionMm','/compare/apply','compare.check']){
 const found=await call(help,{query})
 assert.deepEqual(found.hint.guide,guide)
 if(query==='compare.check')assert.match(found.hint.description,/motionCheck\.sweep:true/)
}
for(const [query,key] of [['compare materials','bending.variants'],['maxDeflectionMm','bending'],['density','design.parts[].density']]){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],key)
}
assert.equal(calls,0)
assert.equal(edit.base,read.ref)
assert.deepEqual(edit.edits,[{path:'/compare/maxDeflectionMm',value:.35}])
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const initial=await call(run,start,'initial')
const revised=await call(run,{...edit,base:initial.ref},'edit')
assert.notEqual(initial.ref,revised.ref)
const changed=structuredClone(start.args)
changed.compare.maxDeflectionMm=.35
const literal=request(run,{tool,args:changed,pick:edit.pick})
assert.ok(costs.edit[0]<literal)
for(const [reply,args,h] of [[initial,start.args,10],[revised,changed,12]]){
 const snapshot=store.read(reply.ref)
 assert.deepEqual(snapshot.args,args)
 assert.equal(snapshot.args.design.params.h,9)
 assert.deepEqual(reply.values,{'/compare/lightest':h,'/source/design/params/h':h})
 assert.equal(snapshot.result.compare.applied,true)
 near(snapshot.result.bending.massKg,.05*h)
 const {page}=await call(get,{...read,ref:reply.ref},'columns'+h)
 assert.deepEqual(page.columns,['#','/value','/massKg','/maxDeflectionMm','/status','/failed/0'])
 assert.equal(page.total,3)
 assert.equal(page.value.length,3)
 const {value:rows}=await call(get,{ref:reply.ref,path:read.path},'rows'+h)
 for(const [i,d] of [12,8,10].entries()){
  // For this 500 mm cantilever and 2 N tip load, I = 20 d³ / 12 mm⁴.
  const [index,depth,mass,deflection,status,reason]=page.value[i]
  assert.deepEqual([index,depth],[i,d])
  near(mass,.05*d)
  near(deflection,500/d**3)
  near(rows[i].maxStressMPa,300/d**2)
  near(rows[i].totalForceN,2)
  const rejected=deflection>args.compare.maxDeflectionMm
  assert.equal(status,rejected?'outsideLimits':'withinLimits')
  assert.deepEqual(reason,rejected?'maxDeflectionMm':{missing:true})
 }
 assert.ok(costs['columns'+h][2]<costs['rows'+h][2])
}
assert.equal(calls,2)

// Missing density must not turn into zero mass or an applied section.
const noMass=await call(run,{tool,base:initial.ref,edits:[{path:'/design/parts/0/density',remove:true}],
 pick:['/compare/lightest','/compare/applied','/source/design/params/h']})
assert.deepEqual(noMass.values,{'/compare/lightest':null,'/compare/applied':false})
assert.deepEqual(noMass.missing,['/source/design/params/h'])
for(const row of store.read(noMass.ref).result.compare.rows){
 assert.equal(row.status,'unresolved')
 assert.equal(row.massKg,null)
 assert.ok(row.failed.includes('density'))
}
assert.equal(calls,3)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,calls}))
