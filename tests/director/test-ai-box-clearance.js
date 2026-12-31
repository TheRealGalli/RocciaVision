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
 if(name!==tool&&name!=='sweep_check')return
 assert.equal(readOnly,true)
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){assert.equal(name,tool);assert.ok(++calls<=3);return handler(args)}})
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
const section='Gioco fra scatole'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const text=guideSection(guide,section)
assert.ok(view(text).complete)
const examples=text=>[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const [start,edit]=examples(text)
const field='motionCheck.sweep'
for(const query of ['gioco fra scatole','scatola-scatola','distanza euclidea','box-box clearance','euclidean distance']){
 const found=await call(help,{query},query==='gioco fra scatole'?'lookup':undefined)
 assert.equal(found.matches[0].tool,tool)
 assert.equal(found.matches[0].fields[0],field)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
 assert.match(found.hint.description,/Euclidean/)
}
// A scoped design lookup must not lead to the rigid collision solver.
for(const query of ['scatole in traslazione','box-box']){
 const found=await call(help,{tool,query})
 assert.equal(found.matches[0].fields[0],field)
}
const exact=await call(help,{tool,field})
assert.match(exact.description,/Euclidean/)
assert.equal(exact.guide.section,'Gioco minimo lungo il percorso')
assert.equal((await call(help,{query:'sweep_check'})).matches[0].tool,'sweep_check')
assert.equal(calls,0)
assert.equal(edit.base,'R')
assert.equal(edit.path,start.path)
assert.deepEqual(edit.edits,[{path:'/design/parts/0/at/1',value:4}])
const changed=structuredClone(start)
changed.args.design.parts[0].at[1]=4
const original=await call(run,start,'original')
const revised=await call(run,{...edit,base:original.ref},'edit')
assert.notEqual(original.ref,revised.ref)
const literal=request(run,changed)
assert.ok(costs.edit[0]<literal)
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' != '+y)
for(const [data,input,y,status] of [[original,start,3,'clear'],[revised,changed,2,'belowMinimum']]){
 const {args,result}=store.read(data.ref)
 assert.deepEqual(args,input.args)
 assert.equal(result.motionCheck.status,'sampledClear')
 assert.deepEqual(result.motionCheck.progress,[0,1])
 const {minimum,tested,unresolved}=data.value
 assert.equal(tested,1)
 assert.equal(unresolved,0)
 assert.equal(data.value.status,status)
 assert.deepEqual([minimum.a,minimum.b].sort(),['a','b'])
 // Centre separation in X is |8p - 4|. The intervals first touch
 // at 1/4 and continue to overlap up to 3/4. Both Y and Z gaps persist.
 near(minimum.p,.25)
 near(minimum.gap,Math.hypot(y,4))
 assert.ok(minimum.gap>Math.max(y,4))
 assert.equal(minimum.gap<args.motionCheck.min,status==='belowMinimum')
}
assert.equal(calls,2)

// Use the original reference with the 5 mm gap, not its lowered variant.
const witnessField='motionCheck.witness',witnessSection='Punti del gioco minimo'
const detail=guideSection(guide,witnessSection)
assert.ok(view(detail).complete)
const [inspect]=examples(detail)
assert.equal(inspect.base,edit.base)
assert.equal(inspect.path,'/motionCheck/sweep/witness')
assert.ok(exact.related.includes(witnessField))
assert.ok((await call(help,{tool,field:'motionCheck'})).related.includes(witnessField))
for(const query of ['punti più vicini','normale di separazione','closest points','motionCheck.witness:true',
 'design_3d.motionCheck.witness','sweep.witness.normal',inspect.path,inspect.path+'/pointB']){
 const found=await call(help,{query},query==='punti più vicini'?'witnessLookup':undefined)
 assert.equal(found.matches[0].fields[0],witnessField)
 assert.deepEqual(found.hint.guide,{topic:'ai',section:witnessSection})
}
const requestWitness={...inspect,base:original.ref}
const withPoints=structuredClone(start.args)
withPoints.motionCheck.witness=true
const literalWitness=request(run,{tool,args:withPoints,path:inspect.path})
assert.ok(request(run,requestWitness)<literalWitness)
const response=await call(run,requestWitness,'witness')
assert.equal(calls,3)
const saved=store.read(response.ref)
assert.deepEqual(saved.args,withPoints)
assert.deepEqual(saved.result.motionCheck.sweep.minimum,original.value.minimum)
assert.deepEqual(store.read(original.ref).args,start.args)
assert.ok(response.value)
const {pointA,pointB,normal,localA,localB,partA,partB}=response.value
assert.deepEqual([partA,partB],[0,1])
const vector=(v,expected)=>{
 assert.equal(v.length,3)
 v.forEach((x,i)=>near(x,expected[i]))
}
vector(pointA,[-1.75,4,5])
vector(pointB,[-1.75,1,1])
vector(localA,[1,-1,-1])
vector(localB,[-1,1,1])
vector(normal,[0,-.6,-.8])
const delta=pointB.map((x,i)=>x-pointA[i])
vector(delta,[0,-3,-4])
near(Math.hypot(...normal),1)
near(Math.hypot(...delta),5)
vector(delta,normal.map(x=>x*original.value.minimum.gap))
console.log(JSON.stringify({definitions:bytes(published),costs,literal,literalWitness,calls,
 initial:original.value,revised:revised.value,witness:response.value}))
