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
const section='Gioco minimo lungo il percorso'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const text=guideSection(guide,section)
assert.ok(view(text).complete)
const examples=text=>[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const [start,edit]=examples(text)
const field='motionCheck.sweep'
assert.ok((await call(help,{tool,field:'motionCheck'})).related.includes(field))
assert.deepEqual((await call(help,{tool,field})).guide,{topic:'ai',section})
for(const query of ['gioco continuo','sfera-scatola','continuous clearance','sampledClear',
 'motionCheck.sweep','motionCheck.sweep:true','design_3d.motionCheck.sweep','/motionCheck/sweep/minimum/gap']){
 const found=await call(help,{query},query==='gioco continuo'?'lookup':undefined)
 assert.equal(found.matches[0].tool,tool)
 assert.equal(found.matches[0].fields[0],field)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
}
assert.equal((await call(help,{query:'sweep_check'})).matches[0].tool,'sweep_check')
for(const query of ['/explode/path/first/enter','explode.path.first.exit']){
 const found=await call(help,{query})
 assert.equal(found.matches[0].fields[0],'explode')
 assert.equal(found.hint.guide.section,section)
}
assert.equal((await call(help,{query:'/explode/path/first/step'})).matches[0].fields[0],'explode.steps')
assert.equal(calls,0)
assert.equal(edit.base,'R')
assert.equal(edit.edits.length,1)
assert.equal(edit.path,'/motionCheck/sweep')
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)

// A 2 mm cube rotated 45° reaches y = sqrt(2). The ball passes
// directly above that edge after travelling 4 of the 10 mm.
function check(data,quota,status){
 const sweep=data.values?data.values[edit.path]:data.value
 assert.ok(sweep,'Expected motionCheck.sweep from design_3d')
 assert.equal(sweep.status,status)
 assert.equal(sweep.tested,1)
 assert.equal(sweep.unresolved,0)
 const {a,b,p,gap}=sweep.minimum
 assert.deepEqual([a,b].sort(),['fermo','sfera'])
 near(p,.4)
 near(gap,quota-Math.SQRT2-1)
 const {motionCheck,explode}=store.read(data.ref).result
 assert.equal(motionCheck.status,'sampledClear')
 assert.deepEqual(motionCheck.progress,[0,1])
 assert.equal(motionCheck.firstSampledContact,null)
 assert.equal(explode.path.status,status)
 if(status==='interference'){
  // At entry and exit the closest points lie on the two sloping faces.
  const halfWidth=(Math.SQRT2*(2-motionCheck.tolerance)-quota)/10
  near(explode.path.first.enter,p-halfWidth)
  near(explode.path.first.exit,p+halfWidth)
 }else assert.ok(gap>motionCheck.min)
}
const blocked=await call(run,start,'start')
assert.equal(blocked.values['/motionCheck/status'],'sampledClear')
check(blocked,2,'interference')
const clear=await call(run,{...edit,base:blocked.ref},'edit')
check(clear,3,'clear')
assert.equal(calls,2)
assert.notEqual(clear.ref,blocked.ref)
assert.deepEqual(store.read(blocked.ref).args,start.args)
assert.deepEqual(store.read(blocked.ref).result.motionCheck.sweep,blocked.values['/motionCheck/sweep'])
const args=structuredClone(start.args)
args.design.params.quota=3
assert.deepEqual(store.read(clear.ref).args,args)
const literal=request(run,{tool,args,path:edit.path})
assert.ok(costs.edit[0]<literal)

// Solve for the requested clearance directly from the original assembly.
const tuneField='tune.check',tuneSection='Trovare la quota per un gioco continuo'
const inverse=guideSection(guide,tuneSection)
assert.ok(view(inverse).complete)
const [solve]=examples(inverse)
assert.equal(solve.base,edit.base)
assert.deepEqual(solve.pick,['/tune/value','/tune/reached','/motionCheck/sweep/minimum/gap'])
for(const parent of ['tune',field])
 assert.ok((await call(help,{tool,field:parent})).related.includes(tuneField))
for(const query of ['quota automatica','tune clearance','tune.check','tune.check:"sweep"',
 'design_3d.tune.check','/tune/value','/tune/reached']){
 const found=await call(help,{query},query==='quota automatica'?'tuneLookup':undefined)
 assert.equal(found.matches[0].fields[0],tuneField)
 assert.deepEqual(found.hint.guide,{topic:'ai',section:tuneSection})
}
assert.equal(calls,2)
const tuned=await call(run,{...solve,base:blocked.ref},'tune')
const value=tuned.values['/tune/value']
assert.equal(tuned.values['/tune/reached'],true)
near(value,1+Math.SQRT2+.5)
near(tuned.values['/motionCheck/sweep/minimum/gap'],.5)
const input={...start.args,tune:{param:'quota',range:[2,4],check:'sweep',target:.5}}
const saved=store.read(tuned.ref)
assert.deepEqual(saved.args,input)
assert.equal(saved.result.tune.check,'sweep')
assert.ok(Math.abs(saved.result.tune.residual)<=saved.result.tune.epsilon)
near(saved.result.source.design.params.quota,value)
assert.equal(saved.result.motionCheck.sweep.status,'clear')
assert.deepEqual(store.read(blocked.ref).args,start.args)
assert.deepEqual(store.read(clear.ref).args,args)
assert.equal(new Set([blocked.ref,clear.ref,tuned.ref]).size,3)
assert.equal(calls,3)
const literalTune=request(run,{tool,args:input,pick:solve.pick})
assert.ok(costs.tune[0]<literalTune)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,literalTune,calls,values:tuned.values}))
