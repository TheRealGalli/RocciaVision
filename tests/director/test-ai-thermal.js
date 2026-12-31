// One bore and an axial slide, with and without a shared temperature range.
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
  run(args){assert.equal(args.detail,'model');assert.ok(++calls<=3);return handler(args)}})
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
const section='Gioco termico fra foro e perno',field='design.checks[].fit.thermal'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))

const note=await call(help,{tool,field:'design.checks[0].fit.thermal'})
assert.deepEqual(note.guide,{topic:'ai',section})
assert.match(note.description,/deltaK.*shaftPPM.*holePPM.*ppm\/K/)
assert.deepEqual(note.related,['deltaK','shaftPPM','holePPM'].map(k=>field+'.'+k))
for(const query of ['gioco termico','dilatazione termica','thermal fit','thermal clearance','fit.thermal','bore.fit.thermal',
 'design_3d.design.checks[0].fit.thermal','/design/checks/0/fit/thermal','/checks/0/fit/thermal/reference',
 '/checks/0/fit/thermal/criticalK/0','checks[0].fit.thermal.criticalK','fit.thermal.reference','/motionCheck/insertion/minimum/deltaK',
 'motionCheck.insertion.maximum.deltaK','intervallo termico','/checks/0/fit/thermal/radialWindowK',
 '/motionCheck/insertion/radialWindowK','motionCheck.insertion.radialWindowK[1]']){
 const found=await call(help,{query},query==='gioco termico'?'lookup':undefined)
 assert.equal(found.matches[0]?.fields[0],field,query)
 assert.deepEqual(found.hint.guide,note.guide)
}
for(const key of ['deltaK','shaftPPM','holePPM']){
 const found=await call(help,{query:'/design/checks/0/fit/thermal/'+key})
 assert.equal(found.matches[0].fields[0],field+'.'+key)
 assert.deepEqual(found.hint.guide,note.guide)
}
assert.equal((await call(help,{query:'gioco radiale'})).matches[0].fields[0],'design.checks[].fit')
assert.equal((await call(help,{query:'/motionCheck/insertion/minimum/gap'})).matches[0].fields[0],'motionCheck.insertion')
assert.equal(calls,0)

const thermal={deltaK:[-20,80],shaftPPM:23,holePPM:12}
assert.deepEqual(edit.edits,[{path:'/design/checks/0/fit/thermal',value:thermal}])
const changed=structuredClone(start.args)
changed.design.checks[0].fit.thermal=thermal
const original=await call(run,start,'reference')
const heated=await call(run,{...edit,base:original.ref},'thermal')
const literal=request(run,{tool,args:changed,pick:edit.pick})
assert.ok(literal>costs.thermal[0])
assert.equal(calls,2)
assert.notEqual(original.ref,heated.ref)
const first=store.read(original.ref),last=store.read(heated.ref)
assert.deepEqual(first.args,start.args)
assert.deepEqual(last.args,changed)
const cold=first.result,warm=last.result
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
const range=(actual,expected)=>{
 assert.equal(actual.length,2)
 expected.forEach((v,i)=>near(actual[i],v))
}
assert.equal(original.values['/pass'],true)
assert.equal(heated.values['/pass'],false)
assert.deepEqual(heated.values['/checks/0/fit/thermal/criticalK'],[80,-20])
assert.deepEqual(warm.parts,cold.parts)
const base=cold.checks[0],check=warm.checks[0]
assert.equal(base.fit.thermal,undefined)
assert.equal(cold.motionCheck.insertion.minimum.deltaK,undefined)
range(original.values['/checks/0/fit/radial'],[.05,.10])
range(base.fit.diametral,[.16,.22])
const info=check.fit.thermal
range(info.reference,base.fit.diametral)
for(const key of Object.keys(thermal))assert.deepEqual(info[key],thermal[key])
// Signed deviations precede expansion. Both diameters use the same
// temperature change at each endpoint, including the cold maximum.
const gap=(hole,shaft,t)=>hole*(1+12e-6*t)-shaft*(1+23e-6*t)
const dmin=gap(99.98,99.82,80),dmax=gap(100.01,99.79,-20)
const lo=dmin/2-.03,hi=dmax/2-.01
range(check.fit.diametral,[dmin,dmax])
range(heated.values['/checks/0/fit/radial'],[lo,hi])
near(check.value,lo)
near(lo,.006156)
for(const k of ['eccentricity','nominal','overlap'])near(check[k],base[k])
range(check.fit.overlap,base.fit.overlap)
const old=cold.motionCheck.insertion,current=warm.motionCheck.insertion
assert.equal(old.status,'clear')
assert.equal(current.status,'belowMinimum')
const lastK=(.05-.02+warm.tolerance)/.00054805
range(info.radialWindowK,[-20,lastK])
range(current.radialWindowK,[-20,lastK])
near(current.minimum.gap,lo)
near(current.maximum.gap,hi)
assert.deepEqual([current.minimum.deltaK,current.maximum.deltaK],[80,-20])
for(const k of ['possible','guaranteed','nominal','nominalMinimum','peakOverlap'])assert.deepEqual(current[k],old[k])
// Equal values at both endpoints. Keep this control outside the measured example.
const tie=await call(run,{tool,base:heated.ref,edits:['shaftPPM','holePPM'].map(key=>({
 path:'/design/checks/0/fit/thermal/'+key,value:0
})),pick:edit.pick})
assert.equal(calls,3)
assert.equal(tie.values['/pass'],true)
range(tie.values['/checks/0/fit/radial'],base.fit.radial)
assert.deepEqual(tie.values['/checks/0/fit/thermal/criticalK'],[-20,-20])
assert.deepEqual(store.read(heated.ref).args,changed)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,reference:info.reference,radial:check.fit.radial,
 criticalK:info.criticalK,status:current.status,calls}))
