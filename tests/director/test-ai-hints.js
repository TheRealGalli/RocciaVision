// Help only. Open schemas are synthetic, with no tool handlers.
import assert from 'node:assert/strict'
import {helpTool} from '../../mcp/ai-help.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes} from '../../mcp/ai-view.js'

const names=['particle_catalog','particle_video']
const tools=names.map(name=>({name,inputSchema:{type:'object',properties:{rigid:{type:'object'}}}}))
const snapshot=structuredClone(tools)
const help=helpTool(tools,x=>x)
assert.equal(help.annotations.readOnlyHint,true)
const read=args=>help.run(args)[0]
const reduce='Ridurre i campioni delle pose',wet='Impronta di un urto su un corpo in moto'
for(const [field,section,pattern] of [
 ['fracture.bonds','Danno fra celle',/Does not change release or simulation/],
 ['fracture.bonds.radius','Danno fra celle',/positive radius in solver units/],
 ['fracture.bonds.detail','Danno fra celle',/Optional boolean.*faces.*groups/],
 ['reduce',reduce,/reduction.beforePoses with poses/],
 ['reduce.positionTolerance',reduce,/Required .*model units after scaling/],
 ['reduce.angleTolerance',reduce,/Required .*radians from 0 to π/],
 ['reduce.maxChecks',reduce,/Optional integer 0–160000.*shared/],
 ['contactWet',wet,/contact.contactWet/],
 ['contactWet.body',wet,/visible body/],
 ['contactWet.event',wet,/Zero-based.*default 0/],
 ['contactWet.radius',wet,/positive radius in solver units/],
 ['contactWet.depth',wet,/positive depth in solver units/]
]){
 const path='rigid.'+field
 const result=read({query:path})
 assert.deepEqual(result.matches.map(m=>m.tool),names)
 assert.equal(result.hint.declared,false)
 assert.deepEqual(result.hint.guide,{topic:'granular',section})
 assert.match(result.hint.description,pattern)
 for(const tool of names){
  assert.deepEqual(read({tool,field:path}),{tool,field:path,...result.hint})
  assert.ok(read({tool,field:'rigid'}).related.includes('rigid.'+field.split('.')[0]))
  assert.deepEqual(read({tool,field:'rigid',full:true}).inputSchema,{type:'object'})
 }
}
assert.deepEqual(read({query:'positionTolerance'}).hint,read({query:'rigid.reduce.positionTolerance'}).hint)
for(const tool of names)assert.ok(read({tool,field:'rigid.fracture'}).related.includes('rigid.fracture.bonds'))
assert.deepEqual(tools,snapshot)
// An open-field note is read on demand. It never joins tools/list.
const store=memory()
const {published}=aiProfile(tools,x=>x,store)
const [browse,,get]=published
const defs=JSON.stringify(aiProfile([],x=>x).published)
assert.equal(browse.run({query:'rigid.fracture.bonds'})[0].hint.guide.section,'Danno fra celle')
assert.equal(JSON.stringify(published),defs)
assert.equal(defs.includes('fracture.bonds'),false)
const summary={diagnostic:true,count:2,exhausted:1,components:2,absorbed:1.25}
const faces=[{a:10,b:11,axis:'X',area:.5,capacity:1,absorbed:1},
 {a:11,b:12,axis:'X',area:.5,capacity:1,absorbed:.25}]
const report={damage:{bonds:{...summary,faces,groups:[[10],[11,12]]}}}
const columns=['/a','/b','/axis','/area','/capacity','/absorbed']
for(const prefix of ['', '/rigid']){
 const ref=store.put(prefix?names[1]:names[0],{},prefix?{rigid:report}:report)
 const path=prefix+'/damage/bonds/'
 const [{page}]=get.run({ref,path:path+'faces',columns})
 assert.deepEqual(page.columns,['#',...columns])
 assert.deepEqual(page.value,[[0,10,11,'X',.5,1,1],[1,11,12,'X',.5,1,.25]])
 assert.deepEqual(get.run({ref,path:path+'groups'})[0].value,[[10],[11,12]])
}
const ref=store.put(names[0],{},{damage:{bonds:summary}})
const pick=Object.keys(summary).map(key=>'/damage/bonds/'+key)
assert.deepEqual(get.run({ref,pick})[0].values,Object.fromEntries(pick.map(k=>[k,summary[k.split('/').at(-1)]])))
assert.throws(()=>get.run({ref,path:'/damage/bonds/faces',columns}),/not found/)
// Future schema entries supersede help notes.
const schema={type:'integer',maximum:30}
tools[0].inputSchema.properties.rigid.properties={reduce:{type:'object',properties:{maxChecks:schema}}}
const [declared]=helpTool(tools,x=>x).run({tool:names[0],field:'rigid.reduce.maxChecks',full:true})
assert.deepEqual(declared.inputSchema,schema)
assert.equal(declared.declared,undefined)
console.log('OK: rigid.reduce, rigid.contactWet, fracture bonds and columns. Definition bytes:',bytes(published))
