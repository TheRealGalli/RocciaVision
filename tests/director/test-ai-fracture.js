// Two 32-step synthetic catalog runs. Keep every search registration from
// these two families, but discard all handlers except rigid-only catalog.
import assert from 'node:assert/strict'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {valid} from '../../mcp/stdio.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {bytes} from '../../mcp/ai-view.js'

const txt=v=>({type:'text',text:JSON.stringify(v)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
const tools=[],tool='particle_catalog'
let runs=0
function register(name,title,description,properties,required,handler,readOnly){
 const inputSchema={type:'object',properties,required,additionalProperties:false}
 const entry={name,title,description,inputSchema}
 if(name===tool){
  assert.equal(readOnly,true)
  entry.run=a=>{
   assert.deepEqual(Object.keys(a),['rigid'])
   assert.ok(++runs<=2)
   return handler(a)
  }
 }
 tools.push(entry)
}
registerShapeTools(register,{txt})
registerParticles(register,{proj:s('project name'),s,n,txt,P:{
 HOME:'unused',inside(){assert.fail('Project access')},write(){assert.fail('Write')}
}})
const {published}=aiProfile(tools,txt)
const [help,run,get]=published
const costs={}
async function call(t,args,key){
 valid(t.inputSchema,args)
 const content=await t.run(args)
 assert.equal(content.length,1)
 if(key){
  const payload={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args}}
  const reply={jsonrpc:'2.0',id:1,result:{content,isError:false}}
  costs[key]={in:bytes(payload)+1,out:bytes(reply)+1}
 }
 const result=JSON.parse(content[0].text)
 assert.ok(!result.viewError,result.viewError)
 return result
}
const field='rigid.fracture.mode'
const broad=await call(help,{query:'groups'},'search')
assert.deepEqual(broad.matches.slice(0,2).map(m=>m.tool),[tool,'particle_video'])
assert.ok(broad.matches.slice(0,2).every(m=>m.fields[0]===field))
assert.ok(broad.matches.some(m=>m.tool==='design_3d'&&m.fields.includes('bom')))
assert.equal(broad.hint.guide.section,'Distacco di gruppi')
assert.match(broad.hint.description,/One physical split by default/)
assert.equal(broad.hint.declared,false)
const scoped=await call(help,{tool,query:'groups'},'scoped')
const qualified=await call(help,{tool,query:'fracture groups'},'qualified')
const direct=await call(help,{tool,field},'direct')
assert.deepEqual(scoped.hint,broad.hint)
assert.deepEqual(qualified.hint,broad.hint)
assert.deepEqual(direct,{tool,field,...broad.hint})
for(const query of ['groups','rigid groups','fracture groups','fracture.mode','breaks[0].groups','/rigid/breaks/0/groups'])
 assert.deepEqual((await call(help,{tool:'particle_video',query})).hint,broad.hint)
for(const query of ['mode','rigid','detail','radius'])assert.equal((await call(help,{query})).hint,undefined)
for(const [query,target] of [['events','rigid.eventLimit'],['/events','rigid.eventLimit'],
 ['components','rigid.fracture.bonds'],['/damage/bonds/components','rigid.fracture.bonds'],
 ['/damage/bonds/groups','rigid.fracture.bonds.detail']]){
 const result=await call(help,{query})
 assert.equal(result.matches[0].fields[0],target)
 assert.ok(result.hint)
}
assert.equal((await call(help,{tool:'particles',query:'rigid'})).hint.guide.section,'Dividere un modello esistente')
assert.equal((await call(help,{tool:'design_3d',query:'groups'})).matches[0].fields[0],'bom')
assert.equal((await call(help,{tool:'design_3d',query:'groups'})).hint,undefined)
assert.ok((await call(help,{tool,field:'rigid.fracture'})).related.includes(field))
assert.equal(runs,0)

// The compact example from granular, Distacco di gruppi.
const rigid={seconds:.32,hz:100,units:100,gravity:[0,0,0],floor:null,
 bodies:[{id:'pad',size:[1,1,1],mass:4,position:[0,0,0],rotation:[0,1,0,1]},
 {radius:.1,position:[0,.64,.25],velocity:[0,-1,0]},
 {id:'side',radius:.1,position:[0,.8,-.4],velocity:[0,-1,0]}],
 fracture:{mode:'groups',body:'pad',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.3,bonds:{radius:.1}}}
const pick=['/breaks/0/groups','/events','/damage/bonds/components']
for(const p of pick)assert.ok(scoped.hint.description.includes(p))
const selected=await call(run,{tool,args:{rigid},pick},'runWithPick')
const {ref,values}=selected
assert.deepEqual(Object.keys(values),pick)
assert.deepEqual(values[pick[0]],[[10],[11,12]])
assert.equal(values[pick[2]],2)
const events=values[pick[1]]
// Count all impacts, including contacts between the separated blocks.
assert.ok(events.length>=2)
assert.ok(Math.abs(events[0].time-.04)<1e-8)
assert.ok(events.some(e=>Math.abs(e.time-.22)<1e-8&&[e.a,e.b].includes('fragment-12')))
assert.deepEqual((await call(get,{ref,pick},'cachedPick')).values,values)
const checks=await call(get,{ref,pick:['/breaks/0/partial','/damage/bonds/diagnostic','/fracture/mode']})
assert.deepEqual(checks.values,{'/breaks/0/partial':true,'/damage/bonds/diagnostic':false,'/fracture/mode':'groups'})
const full=await call(get,{ref,full:true},'cachedFull')
assert.equal(full.value.breaks.length,1)
assert.deepEqual(full.value.events,events)
assert.equal(full.value.diagnostics.impacts,events.length)
assert.equal(runs,1)

// Keep the first-break lookup and distinguish later indices before the
// generic array-path normalization erases the index.
const nextField='rigid.fracture.progressive'
const second=['/breaks/1/tick','/breaks/1/groups']
for(const name of [tool,'particle_video']){
 const note=await call(help,{tool:name,field:nextField})
 assert.equal(note.declared,false)
 assert.equal(note.guide.section,'Distacco di gruppi')
 for(const term of ['default false','"groups"','accumulate:true','bonds.radius','one local axis',...second])
  assert.ok(note.description.includes(term))
 for(const query of ['progressive','secondo distacco','breaks[1].groups','/rigid/breaks/1/tick',...second]){
  const found=await call(help,{tool:name,query})
  assert.equal(found.matches[0].fields[0],nextField)
  assert.deepEqual(found.hint.guide,note.guide)
 }
 const parent=await call(help,{tool:name,field:'rigid.fracture'})
 assert.ok(parent.related.includes(nextField)&&parent.related.includes('rigid.fracture.accumulate'))
}
assert.deepEqual(await call(get,{ref,pick:second}),{values:{},missing:second})
const edits=[{path:'/rigid/fracture',ops:[['/energyPerArea',.29],['/accumulate',true],['/progressive',true]]}]
const revised=await call(run,{tool,base:ref,edits,pick:second},'progressive')
const expected={'/breaks/1/tick':22,'/breaks/1/groups':[[10],[11],[12]]}
assert.deepEqual(revised.values,expected)
const next=revised.ref
const compact=await call(get,{ref:next,pick:second},'secondPick')
const whole=await call(get,{ref:next,path:'/breaks/1'},'secondFull')
assert.deepEqual(compact.values,expected)
assert.equal(whole.value.tick,expected[second[0]])
assert.deepEqual(whole.value.groups,expected[second[1]])
assert.ok(costs.secondPick.in+costs.secondPick.out<costs.secondFull.in+costs.secondFull.out)
const breaks=await call(get,{ref:next,path:'/breaks'})
assert.deepEqual(breaks.value.map(b=>b.tick),[4,22])
assert.deepEqual(breaks.value[0].groups,[[10],[11,12]])
assert.equal(breaks.value[0].partial,true)
assert.notEqual(breaks.value[1].partial,true)
assert.deepEqual((await call(get,{ref,input:true,path:'/rigid/fracture'})).value,rigid.fracture)
assert.deepEqual((await call(get,{ref,path:'/breaks'})).value,full.value.breaks)
assert.equal(runs,2)
console.log(JSON.stringify({registrations:tools.length,definitions:bytes(published),runs,events:events.length,costs}))
