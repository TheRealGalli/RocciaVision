// One read-only design evaluation. All subsequent requests use its in-memory snapshot.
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
  run(args){assert.ok(++calls===1);return handler(args)}})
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
const section='Distinta per fase',field='bom.stages'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const text=guideSection(guide,section)
assert.ok(view(text).complete)
const [start,read]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))

const parent=await call(help,{tool,field:'bom'})
assert.ok(parent.related.includes(field))
assert.ok(parent.related.includes('bom.revision'))
const note=await call(help,{tool,field})
assert.ok(note.related.includes('explode.steps'))
assert.ok(note.related.includes('bom.stages.revision'))
assert.deepEqual(note.guide,{topic:'ai',section})
for(const query of ['distinta per fase','parti per fase','stage BOM','bill of materials by stage',
 'design_3d.bom.stages','bom.stages:true','/bom/stages','/bom/stages/fixed/0/ids','bom.stages.rows[1].index',
 '/bom/stages/direction','/bom/stages/status','/bom/stages/rows/0/items/0/group',read.path]){
 const found=await call(help,{query},query==='distinta per fase'?'lookup':undefined)
 assert.equal(found.matches[0]?.fields[0],field,query)
 assert.deepEqual(found.hint.guide,note.guide)
}
for(const query of ['revisione del piano','stage revision','/bom/stages/revision','design_3d.bom.stages.revision']){
 const found=await call(help,{query})
 assert.equal(found.matches[0]?.fields[0],field+'.revision',query)
 assert.deepEqual(found.hint.guide,note.guide)
}
for(const query of ['revision','bom.revision','/bom/nextOffset']){
 const found=await call(help,{query})
 assert.equal(found.matches[0]?.fields[0],'bom.revision')
 assert.equal(found.hint.guide.section,'Distinta tecnica per gruppi')
}
assert.equal(calls,0)
const initial=await call(run,start,'initial')
const {ref,values}=initial
assert.equal(calls,1)
const fixed=[{group:1,quantity:1,ids:[50]}]
assert.deepEqual(values,{'/bom/stages/direction':'assemble','/bom/stages/status':'clear','/bom/stages/fixed':fixed})
const snapshot=store.read(ref)
const {bom,explode}=snapshot.result
assert.equal(bom.nextOffset,1)
assert.equal(bom.groupCount,3)
assert.deepEqual(bom.groups.map(g=>g.id),[1])
assert.equal(read.ref,'R')
const first=await call(get,{...read,ref},'firstItems')
const whole=await call(get,{ref,path:'/bom/stages'},'stages')
const {rows,revision,status}=whole.value
assert.ok(revision&&revision!==bom.revision)
assert.equal(status,explode.path.status)
assert.deepEqual(first.value,[{group:2,quantity:2,ids:[71,72]}])
assert.deepEqual(rows[0].items,first.value)
assert.deepEqual(rows[1].items,[{group:3,quantity:1,ids:[90]}])
assert.equal(rows.length,2)
assert.ok(costs.firstItems[2]<costs.stages[2])
for(const [step,row] of rows.entries()){
 const {index,from,to,shift,path,ids}=explode.steps[step]
 assert.equal(index,1-step)
 assert.deepEqual([row.step,row.index,row.from,row.to,row.shift,row.status],[step,index,from,to,shift,path.status])
 assert.deepEqual(row.items.flatMap(item=>item.ids),ids)
}
const partIds=await call(get,{ref,path:read.path+'/0/ids'},'ids')
assert.deepEqual(partIds.value,[71,72])
const summary=await call(get,{ref,path:'/bom/stages/rows',columns:['/index','/items/0/group','/items/0/quantity']},'columns')
assert.deepEqual(summary.page.value,[[0,1,2,2],[1,0,3,1]])
assert.deepEqual(store.read(ref).args,start.args)
assert.deepEqual(store.read(ref).result.bom.stages,whole.value)
assert.equal(calls,1)
console.log(JSON.stringify({definitions:bytes(published),costs,groupsOnPage:bom.groups.length,items:first.value,calls}))
