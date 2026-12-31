// Original order, manual edit and precedence search. No project or rendering.
import {fn} from '../../engine/formula.js'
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
const section="Cambiare l'ordine di smontaggio"
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const text=guideSection(guide,section)
assert.ok(view(text).complete)
const [start,edit,read]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
for(const [field,queries] of [
 ['explode.steps',['esploso a fasi','staged disassembly','/explode/steps','/explode/path/first/step','/explode/steps/0/index']],
 ['explode.order',['ordine di smontaggio','disassembly order','/explode/order','design_3d.explode.order']]
]){
 const exact=await call(help,{tool,field,full:true})
 assert.deepEqual(exact.guide,{topic:'ai',section})
 for(const query of queries){
  const found=await call(help,{query},query==='esploso a fasi'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],field)
  assert.deepEqual(found.hint.guide,exact.guide)
 }
}
assert.equal((await call(help,{query:'vista esplosa'})).hint.guide.section,'Misurare un esploso')
const preflight=explode=>call(run,{tool,validateOnly:true,args:{design:start.args.design,explode}})
assert.equal((await preflight({gap:12})).valid,true)
assert.equal((await preflight(start.args.explode)).valid,true)
assert.equal((await preflight({...start.args.explode,gap:12})).valid,false)
assert.equal(calls,0)
const blocked=await call(run,start,'start')
const clear=await call(run,{...edit,base:blocked.ref},'edit')
assert.equal(blocked.values['/pass'],true)
const path=blocked.values['/explode/path']
assert.equal(path.status,'interference')
assert.equal(path.first.step,0)
assert.deepEqual([path.first.a,path.first.b].sort(),['fermo','perno'])
assert.equal(path.blocked,2)
assert.equal(clear.value,'clear')
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)
near(path.first.enter,.1)
near(path.first.exit,.35)
const original=store.read(blocked.ref),revised=store.read(clear.ref)
assert.deepEqual(original.args,start.args)
const expected=structuredClone(start.args)
expected.explode.order=[1,0]
assert.deepEqual(revised.args,expected)
assert.deepEqual(revised.result.source,original.result.source)
const literal=request(run,{tool,args:expected,path:edit.path})
assert.ok(literal>costs.edit[0])

// Contact on the second interval is the hypothetical continuation after
// the first obstruction. Both windows use global progress, not phase time.
const windows=[[.1,.35],[17/28,11/14]]
for(const [ref,order,key] of [[blocked.ref,[0,1],'blocked'],[clear.ref,[1,0],'clear']]){
 const {page}=await call(get,{...read,ref},key)
 const {explode,set,frame}=store.read(ref).result
 assert.equal(page.total,2)
 assert.equal(explode.path.unresolved,0)
 assert.equal(explode.path.tested,4)
 assert.equal(explode.path.blocked,key==='blocked'?2:0)
 for(const [i,index] of order.entries()){
  const [row,id,from,to,status,enter,exit]=page.value[i]
  assert.deepEqual([row,id,from,to],[i,index,i/2,(i+1)/2])
  assert.deepEqual(explode.steps[i].parts,start.args.explode.steps[index].parts)
  if(key==='blocked'){
   assert.equal(status,'interference')
   assert.equal(explode.steps[i].path.first.step,i)
   near(enter,windows[i][0])
   near(exit,windows[i][1])
  }else assert.deepEqual([status,enter,exit],['clear',{missing:true},{missing:true}])
 }
 for(const [i,step] of start.args.explode.steps.entries()){
  const joint=set.motion.find(j=>j.name===step.parts[0])
  const shift=fn(joint.shift[1],['p'])
  near(shift(0),0)
  near(shift(.5)/frame.scale,i===order[0]?step.travel:0)
  near(shift(1)/frame.scale,step.travel)
 }
}
assert.equal(calls,2)

const autoSection='Ordine automatico di smontaggio'
const autoText=guideSection(guide,autoSection)
assert.ok(view(autoText).complete)
const auto=JSON.parse(autoText.match(/\x60{3}json\n([\s\S]*?)\n\x60{3}/)[1])
for(const query of ['ordine automatico','automatic disassembly','explode.order:"auto"','/explode/ordering',
 '/explode/ordering/status','/explode/ordering/order','/explode/ordering/cycle']){
 const found=await call(help,{query},query==='ordine automatico'?'autoLookup':undefined)
 assert.equal(found.matches[0].fields[0],'explode.order')
 assert.equal(found.hint.guide.section,autoSection)
 assert.match(found.hint.description,/clear.*unresolved.*interference/)
}
assert.equal((await preflight({...start.args.explode,order:'auto'})).valid,true)
assert.equal((await preflight({...start.args.explode,order:'other'})).valid,false)
assert.equal(calls,2)
const chosen=await call(run,{...auto,base:blocked.ref},'auto')
assert.deepEqual(chosen.value,{status:'clear',order:[1,0],comparisons:4})
const resolved=store.read(chosen.ref)
assert.deepEqual(resolved.args.explode,{...start.args.explode,order:'auto'})
assert.deepEqual(resolved.result.explode.path,revised.result.explode.path)
assert.deepEqual(resolved.result.explode.steps,revised.result.explode.steps)
assert.deepEqual(resolved.result.set.motion,revised.result.set.motion)
assert.deepEqual(store.read(blocked.ref).result.explode.path,path)
const literalAuto=request(run,{tool,args:resolved.args,path:auto.path})
assert.ok(literalAuto>costs.auto[0])
assert.equal(calls,3)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,literalAuto,ordering:chosen.value,calls}))
