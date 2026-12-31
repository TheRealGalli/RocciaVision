// Run the registered read-only handlers on two small, synthetic designs.
// Measure compact JSON-RPC lines in memory, without stdio or a project.
import assert from 'node:assert/strict'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {valid} from '../../mcp/stdio.js'
import {aiProfile} from '../../mcp/ai-profile.js'

const txt=value=>({type:'text',text:typeof value==='string'?value:JSON.stringify(value)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
const tools=[]
function register(name,title,description,properties,required,run,readOnlyHint=false){
 if(!['design_3d','particle_catalog','particle_video'].includes(name))return
 tools.push({name,title,description,run,inputSchema:{type:'object',properties,required,additionalProperties:false},
  annotations:{title,readOnlyHint,destructiveHint:false,openWorldHint:false}})
}
registerShapeTools(register,{txt})
registerParticles(register,{proj:s('project name'),s,n,txt,P:{
 HOME:'unused',inside(){assert.fail('Project access')},write(){assert.fail('Write')}
}})
const {published}=aiProfile(tools,txt)
const registry=new Map([...tools,...published].map(t=>[t.name,t]))
const costs={}
const bytes=v=>Buffer.byteLength(JSON.stringify(v)+'\n')
async function call(group,name,args){
 const row=costs[group]??={calls:0,in:0,out:0}
 const id=++row.calls
 const request={jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}}
 row.in+=bytes(request)
 const original=name==='vision_run'?args.tool:name
 assert.equal(registry.get(original).annotations.readOnlyHint,true)
 const tool=registry.get(name)
 valid(tool.inputSchema,args)
 const content=await tool.run(args)
 row.out+=bytes({jsonrpc:'2.0',id,result:{content,isError:false}})
 const result=JSON.parse(content[0].text)
 assert.ok(!result.viewError,result.viewError)
 return result
}

const help=args=>call('help','vision_help',args)
const energy='rigid.fracture.energyPerArea'
const query={tool:'particle_catalog',query:'energyPerArea'}
const hits=await help({query:'energyPerArea'})
const quick=await call('quick','vision_help',query)
assert.equal(quick.hint.guide.section,'Rottura e danno')
assert.equal(quick.hint.declared,false)
assert.match((await help({query:'rigid.design.parts[0].density'})).hint.description,/kg\/m³/)
assert.match((await help({query:'eventLimit'})).hint.description,/256/)
const prefix=await call('lookup','vision_help',{tool:query.tool,query:'energyPer'})
assert.ok(prefix.matches[0].fields.includes(energy))
assert.equal(prefix.hint,undefined)
const lookup=await call('lookup','vision_help',{tool:query.tool,field:energy})
assert.deepEqual(lookup,{tool:query.tool,field:energy,...quick.hint})
const twoCalls=costs.lookup.in+costs.lookup.out
assert.ok(costs.quick.in+costs.quick.out<twoCalls)
for(const tool of ['particle_catalog','particle_video']){
 assert.ok(hits.matches.some(m=>m.tool===tool&&m.fields.includes(energy)))
 const note=await help({tool,field:energy,full:true})
 assert.equal(note.declared,false)
 assert.ok(!note.inputSchema)
 assert.match(note.description,/J\/m²/)
 const density=await help({tool,field:'rigid.design.parts[0].density'})
 assert.equal(density.via,'design_3d')
 assert.match(density.description,/kg\/m³/)
 const unit=await help({tool,field:'rigid.design.unit',full:true})
 assert.deepEqual(unit.inputSchema,registry.get('design_3d').inputSchema.properties.design.properties.unit)
 assert.deepEqual((await help({tool,field:'rigid',full:true})).inputSchema,
   registry.get(tool).inputSchema.properties.rigid)
}
assert.ok((await help({tool:'design_3d',query:'density'})).matches[0].fields.includes('design.parts[].density'))

const design=h=>({unit:'mm',params:{h},parts:[{name:'a',at:[0,100,0],size:[100,'h',100],density:1000}]})
const settings={seconds:.125,eventLimit:1,fracture:{body:'a',grid:[2,1,1],energyPerArea:30}}
const measure=async(h,previous)=>{
 const standard=await call('native','design_3d',{design:design(h)})
 assert.equal(standard.pass,true)
 const simulation=await call('native','particle_catalog',{rigid:{...settings,design:standard.source.design}})
 const model=await call('ai','vision_run',{tool:'design_3d',pick:['/pass','/massProperties/mass'],
  ...(previous?{base:previous.model,edits:[{path:'/design/params/h',value:h}]}:{args:{design:design(h)}})})
 assert.equal(model.values['/pass'],true)
 assert.equal(model.values['/massProperties/mass'],standard.massProperties.mass)
 assert.equal(standard.massProperties.mass,h/100)
 const report=await call('ai','vision_run',{tool:'particle_catalog',
  ...(previous?{base:previous.report}:{args:{rigid:settings}}),
  edits:[{path:'/rigid/design',from:model.ref,at:'/source/design'}],
  pick:['/damage/threshold','/damage/peak','/events/0/time','/breaks/0/body']})
 const threshold=report.values['/damage/threshold']
 assert.equal(threshold,simulation.damage.threshold)
 assert.ok(Math.abs(threshold-h*.003)<1e-12)
 assert.equal(report.values['/events/0/time'],simulation.events[0].time)
 assert.equal(report.values['/damage/peak'],simulation.damage.peak)
 assert.equal(report.values['/breaks/0/body'],simulation.breaks[0]?.body)
 assert.equal(simulation.breaks.length,h===100?1:0)
 if(h===150){
  assert.deepEqual(report.missing,['/breaks/0/body'])
  assert.ok(report.notices['/warnings']>0)
 }
 return {model:model.ref,report:report.ref,mass:standard.massProperties.mass,
   threshold,time:simulation.events[0].time,broken:!!simulation.breaks.length}
}
const before=await measure(100),after=await measure(150,before)
const difference=await call('ai','vision_get',{ref:after.report,compare:before.report,path:'/events/0/time'})
assert.equal(difference.changes[0].delta,after.time-before.time)
// Validation queries do not enter the measured workflow.
const original=await call('check','vision_get',{ref:before.report,input:true,path:'/rigid/design/params/h'})
assert.equal(original.value,100)
const changes=await call('check','vision_get',{ref:after.report,compare:before.report,input:true})
assert.deepEqual(changes.changes,[{path:'/rigid/design/params/h',op:'replace',before:100,after:150,delta:50}])
assert.equal((await call('check','vision_get',{ref:after.report,input:true,path:'/rigid/eventLimit'})).value,1)
const {native,ai,quick:oneCall}=costs
assert.ok(ai.in+ai.out<native.in+native.out)
console.log(JSON.stringify({unit:'JSON-RPC bytes including LF, in memory',native,ai,oneCall,twoCalls,
  revisions:[before,after].map(({mass,threshold,time,broken})=>({mass,threshold,time,broken})),
  delta:difference.changes[0].delta},null,2))
