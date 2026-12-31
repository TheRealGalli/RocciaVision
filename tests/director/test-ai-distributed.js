// One tick per scene. All inputs are synthetic and kept in RAM.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rigidCacheInfo} from '../../engine/rigid-scene.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const section='Danno distribuito su più punti'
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
const field='rigid.fracture.bonds.distributed'
for(const name of [tool,'particle_video']){
 const direct=await call(help,{tool:name,field})
 assert.deepEqual(direct.guide,{topic:'ai',section})
 assert.match(direct.description,/One impact remains one event/)
 for(const query of ['danno distribuito','distributed damage','multi-point impact','bonds.distributed:true',
  '/rigid/fracture/bonds/distributed','/damage/bonds/distribution','damage.bonds.distribution.points',
  '/rigid/damage/bonds/distribution/multiPointHits','/damage/bonds/distribution/maxPoints','fallbackHits',
  '/damage/bonds/distribution/hits','/damage/bonds/distribution/fallbackHits']){
  const found=await call(help,{tool:name,query},name===tool&&query==='danno distribuito'?'lookup':undefined)
  assert.equal(found.matches[0]?.fields[0],field,query)
  assert.deepEqual(found.hint.guide,direct.guide)
 }
 // Several contacts of one impact differ from several impacts of one island.
 const simultaneous=await call(help,{tool:name,query:'urti simultanei'})
 assert.equal(simultaneous.matches[0]?.fields[0],'rigid.fracture.progressive')
}
assert.equal(calls,0)
assert.deepEqual(edit.edits,[{path:'/rigid/fracture/bonds/distributed',value:true}])
const changed=structuredClone(start.args)
changed.rigid.fracture.bonds.distributed=true
const literal=request(run,{tool,args:changed,pick:edit.pick})

const before=rigidCacheInfo()
const original=await call(run,start,'initial')
const revised=await call(run,{...edit,base:original.ref},'edit')
const runs=rigidCacheInfo().runs-before.runs
assert.equal(calls,2)
assert.equal(runs,2)
assert.notEqual(original.ref,revised.ref)
assert.ok(costs.edit[0]<literal)
const old=store.read(original.ref),current=store.read(revised.ref)
assert.deepEqual(old.args,start.args)
assert.deepEqual(current.args,changed)
assert.ok(!Object.hasOwn(old.result.damage.bonds,'distribution'))
const distribution={hits:1,points:4,multiPointHits:1,maxPoints:4,fallbackHits:0}
assert.deepEqual(revised.values['/damage/bonds/distribution'],distribution)
assert.deepEqual(current.result.events,old.result.events)
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
const work=[]
for(const [callResult,{result}] of [[original,old],[revised,current]]){
 const {events,diagnostics,damage,breaks}=result
 assert.equal(events.length,1)
 assert.equal(events[0].b,null)
 assert.equal(events[0].tick,1)
 near(events[0].speed,1.5)
 assert.equal(diagnostics.impacts,1)
 assert.equal(diagnostics.limitedTicks,0)
 assert.equal(diagnostics.linearCCD,undefined)
 assert.equal(damage.hits,1)
 assert.deepEqual(breaks,[])
 const faces=damage.bonds.faces
 assert.equal(faces.length,2)
 const used=start.pick.map(path=>callResult.values[path])
 assert.deepEqual(used,faces.map(f=>f.absorbed))
 assert.ok(used.every(x=>x>0))
 near(used[0]+used[1],damage.absorbed)
 near(damage.bonds.absorbed,damage.absorbed)
 near(damage.remaining+damage.absorbed,start.args.rigid.fracture.energy)
 // Unit mass and no bounce. Dissipation cannot exceed incoming kinetic energy.
 assert.ok(damage.absorbed<=.5*events[0].speed**2+1e-9)
 work.push(used)
}
near(old.result.damage.absorbed,current.result.damage.absorbed)
// At 1.5 units/s the initial kinetic energy is 1.125. Either corner
// may represent the original impact. The two distances are 1/3 and 2/3.
const input=.5*1.5**2,r2=start.args.rigid.fracture.bonds.radius**2
const nearShare=input*(r2+4/9)/(2*r2+5/9)
near(Math.max(...work[0]),nearShare)
near(Math.min(...work[0]),input-nearShare)
for(const amount of work[1])near(amount,input/2)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,work,distribution,runs}))
