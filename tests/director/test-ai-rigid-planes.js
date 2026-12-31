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

const section='Resistenza per piano di taglio'
const text=guideSection(readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8'),section)
assert.ok(view(text).complete)
const [start,read,edit]=[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const tools=[],tool='particle_catalog',store=memory(),costs={},cpuUs={}
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number'),txt=v=>({type:'text',text:JSON.stringify(v)})
let calls=0
registerParticles((name,title,description,properties,required,handler,readOnly)=>{
 const t={name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}
 if(name===tool){
  assert.equal(readOnly,true)
  t.run=args=>{
   assert.deepEqual(Object.keys(args),['rigid'])
   assert.ok(++calls<=3)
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
 const before=key&&process.cpuUsage()
 const content=await t.run(args)
 if(key){
  const {user,system}=process.cpuUsage(before)
  cpuUs[key]=user+system
 }
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 if(key){
  const i=request(t,args),o=bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1
  costs[key]=[i,o,i+o]
 }
 return data
}
const prefix='rigid.fracture',field=prefix+'.planeEnergyPerArea'
for(const name of [tool,'particle_video']){
 const parent=await call(help,{tool:name,field:prefix})
 for(const key of ['energy','energyPerArea','planeEnergyPerArea']){
  assert.ok(parent.related.includes(prefix+'.'+key))
  assert.ok(parent.description.includes(key))
 }
 for(const query of ['soglie per piano','plane thresholds','planeEnergyPerArea','/rigid/fracture/planeEnergyPerArea/0/0',
  '/damage/planeEnergyPerArea','/damage/bonds/planes','/damage/bonds/planes/0/remaining','damage.bonds.faces[0].plane']){
  const found=await call(help,{tool:name,query},name===tool&&query==='soglie per piano'?'lookup':undefined)
  assert.equal(found.matches[0].fields[0],field)
  assert.deepEqual(found.hint.guide,{topic:'ai',section})
  assert.match(found.hint.description,/bonds.radius.*J\/m²/)
 }
 for(const query of ['energy','energyPerArea']){
  const previous=await call(help,{tool:name,query})
  assert.equal(previous.matches[0].fields[0],prefix+'.'+query)
  assert.match(previous.hint.description,/planeEnergyPerArea/)
 }
 for(const query of ['solo piani','planes only','bonds.detail:"planes"']){
  const found=await call(help,{tool:name,query})
  assert.equal(found.matches[0].fields[0],prefix+'.bonds.detail')
  assert.match(found.hint.description,/planeEnergyPerArea.*without faces or groups/)
 }
}
assert.equal(calls,0)
assert.equal(edit.base,read.ref)
assert.deepEqual(edit.edits,[{path:'/rigid/fracture/planeEnergyPerArea/0/0',value:.32}])
const changed=structuredClone(start.args)
changed.rigid.fracture.planeEnergyPerArea[0][0]=.32
const literal=request(run,{tool,args:changed,pick:edit.pick})
const before=rigidCacheInfo()
const original=await call(run,start,'initial')
const {page}=await call(get,{...read,ref:original.ref},'columns')
const full=await call(get,{ref:original.ref,path:read.path},'planes')
assert.equal(calls,1)
const revised=await call(run,{...edit,base:original.ref},'edit')
const after=rigidCacheInfo()
const runs=after.runs-before.runs
assert.equal(runs,2)
assert.equal(calls,2)
assert.notEqual(original.ref,revised.ref)
assert.ok(costs.edit[0]<literal)
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const work=.28125 // reduced mass .75, speed 1, restitution .5
const groups=[[10],[11,12]]
assert.deepEqual(original.values['/breaks/0/groups'],groups)
assert.deepEqual(revised.values['/breaks'],[])
assert.deepEqual(page.columns,['#',...read.columns])
assert.equal(page.total,2)
assert.equal(full.value.length,2)
for(const [data,input,first] of [[original,start.args,.24],[revised,changed,.32]]){
 const {args,result}=store.read(data.ref)
 assert.deepEqual(args,input)
 assert.equal(result.diagnostics.impacts,1)
 assert.equal(result.diagnostics.linearCCD.splits,1)
 near(result.events[0].time,.08)
 const {damage}=result
 const {planes,faces}=damage.bonds
 const thresholds=[[first,.34],[],[]]
 assert.deepEqual(damage.planeEnergyPerArea,thresholds)
 near(damage.area,2)
 near(data.values['/damage/threshold'],first+.34)
 near(damage.absorbed,work)
 near(damage.remaining,first+.34-work)
 assert.equal(damage.bonds.exhausted,first===.24?1:0)
 assert.equal(planes.length,2)
 assert.equal(faces.length,2)
 // Weights are proportional to 1 / (distance² + radius²).
 const left=Math.min(first,work*(.16**2+.01**2)/(.04**2+.16**2+2*.01**2))
 for(const [i,p] of planes.entries()){
  const used=i===0?left:work-left
  assert.deepEqual([p.axis,p.index,p.faces],['X',i,1])
  assert.equal(p.exhausted,first===.24&&i===0?1:0)
  near(p.area,1)
  near(p.energyPerArea,thresholds[0][i])
  near(p.capacity,p.area*p.energyPerArea)
  near(p.absorbed,used)
  near(p.remaining,p.capacity-used)
  assert.equal(faces[i].plane,i)
  near(faces[i].absorbed,p.absorbed)
  if(data===original){
   assert.deepEqual(page.value[i],[i,'X',i,p.capacity,p.absorbed,p.remaining])
   assert.deepEqual(full.value[i],p)
  }
 }
}
// The same local failure in mode "all" leaves the physical block intact.
const all=await call(run,{tool,base:original.ref,edits:[{path:'/rigid/fracture/mode',value:'all'}],
 pick:['/damage/bonds/exhausted','/breaks']})
assert.deepEqual(all.values,{'/damage/bonds/exhausted':1,'/breaks':[]})
assert.equal(calls,3)
console.log(JSON.stringify({definitions:bytes(published),costs,cpuUs,literal,runs,table:page.value}))
