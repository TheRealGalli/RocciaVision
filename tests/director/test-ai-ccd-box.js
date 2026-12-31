// One central impact, two speeds. The guide examples run in memory.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Confrontare due velocità di impatto'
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
for(const name of [tool,'particle_video']){
 for(const query of ['urto fra scatole','scatole in traslazione','scatole inclinate','box-box CCD','sfera veloce']){
  const found=await call(help,{tool:name,query},name===tool&&query==='urto fra scatole'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],'rigid.linearCCD')
  assert.deepEqual(found.hint.guide,{topic:'granular',section:'Urti rapidi in traslazione'})
  assert.match(found.hint.description,/box–box translation.*fixed orientation.*Rotating boxes stay discrete/)
 }
}
assert.equal(calls,0)
const {rigid}=start.args
assert.equal(rigid.seconds*rigid.hz,1)
assert.equal(rigid.maxSubsteps,1)
assert.equal(rigid.linearCCD,true)
assert.deepEqual(rigid.gravity,[0,0,0])
assert.equal(rigid.floor,null)
assert.equal(rigid.fracture.energy,100)
assert.equal(edit.base,'R')
assert.deepEqual(edit.edits,[{path:'/rigid/bodies/0/velocity/0',value:20}])
assert.deepEqual(edit.pick,start.pick)
const changed=structuredClone(start)
changed.args.rigid.bodies[0].velocity[0]=20
const literal=request(run,changed)
const time='/events/0/time',peak='/damage/peak',detached='/breaks/0/detachedAt'
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-7,x+' != '+y)
const before=rigidCacheInfo()
const low=await call(run,start,'low')
const high=await call(run,{...edit,base:low.ref},'high')
const after=rigidCacheInfo()
assert.equal(after.runs-before.runs,2)
assert.notEqual(low.ref,high.ref)
assert.ok(costs.high[0]<literal)
for(const [data,input,v] of [[low,start,16],[high,changed,20]]){
 const {args,result}=store.read(data.ref)
 assert.deepEqual(args,input.args)
 assert.equal(result.diagnostics.impacts,1)
 assert.deepEqual(result.diagnostics.linearCCD,{splits:1,skipped:0,exhausted:0})
 // Face separation 0.8 m, reduced mass 0.75 kg, restitution 0.5.
 const loss=.5*.75*v*v*(1-.5**2)
 near(data.values[time],.8/v)
 for(const [i,x] of [-.1,0,0].entries())near(result.events[0].point[i],x)
 near(result.events[0].impulse,.75*v*1.5)
 near(data.values[peak],loss)
 near(result.damage.remaining,Math.max(0,100-loss))
 if(loss<100){
  assert.deepEqual(data.missing,[detached])
  assert.equal(result.breaks.length,0)
 }else{
  assert.equal(data.missing,undefined)
  assert.equal(result.breaks.length,1)
  near(result.breaks[0].time,data.values[time])
  near(data.values[detached],.1)
 }
}
assert.deepEqual((await call(get,{ref:low.ref,pick:[detached]})).missing,[detached])
assert.deepEqual(rigidCacheInfo(),after)
assert.equal(calls,2)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,low:low.values,high:high.values,calls}))
