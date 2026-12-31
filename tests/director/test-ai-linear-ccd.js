// Two one-tick simulations using only the read-only catalog in RAM.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Ritrovare un urto rapido'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const tools=[],tool='particle_catalog',store=memory(),costs={}
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number'),txt=v=>({type:'text',text:JSON.stringify(v)})
let calls=0
registerParticles((name,title,description,properties,required,handler,readOnly)=>{
 const t={name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}
 if(name===tool){
  assert.equal(readOnly,true)
  t.run=args=>{
   assert.deepEqual(Object.keys(args),['rigid'])
   assert.ok(++calls<=2)
   return handler(args)
  }
 }
 tools.push(t)
},{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt,store)
const [help,run,get]=published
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
const field='rigid.linearCCD'
for(const name of [tool,'particle_video']){
 const parent=await call(help,{tool:name,field:'rigid'})
 assert.ok(parent.related.includes(field))
 for(const query of ['urti rapidi in traslazione','sfera veloce','tunneling','linear CCD',
  'rigid.linearCCD:true','/diagnostics/linearCCD/splits','/rigid/diagnostics/linearCCD/skipped',
  'diagnostics.linearCCD.exhausted']){
  const found=await call(help,{tool:name,query},name===tool&&query==='sfera veloce'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],field)
  assert.deepEqual(found.hint.guide,{topic:'granular',section:'Urti rapidi in traslazione'})
 }
}
assert.equal((await call(help,{tool,query:'limitedTicks'})).matches[0].fields[0],'rigid.maxSubsteps')
assert.equal(calls,0)

const time='/events/0/time',impacts='/diagnostics/impacts',stats='/diagnostics/linearCCD'
const rigid=start.args.rigid
assert.equal(rigid.seconds*rigid.hz,1)
assert.equal(rigid.maxSubsteps,1)
assert.equal(rigid.linearCCD,undefined)
const before=rigidCacheInfo()
const missed=await call(run,start,'discrete')
assert.equal(missed.values[impacts],0)
assert.equal(missed.values['/diagnostics/limitedTicks'],1)
assert.deepEqual(missed.missing,[time])
assert.equal(edit.base,'R')
const correction={...edit,base:missed.ref}
const args={rigid:{...rigid,linearCCD:true}}
const literal=request(run,{tool,args,pick:edit.pick})
assert.ok(request(run,correction)<literal)
const hit=await call(run,correction,'continuous')
assert.equal(hit.values[impacts],1)
assert.equal(hit.missing,undefined)
const [sphere,box]=rigid.bodies
const distance=box.position[0]-box.size[0]/2-sphere.position[0]-sphere.radius
const expected=distance/sphere.velocity[0]
assert.ok(Math.abs(expected-.0045)<1e-12)
assert.ok(Math.abs(hit.values[time]-expected)<1e-8)
const {splits,skipped,exhausted}=hit.values[stats]
assert.equal(splits,1)
assert.ok(Number.isInteger(skipped)&&skipped>=0)
assert.equal(exhausted,0)

// The edit reuses only the recipe. A changed collision rule must not
// reuse the trajectory from the discrete solver or modify the first result.
assert.notEqual(missed.ref,hit.ref)
assert.deepEqual(store.read(missed.ref).args,start.args)
assert.deepEqual(store.read(hit.ref).args,args)
assert.deepEqual((await call(get,{ref:missed.ref,pick:[time]})).missing,[time])
const after=rigidCacheInfo()
assert.equal(calls,2)
assert.equal(after.runs-before.runs,2)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,values:hit.values,calls}))
