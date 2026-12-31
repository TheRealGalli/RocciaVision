// The bridge literals belong to the design guide. Only its pure design
// handler and the rigid-only catalog branch are available. No project I/O.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const guide=readFileSync(new URL('../../guides/design-3d.md',import.meta.url),'utf8')
const bridge=guideSection(guide,'Dal progetto al distacco di un gruppo di celle')
const design=JSON.parse(bridge.match(/\x60{3}json\s*([^\x60]+)/)[1])
const rigid=JSON.parse(bridge.match(/const scena = (\{[\s\S]*?\n\})\n/)[1])
assert.equal(rigid.seconds*rigid.hz<8,true)
const txt=v=>({type:'text',text:JSON.stringify(v)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
const tools=[],tool='particle_catalog',store=memory()
let simulations=0
function register(name,title,description,properties,required,handler,readOnly){
 if(![tool,'design_3d'].includes(name))return
 assert.equal(readOnly,true)
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){
   if(name===tool){
    assert.deepEqual(Object.keys(args),['rigid'])
    assert.ok(++simulations<=2)
   }
   return handler(args)
  }})
}
registerShapeTools(register,{txt})
registerParticles(register,{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt,store)
const [help,run,get]=published
const costs={}
async function call(t,args,key){
 valid(t.inputSchema,args)
 const content=await t.run(args)
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 if(key){
  const payload={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args}}
  costs[key]={in:bytes(payload)+1,out:bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1}
 }
 return data
}
const pick=['/events/0/time','/events/0/impulse'],count='/diagnostics/impacts'
for(const query of ['primo urto',...pick]){
 const result=await call(help,{tool,query})
 assert.equal(result.matches[0].fields[0],'rigid.eventLimit')
 for(const path of [...pick,count])assert.ok(result.hint.description.includes(path))
}
const model=await call(run,{tool:'design_3d',args:design,pick:['/pass']},'model')
assert.equal(model.values['/pass'],true)
const selected=await call(run,{tool,args:{rigid},edits:[
 {path:'/rigid/design',from:model.ref,at:'/source/design'},
 {path:'/rigid/design/params/luce',value:35}
],pick},'run')
const {ref,values}=selected
const report=store.read(ref).result
assert.deepEqual(report.breaks[0].groups,[[10],[11,12]])
assert.equal(report.events[0].tick,4)
assert.equal(values[pick[0]],.04)
assert.ok(Math.abs(values[pick[1]]-1.13984017)<1e-8)
assert.equal(values[pick[1]],report.exchange.events[0].impulseNs)
assert.equal(store.read(model.ref).result.source.design.params.luce,0)
const whole=await call(get,{ref,path:'/events/0'},'event')
const slim=await call(get,{ref,pick},'pick')
const columns=await call(get,{ref,path:'/events',columns:['/time','/impulse'],limit:1},'columns')
assert.deepEqual(slim.values,values)
assert.deepEqual(columns.page.value,[[0,whole.value.time,whole.value.impulse]])
assert.deepEqual(Object.values(values),[whole.value.time,whole.value.impulse])
const total=key=>costs[key].in+costs[key].out
assert.ok(total('pick')<Math.min(total('event'),total('columns')))

// Raise the sphere past the 70 mm it can travel during this experiment.
const quiet=await call(run,{tool,base:ref,edits:[{path:'/rigid/design/params/luce',value:100}],
 pick:[...pick,count]},'quiet')
assert.equal(quiet.values[count],0)
assert.deepEqual(quiet.missing,pick)
assert.ok(quiet.notices['/warnings']>0)
assert.deepEqual((await call(get,{ref:quiet.ref,pick})).missing,pick)
assert.deepEqual(store.read(quiet.ref).result.events,[])
assert.equal(store.read(ref).args.rigid.design.params.luce,35)
assert.equal(simulations,2)

// Synthetic JSON only. A missing first event can also mean it was hidden.
// Null/zero are presence tests, not predictions of physical impulses.
const fake=(events,impacts)=>store.put(tool,{},{events,diagnostics:{impacts}})
const hidden=await call(get,{ref:fake([],1),pick:[...pick,count]})
assert.equal(hidden.values[count],1)
assert.deepEqual(hidden.missing,pick)
for(const [time,impulse] of [[0,null],[null,0],[0,0]]){
 const row=await call(get,{ref:fake([{time,impulse}],1),pick})
 assert.deepEqual(row,{values:{[pick[0]]:time,[pick[1]]:impulse}})
}
assert.deepEqual(await call(get,{ref:fake([{time:0}],1),pick}),
 {values:{[pick[0]]:0},missing:[pick[1]]})
assert.equal(simulations,2)
console.log(JSON.stringify({simulations,costs,values,impacts:report.diagnostics.impacts,definitions:bytes(published)}))
