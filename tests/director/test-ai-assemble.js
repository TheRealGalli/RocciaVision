// Reverse an automatic extraction via a single edit. No project or rendering.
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
  run(args){assert.ok(++calls<=4);return handler(args)}})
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
const section='Montare da un esploso'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
function examples(title){
 const text=guideSection(guide,title)
 assert.ok(view(text).complete)
 return [...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
}
const [start,edit,read]=examples(section)
async function discover(field,title,queries){
 const exact=await call(help,{tool,field,full:true})
 assert.deepEqual(exact.guide,{topic:'ai',section:title})
 assert.equal(exact.inputSchema.type,'boolean')
 for(const query of queries){
  const found=await call(help,{query},query===queries[0]?field:undefined)
  assert.equal(found.matches[0]?.fields[0],field,query)
  assert.deepEqual(found.hint.guide,exact.guide)
 }
}
await discover('explode.assemble',section,['ordine di montaggio','assembly order','design_3d.explode.assemble',
 'explode.assemble:true','/explode/assemblyOrder','explode.assemblyOrder[0]','/explode/steps/0/ids','/explode/steps/1/centers/0/start'])
const loadsTitle='Carichi per fase'
assert.match(guideSection(guide,loadsTitle),/load\.missing.*null.*attrito/)
await discover('explode.loads',loadsTitle,['carichi per fase','stage loads','explode.loads:true','/explode/loads/heaviestStep',
 '/explode/steps/0/load/deltaPotentialJ','/explode/steps/1/load/missing','design_3d.explode.steps[0].load.startCenter'])
assert.equal(calls,0)

const startResult=await call(run,start,'extraction')
assert.deepEqual(startResult.value,[1,0])
const mounted=await call(run,{...edit,base:startResult.ref},'assemble')
assert.deepEqual(mounted.values,{'/explode/assemblyOrder':[0,1],'/explode/path/status':'clear'})
const {page}=await call(get,{...read,ref:mounted.ref},'columns')
assert.equal(page.total,2)
const before=store.read(startResult.ref),after=store.read(mounted.ref)
assert.deepEqual(before.args,start.args)
assert.deepEqual(after.args,{...start.args,explode:{...start.args.explode,assemble:true}})
const {explode,source,parts,set,frame}=after.result
assert.deepEqual(source,{design:start.args.design})
assert.deepEqual(source,before.result.source)
assert.deepEqual(parts,before.result.parts)
assert.equal(explode.assemble,true)
assert.deepEqual(explode.ordering.order,startResult.value)
assert.deepEqual(explode.assemblyOrder,explode.ordering.order.toReversed())
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)
for(const [i,[name,fromY,toY]] of [['perno',21,1],['fermo',38,10]].entries()){
 const step=explode.steps[i],id=parts.find(p=>p.name===name).part
 assert.ok(Number.isInteger(id))
 assert.deepEqual(page.value[i],[i,i,name,id,toY-fromY,fromY,toY])
 assert.deepEqual([step.from,step.to,step.path.status],[i/2,(i+1)/2,'clear'])
 assert.deepEqual(step.shift,[0,toY-fromY,0])
 assert.deepEqual(step.centers,[{start:[0,fromY,0],end:[0,toY,0]}])
 const shift=fn(set.motion.find(j=>j.name===name).shift[1],['p'])
 near(shift(0)/frame.scale,fromY-toY)
 near(shift(.5)/frame.scale,i===0?0:fromY-toY)
 near(shift(1),0)
}
const literal=request(run,{tool,args:after.args,pick:edit.pick})
assert.ok(literal>costs.assemble[0])
const steps=await call(get,{ref:mounted.ref,path:read.path},'wholeSteps')
assert.deepEqual(steps.value,explode.steps)
assert.ok(costs.columns[2]<costs.wholeSteps[2])
assert.equal(calls,2)

// In the blocked order, a reverse traversal enters where extraction exited.
const blocked=await call(run,{tool,base:mounted.ref,edits:[{path:'/explode/order',value:[0,1]}],path:'/explode/path/first'})
assert.equal(blocked.value.step,0)
near(blocked.value.enter,1-11/14)
near(blocked.value.exit,1-17/28)
assert.deepEqual(store.read(mounted.ref).result.explode.assemblyOrder,[0,1])

const [gap]=examples('Misurare un esploso')
const simultaneous=await call(run,{tool,args:{...gap.args,explode:{...gap.args.explode,assemble:true}},path:'/explode/groups'})
assert.deepEqual(simultaneous.value,[{parts:['base'],shift:[0,0,0]},{parts:['lid','pin'],shift:[0,-10,0]}])
assert.equal(calls,4)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,rows:page.value,calls}))
