// Two in-memory assemblies, with no particle, file or rendering handlers.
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
  run(args){assert.equal(args.detail,'model');assert.ok(++calls<=2);return handler(args)}})
},{txt})
const {published}=aiProfile(tools,txt,store)
const [help,run]=published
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
const section='Verificare il gioco foro-perno',fit='design.checks[].fit'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
for(const query of ['foro-perno','bore fit','bore.fit','gioco radiale','/checks/0/fit','checks[0].fit.radial','/checks/0/fit/overlap']){
 const result=await call(help,{query},query==='foro-perno'?'lookup':undefined)
 assert.equal(result.matches[0].fields[0],fit)
 assert.deepEqual(result.hint.guide,{topic:'ai',section})
 assert.match(result.hint.description,/diameter deviations/)
}
const note=await call(help,{tool,field:'design.checks[0].fit'})
assert.equal(note.declared,false)
assert.deepEqual(note.related,['shaft','hole','radial','axial','minOverlap'].map(k=>fit+'.'+k))
assert.match((await call(help,{tool,field:fit+'.radial'})).description,/uncertainty/)
for(const query of ['/design/checks/0/fit/radial','bore.fit.radial'])
 assert.equal((await call(help,{query})).matches[0].fields[0],fit+'.radial')
assert.equal(calls,0)

const first=await call(run,start,'start')
const next=await call(run,{...edit,base:first.ref},'edit')
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
for(const [r,pass,nominal,diametral,radial] of [
 [first,false,.05,[.12,.24],[-.02,.10]],
 [next,true,.10,[.22,.34],[.03,.15]]
]){
 const result=store.read(r.ref).result,check=result.checks[0]
 assert.equal(r.values['/pass'],pass)
 assert.equal(check.pass,pass)
 near(r.values['/checks/0/nominal'],nominal)
 near(r.values['/checks/0/value'],radial[0])
 near(check.eccentricity,.05)
 near(check.overlap,8)
 const ranges=r.values['/checks/0/fit']
 for(const [name,bounds] of Object.entries({diametral,radial,overlap:[7.9,8.1]}))
  bounds.forEach((v,i)=>near(ranges[name][i],v))
}
assert.equal(first.notices['/pass'],false)
assert.deepEqual(store.read(first.ref).args,start.args)
const expected=structuredClone(start.args)
expected.design.parts[0].radius=4.85
assert.deepEqual(store.read(next.ref).args,expected)
assert.deepEqual(store.read(next.ref).result.source.design,expected.design)
const literal=request(run,{tool,args:expected,pick:edit.pick})
assert.ok(literal>costs.edit[0])
assert.equal(calls,2)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,calls}))
