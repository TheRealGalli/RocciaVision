// Read the guide's two examples. Only the pure design solver can run.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fn} from '../../engine/formula.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const tool='design_3d',tools=[],store=memory(),costs={}
const txt=v=>({type:'text',text:JSON.stringify(v)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
let calls=0
function register(name,title,description,properties,required,handler,readOnly){
 const item={name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}
 if(name===tool){
  assert.equal(readOnly,true)
  item.run=args=>{assert.ok(++calls<=2);return handler(args)}
 }
 tools.push(item)
}
registerShapeTools(register,{txt})
registerParticles(register,{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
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
const section='Misurare un esploso'
for(const query of ['esploso','vista esplosa','exploded view','exploded assembly','design_3d.explode','/explode/groups/1/shift']){
 const found=await call(help,{query},query==='esploso'?'lookup':undefined)
 assert.equal(found.matches[0].tool,tool)
 assert.equal(found.matches[0].fields[0],'explode')
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
}
const exact=await call(help,{tool,field:'explode',full:true})
assert.deepEqual(exact.inputSchema,tools.find(t=>t.name===tool).inputSchema.properties.explode)
assert.deepEqual(exact.inputSchema.oneOf,[{required:['gap']},{required:['steps']}])
assert.deepEqual(exact.inputSchema.dependentRequired,{order:['steps'],loads:['steps'],axis:['gap'],groups:['gap'],fixed:['gap']})
assert.equal((await call(help,{query:'/explode/gap'})).matches[0].fields[0],'explode.gap')
assert.equal((await call(help,{tool,query:'groups'})).matches[0].fields[0],'bom')
assert.equal((await call(help,{query:'groups'})).hint.guide.section,'Distacco di gruppi')
assert.equal((await call(help,{tool:'particle_catalog',query:'esploso'})).total,0)
assert.equal(calls,0)

const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const first=await call(run,start,'start')
const next=await call(run,{...edit,base:first.ref},'edit')
const groups=gap=>[{parts:['base'],shift:[0,0,0]},{parts:['lid','pin'],shift:[0,gap,0]}]
assert.deepEqual(Object.keys(first.values),['/pass','/explode'])
assert.equal(first.values['/pass'],true)
const {axis,gap,fixed,unit,groupCount,movingCount,path}=first.values['/explode']
assert.deepEqual([axis,gap,fixed,unit,groupCount,movingCount,path.status],['y',10,'base','mm',2,2,'clear'])
assert.deepEqual(next.values,{'/pass':true,'/explode/path/status':'clear','/explode/groups/1/shift':[0,16,0]})
for(const [ref,gap] of [[first.ref,10],[next.ref,16]]){
 const {args,result}=store.read(ref)
 assert.deepEqual(args,{...start.args,explode:{...start.args.explode,gap}})
 assert.deepEqual(result.source,{design:start.args.design})
 assert.deepEqual(result.explode.groups,groups(gap))
 assert.deepEqual(result.set.motion.map(j=>j.name),['lid','pin'])
 for(const j of result.set.motion){
  const shift=fn(j.shift[1],['p'])
  assert.equal(shift(0),0)
  assert.ok(Math.abs(shift(1)/result.frame.scale-gap)<1e-8)
 }
}
const literal=request(run,{tool,args:store.read(next.ref).args,pick:edit.pick})
assert.ok(literal>costs.edit[0])
assert.equal(calls,2)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,calls}))
