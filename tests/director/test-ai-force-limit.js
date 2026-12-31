// Revisit one cantilever by reference. No file, cloud or rendering handlers.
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
  run(args){assert.ok(++calls<=6);return handler(args)}})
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
const section='Limite della forza puntuale',field='bending.forceLimit'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
function examples(title){
 const text=guideSection(guide,title)
 assert.ok(view(text).complete)
 return [...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
}
const [start]=examples('Confrontare massa e freccia')
const [edit,read]=examples(section)
const exact=await call(help,{tool,field,full:true})
assert.deepEqual(exact.guide,{topic:'ai',section})
assert.ok((await call(help,{tool,field:'bending'})).related.includes(field))
const material='bending.variants[].stressLimitMPa',override='/bending/variants/1/stressLimitMPa'
assert.deepEqual((await call(help,{tool,field:material})).guide,exact.guide)
for(const query of [override,'stressLimitMPa','limite di tensione per materiale','material stress limit']){
 const found=await call(help,{query})
 assert.equal(found.matches[0]?.fields[0],material,query)
 assert.deepEqual(found.hint.guide,exact.guide)
}
for(const key of ['maxStressMPa','maxDeflectionMm']){
 assert.equal(exact.inputSchema.properties[key].exclusiveMinimum,0)
 const found=await call(help,{query:'/bending/forceLimit/'+key})
 assert.equal(found.matches[0]?.fields[0],field+'.'+key)
 assert.deepEqual(found.hint.guide,exact.guide)
 assert.equal((await call(help,{query:'compare.'+key})).matches[0]?.fields[0],'compare.'+key)
}
for(const query of ['forza puntuale massima','limite di forza','point load limit','force margin','forceLimit',
 'design_3d.bending.forceLimit','distributedOverLimit','/bending/forceLimit','/bending/forceLimit/forceN',
 'bending.variants[1].forceLimit.byStressN','/bending/variants/0/forceLimit/marginN','/forceLimit/governing']){
 const found=await call(help,{query},query==='forza puntuale massima'?'lookup':undefined)
 assert.equal(found.matches[0]?.fields[0],field,query)
 assert.deepEqual(found.hint.guide,exact.guide)
 assert.match(found.hint.description,/distributedOverLimit.*pass and poses/)
}
for(const [query,target] of [['maxDeflectionMm','bending'],['confronto materiali','bending.variants'],
 ['bending.forceN','bending.forceN'],['/bending/variants/0/maxDeflectionMm','bending.variants']])
 assert.equal((await call(help,{query})).matches[0]?.fields[0],target,query)
assert.equal(calls,0)

assert.deepEqual([edit.base,read.ref],['R','L'])
const original=await call(run,start,'base')
for(const [value,path] of [[{},''],[{maxStressMPa:0},'/maxStressMPa'],[{maxDeflectionMm:3},null]]){
 const result=await call(run,{tool,base:original.ref,validateOnly:true,edits:[{path:'/bending/forceLimit',value}]})
 assert.equal(result.valid,path===null)
 if(path!==null)assert.equal(result.errors[0].path,'/bending/forceLimit'+path)
}
assert.equal(calls,1)
const limited=await call(run,{...edit,base:original.ref},'edit')
const {page}=await call(get,{...read,ref:limited.ref},'columns')
const full=await call(get,{ref:limited.ref,path:read.path},'variants')
assert.equal(calls,2)
assert.ok(costs.columns[2]<costs.variants[2])
const expected=structuredClone(start.args)
expected.bending.forceN=3.8
expected.bending.forceLimit={maxStressMPa:13,maxDeflectionMm:3}
const literal=request(run,{tool,args:expected,path:edit.path})
assert.ok(costs.edit[0]<literal)
const base=store.read(original.ref),changed=store.read(limited.ref)
assert.deepEqual(base.args,start.args)
assert.deepEqual(changed.args,expected)
assert.equal(base.result.bending.forceLimit,undefined)
assert.equal(changed.result.pass,true)
assert.deepEqual(changed.result.source,base.result.source)
assert.deepEqual(changed.result.bom,base.result.bom)
assert.deepEqual(limited.value,changed.result.bending.forceLimit)
assert.deepEqual(page.columns,['#',...read.columns])
assert.equal(page.total,2)
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
// L = 1 m and I = 2e-8 m^4. A unit tip load gives 0.5 MPa and
// 1000/(3 E I) mm. Uniform load contributes W/2 and 3W/8 respectively.
for(const [i,row] of [changed.result.bending,...full.value].entries()){
 const {density,youngGPa,forceLimit:f}=row
 const w=8+.0006*density*9.81
 const stress=13/.5-w/2,deflection=3*3*youngGPa*1e9*2e-8/1000-3*w/8
 near(row.totalUniformNPerM,w)
 near(f.byStressN,stress)
 near(f.byDeflectionN,deflection)
 assert.equal(f.status,['withinLimits','aboveLimit','distributedOverLimit'][i])
 assert.equal(f.governing,i===2?'stress':'deflection')
 if(i===2)assert.deepEqual([f.forceN,f.marginN],[null,null])
 else{
  near(f.forceN,deflection)
  near(f.marginN,deflection-3.8)
 }
 if(i)assert.deepEqual(page.value[i-1],[i-1,row.name,f.status,f.governing,f.forceN,f.marginN])
}
near(limited.value.forceN,3.96375)
near(limited.value.marginN,.16375)

// Keep the actual force fixed. Toggling the diagnostic leaves the
// displacement samples and the recipe for the loaded shape unchanged.
const pose=await call(run,{tool,base:limited.ref,edits:[{path:'/bending',ops:[['/samples',3],['/deform',true]]}],path:'/pass'})
const plain=await call(run,{tool,base:pose.ref,edits:[{path:'/bending/forceLimit',remove:true}],path:'/pass'})
const a=store.read(pose.ref).result,b=store.read(plain.ref).result
assert.equal(a.pass,true)
assert.equal(b.pass,a.pass)
assert.equal(a.bending.profile.length,3)
assert.deepEqual(a.bending.profile,b.bending.profile)
assert.ok(a.deformedSource?.bending)
assert.deepEqual(a.deformedSource,b.deformedSource)
const one=await call(run,{tool,base:limited.ref,edits:[{path:'/bending/forceLimit/maxStressMPa',remove:true}],path:edit.path})
assert.equal(one.value.byStressN,null)
near(one.value.forceN,limited.value.forceN)
const local=await call(run,{tool,base:limited.ref,edits:[{path:override,value:16}],path:'/bending/variants/1/forceLimit'})
assert.equal(local.value.status,'withinLimits')
assert.equal(local.value.governing,'stress')
near(local.value.marginN,1.2446)
near(local.value.byDeflectionN,full.value[1].forceLimit.byDeflectionN)
const revised=store.read(local.ref).result.bending
assert.deepEqual(revised.forceLimit,limited.value)
assert.deepEqual(revised.variants[0],full.value[0])
assert.equal(store.read(limited.ref).result.bending.variants[1].forceLimit.marginN,null)
assert.equal(calls,6)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,limit:limited.value,table:page.value,calls}))
