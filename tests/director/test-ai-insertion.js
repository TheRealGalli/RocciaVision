// Two in-memory assemblies, with no particle, file or rendering handlers.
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
  run(args){assert.equal(args.motionCheck.pairs,undefined);assert.ok(++calls<=2);return handler(args)}})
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
const section='Inserire un perno nella boccola',field='motionCheck.insertion'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
assert.ok((await call(help,{tool,field:'motionCheck'})).related.includes(field))
const note=await call(help,{tool,field})
assert.ok(note.related.includes('design.checks[].fit'))
for(const query of ['inserimento perno','ingaggio garantito','bore insertion','motionCheck.insertion:0',
 'design_3d.motionCheck.insertion','insufficientOverlap','peakOverlap','/motionCheck/insertion/minimum/gap',
 'motionCheck.insertion.nominalMinimum.p','/motionCheck/insertion/guaranteed/0']){
 const found=await call(help,{query},query==='inserimento perno'?'lookup':undefined)
 assert.equal(found.matches[0].fields[0],field)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
}
assert.equal((await call(help,{query:'bore fit'})).matches[0].fields[0],'design.checks[].fit')
assert.equal((await call(help,{query:'sampledClear'})).matches[0].fields[0],'motionCheck.sweep')
// Discovery only. Leave the two forward evaluations below unchanged.
const tuneSection='Regolare il gioco di inserimento'
const inverse=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),tuneSection)
assert.ok(view(inverse).complete)
assert.match(inverse,/tune\.check:"insertion"/)
assert.ok(note.related.includes('tune.check'))
for(const query of ['tune.check:"insertion"','design_3d.tune.check:insertion','tune insertion','quota di inserimento']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],'tune.check')
 assert.deepEqual(found.hint.guide,{topic:'ai',section:tuneSection})
 assert.match(found.hint.description,/target >= 0.*guaranteed axial engagement.*fixed-order.*minOverlap.*max/)
}
for(const query of ['tune.check','tune.check:"sweep"','quota automatica']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],'tune.check')
 assert.equal(found.hint.guide.section,'Trovare la quota per un gioco continuo')
}
assert.equal(calls,0)
assert.equal(start.args.motionCheck.insertion,0)
assert.equal(edit.base,'R')
assert.deepEqual(edit.edits,[{path:'/joints/0/shift/1',value:-12}])
const changed=structuredClone(start.args)
changed.joints[0].shift[1]=-12
const literal=request(run,{tool,args:changed,pick:edit.pick})
const original=await call(run,start,'initial')
const corrected=await call(run,{...edit,base:original.ref},'edit')
assert.equal(calls,2)
assert.ok(costs.edit[0]<literal)
assert.notEqual(original.ref,corrected.ref)
assert.equal(original.values['/pass'],false)
assert.equal(original.values['/motionCheck/status'],'sampledClear')
const path='/motionCheck/insertion'
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
for(const [reply,args,travel,status] of [[original,start.args,10,'insufficientOverlap'],[corrected,changed,12,'clear']]){
 const snapshot=store.read(reply.ref)
 assert.deepEqual(snapshot.args,args)
 const {pass,motionCheck}=snapshot.result
 assert.equal(pass,false) // Initially the pin lies outside the sleeve.
 assert.equal(motionCheck.status,'sampledClear')
 assert.equal(motionCheck.pairCount,1)
 const trial=motionCheck.insertion
 assert.equal(trial.status,status)
 assert.deepEqual([trial.check,trial.a,trial.b],[0,'a','b'])
 // Centre offset 14 - travel*p, reach 10 mm, axial uncertainty ±1 mm.
 for(const [key,distance] of [['possible',3],['nominal',4],['guaranteed',5]]){
  assert.equal(trial[key].length,1)
  const [[from,to]]=trial[key]
  near(from,distance/travel)
  near(to,1)
 }
 near(trial.peakOverlap.value,travel-5)
 near(trial.peakOverlap.p,1)
 // Offset X increases from 0.1 to 0.2. The largest possible clearance
 // occurs at the first possible engagement, including its boundary.
 const first=3/travel
 for(const [key,p,gap] of [['minimum',1,.25],['maximum',first,.45-.1*first],['nominalMinimum',1,.3]]){
  near(trial[key].gap,gap)
  near(trial[key].p,p)
  assert.equal(trial[key].step,0)
 }
 if(reply===original)assert.deepEqual(reply.values[path],trial)
 else{
  assert.equal(reply.values[path+'/status'],status)
  assert.deepEqual(reply.values[path+'/peakOverlap'],trial.peakOverlap)
 }
}
console.log(JSON.stringify({definitions:bytes(published),costs,literal,calls,initial:original.values[path],corrected:corrected.values}))
