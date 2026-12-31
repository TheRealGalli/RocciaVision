// Only nominal design and a tiny rigid catalog input. All other
// registrations participate in discovery without their handlers.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {valid} from '../../mcp/stdio.js'
import {bytes} from '../../mcp/ai-view.js'

const shape='design_3d',catalog='particle_catalog'
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number'),txt=x=>x,tools=[]
// The profile expects MCP text blocks when an original command returns.
const block=v=>({type:'text',text:JSON.stringify(v)})
let runs=0
function register(name,title,description,properties,required,handler,readOnly){
 const item={name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}
 if([shape,catalog].includes(name)){
  assert.equal(readOnly,true)
  item.run=args=>{
   if(name===catalog)assert.deepEqual(Object.keys(args),['rigid'])
   runs++
   return handler(args)
  }
 }
 tools.push(item)
}
registerShapeTools(register,{txt:block})
registerParticles(register,{proj:s('project'),s,n,txt:block,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt)
const [help,run]=published
const ask=args=>help.run(args)[0]
const registry=JSON.stringify(tools)
const rev='bom.revision',clock='rigid.substepFrame'
const note=ask({tool:shape,field:rev})
assert.equal(note.declared,false)
assert.match(note.description,/offset 0 without revision/)
assert.ok(ask({tool:shape,field:'bom'}).related.includes(rev))
for(const query of [rev,'revision','/bom/nextOffset']){
 const hits=ask({query})
 assert.equal(hits.matches[0].fields[0],rev)
 assert.deepEqual(hits.hint.guide,note.guide)
}
const guide=({topic,section})=>guideSection(readFileSync(new URL('../../guides/'+topic+'.md',import.meta.url),'utf8'),section)
const text=guide(note.guide)
assert.match(text,/bom.revision/)
for(const tool of [catalog,'particle_video']){
 const hint=ask({tool,field:clock})
 assert.equal(hint.declared,false)
 for(const word of ['world','relative','floor:null','fixed','tracks','planar','released at zero'])assert.ok(hint.description.includes(word))
 assert.match(guide(hint.guide),/substepFrame/)
 assert.ok(ask({tool,field:'rigid'}).related.includes(clock))
}
for(const query of ['relative',clock,'substepFrame','sottopassi']){
 const hits=ask({query})
 assert.deepEqual(hits.matches.slice(0,2).map(m=>m.tool),[catalog,'particle_video'])
 assert.equal(hits.matches[0].fields[0],clock)
 assert.equal(hits.hint.guide.topic,'granular')
}
assert.equal(JSON.stringify(tools),registry)
assert.equal(JSON.stringify(published),JSON.stringify(aiProfile([],txt).published))
assert.equal(runs,0)

async function execute(payload){
 valid(run.inputSchema,payload)
 const [out]=await run.run(payload)
 assert.ok(!out.viewError,out.viewError)
 return out
}
const args=JSON.parse(text.match(/\x60{3}json\s*([^\x60]+)/)[1])
args.bom={limit:1}
const pick=['/bom/groups/0/quantity','/bom/nextOffset']
const first=await execute({tool:shape,args,pick})
assert.deepEqual(first.values,{'/bom/groups/0/quantity':6,'/bom/nextOffset':1})
const base=first.ref
const edits=[{path:'/bom/offset',from:base,at:'/bom/nextOffset'},
 {path:'/bom/revision',from:base,at:'/bom/revision'}]
const next=await execute({tool:shape,base,edits,pick})
assert.deepEqual(next.values,{'/bom/groups/0/quantity':3,'/bom/nextOffset':null})
await assert.rejects(execute({tool:shape,base,edits:[...edits,{path:'/design/parts/1/at/0',value:110}]}),/bom.revision is stale/)
const rigid={seconds:.02,hz:100,floor:null,gravity:[0,0,0],substepFrame:'relative',
 bodies:[{radius:.1,position:[0,0,0],velocity:[20,30,10]},
 {radius:.1,position:[1,0,0],velocity:[20,30,10]}]}
const readClock=rigid=>execute({tool:catalog,args:{rigid},pick:['/diagnostics/maxSubsteps','/diagnostics/limitedTicks']})
const relative=await readClock(rigid)
assert.equal(relative.values['/diagnostics/maxSubsteps'],1)
assert.equal(relative.values['/diagnostics/limitedTicks'],0)
const world=await readClock({...rigid,substepFrame:'world'})
assert.ok(world.values['/diagnostics/maxSubsteps']>1)
await assert.rejects(readClock({...rigid,floor:0}),/relative/)
console.log(JSON.stringify({definitions:bytes(published),pages:[first.values,next.values],relative:relative.values,world:world.values}))
