// Three read-only catalog recipes, synthetic data and RAM only.
import assert from 'node:assert/strict'
import {rigidExchange} from '../../engine/rigid-exchange.js'
import {registerParticles} from '../../mcp/particles.js'
import {valid} from '../../mcp/stdio.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes} from '../../mcp/ai-view.js'
const txt=v=>({type:'text',text:JSON.stringify(v)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
const tools=[],tool='particle_catalog',store=memory()
let runs=0
function register(name,title,description,properties,required,handler,readOnly){
 if(name!==tool)return
 assert.equal(readOnly,true)
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){assert.deepEqual(Object.keys(args),['rigid']);assert.ok(++runs<=3);return handler(args)}})
}
registerParticles(register,{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt,store)
const [help,run,get]=published
const costs={}
async function call(t,args,key){
 valid(t.inputSchema,args)
 const content=await t.run(args)
 assert.ok(Buffer.byteLength(content[0].text)<=2048)
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 if(key){
  const payload={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args}}
  const i=bytes(payload)+1,o=bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1
  costs[key]=[i,o,i+o]
 }
 return data
}

// Synthetic IDs at both ends of the 24-bit range. No context inferred
// from other rows. A list is either complete or explicitly omitted.
const path='/exchange/breaks',ids=['/parts','/sourceParts']
const maxIDs=Array.from({length:32},(_,i)=>0xffffff-31+i)
const fixture=[{parts:[0]}, {sourceParts:[]}, {sourceParts:null}, {parts:maxIDs,sourceParts:maxIDs},
 {parts:[-1],sourceParts:[0x1000000]}, {parts:[1.5],sourceParts:[[1]]},
 {parts:{},sourceParts:[...maxIDs,3]}]
const sample=store.put('sample',{},{exchange:{breaks:fixture}})
const m={missing:true},o={omitted:true}
const projected=await call(get,{ref:sample,path,columns:ids})
assert.deepEqual(projected.page.value,[[0,[0],m],[1,m,[]],[2,m,null],[3,maxIDs,maxIDs],[4,o,o],[5,o,o],[6,o,o]])
const unrelated=store.put('sample',{},{other:fixture})
assert.deepEqual((await call(get,{ref:unrelated,path:'/other',columns:ids,limit:1})).page.value,[[0,o,m]])
// Stress only the page header and two small arrays on four rows.
const key='é'.repeat(315),prefix='/'+key+'/breaks'
const names=Array.from({length:6},(_,i)=>'n'+i+'x'.repeat(73))
const row={...fixture[3],...Object.fromEntries(names.map(k=>[k,'y'.repeat(25)]))}
const dense=store.put('sample',{},{[key]:{breaks:Array(4).fill(row)}})
let offset=0
do{
 const {page}=await call(get,{ref:dense,path:prefix,columns:[...ids,...names.map(k=>'/'+k)],offset})
 assert.ok(page.value.length>0)
 for(const [index,a,b] of page.value){
  assert.equal(index,offset++)
  assert.deepEqual(a,maxIDs)
  assert.deepEqual(b,maxIDs)
 }
 assert.equal(page.next,offset===4?undefined:offset)
}while(offset<4)
assert.equal(runs,0)

// The simultaneous pair in test-rigid-progressive, with impacts hidden.
const ball=(id,x,y,v)=>({id,radius:.06,position:[x,y,0],velocity:[v,0,0]})
const rigid={hz:100,gravity:[0,0,0],floor:null,seconds:.1,units:100,eventLimit:0,
 exchange:{metresPerUnit:1,kilogramsPerUnit:1},
 bodies:[ball('north',-.73,.16,2.5),{id:'pad',size:[1,1,1],position:[0,0,0],mass:4},ball('south',-.73,-.16,2.5),ball('init',.58,0,-1)],
 fracture:{body:'pad',mode:'groups',firstPart:10,progressive:true,accumulate:true,cuts:[[],[.2,.5,.8],[]],bonds:{radius:.025},energyPerArea:.3}}
const {ref}=await call(run,{tool,args:{rigid},pick:['/damage/absorbed']},'setup')
const report=store.read(ref).result
assert.deepEqual(report.events,[])
assert.deepEqual(report.exchange.events,[])
assert.equal(report.exchange.truncated,true)
const columns=['/tick',...ids,'/absorbedJ','/energyJ','/remainingBeforeJ']
const {page}=await call(get,{ref,path,columns},'metric')
assert.equal(page.total,3)
assert.equal(page.next,undefined)
assert.deepEqual(page.columns,['#',...columns])
const {value:all}=await call(get,{ref,path},'full')
assert.deepEqual(page.value.map(([index,tick,parts,source])=>[index,tick,parts,source]),[
 [0,2,[10,11,12,13],m],[1,7,[11],[10,11]],[2,7,[12],[12,13]]])
const parents=[],work=[]
for(const [index,tick,parts,source,absorbed,energy,remaining] of page.value){
 if(index===0){
  assert.deepEqual(absorbed,m)
  assert.deepEqual(source,m)
 }else{
  assert.ok(source.includes(parts[0]))
  assert.ok(absorbed<energy)
  assert.deepEqual(source,all[index-1].groups.find(g=>g.includes(parts[0])))
 }
 parents.push(index===0?parts:source)
 work.push(index===0?Math.min(energy,remaining):absorbed)
}
assert.deepEqual(parents,[[10,11,12,13],[10,11],[12,13]])
for(const [i,w] of [.375,.2625,.2625].entries())assert.ok(Math.abs(work[i]-w)<1e-10)
assert.ok(Math.abs(work.reduce((x,y)=>x+y,0)-report.damage.absorbed)<1e-10)
const shorter=await call(get,{ref,path,columns:columns.slice(0,-1)},'partialFirst')
assert.deepEqual(shorter.page.value,page.value.map(r=>r.slice(0,-1)))
const raw=await call(get,{ref,path:'/breaks',columns:['/tick','/body','/sourceParts','/absorbed','/energy','/remainingBefore']},'raw')
assert.deepEqual(raw.page.value.map(r=>r[3]),[m,[10,11],[12,13]])
assert.deepEqual(raw.page.value.map(r=>r[2]),['pad','fragment-11','fragment-12'])
const video=store.put('sample',{},{rigid:report})
assert.deepEqual((await call(get,{ref:video,path:'/rigid'+path,columns})).page.value,page.value)
for(const query of ['sourceParts','/breaks/1/sourceParts','/exchange/breaks/2/sourceParts']){
 const result=await call(help,{tool,query})
 assert.ok(result.hint.description.includes('sourceParts'))
}
assert.equal(runs,1)
console.log(JSON.stringify({definitions:bytes(published),costs,parents,work,runs}))

// Keep only the initial impact. Discover all faces without first reading count.
for(const query of ['faces','legami danneggiati','lavoro residuo','/damage/bonds/faces','/rigid/damage/bonds/faces']){
 const result=await call(help,{tool,query},query==='lavoro residuo'?'find':undefined)
 assert.equal(result.matches[0].fields[0],'rigid.fracture.bonds.detail')
 assert.equal(result.hint.guide.section,'Danno fra celle')
 assert.match(result.hint.description,/capacity - absorbed/)
}
const {exchange,...scene}=rigid
const single={...scene,seconds:.02,bodies:scene.bodies.filter(b=>b.id==='pad'||b.id==='init'),
 fracture:{...rigid.fracture,bonds:{...rigid.fracture.bonds,detail:true}}}
const faces='/damage/bonds/faces'
const direct=await call(run,{tool,args:{rigid:single},path:faces},'direct')
const one=store.read(direct.ref).result
assert.equal(one.diagnostics.impacts,1)
assert.deepEqual(one.events,[])
assert.equal(one.breaks.length,1)
assert.equal(one.breaks[0].tick,2)
assert.equal(one.damage.bonds.diagnostic,false)
assert.equal(one.damage.bonds.exhausted,1)
assert.deepEqual(direct.value,one.damage.bonds.faces)
const read={ref:direct.ref,path:faces}
assert.deepEqual((await call(get,read,'list')).value,direct.value)
const fields=['/a','/b','/capacity','/absorbed']
const {page:table}=await call(get,{...read,columns:fields},'four')
const six=await call(get,{...read,columns:[...fields,'/axis','/area']},'six')
assert.deepEqual(table.value,six.page.value.map(row=>row.slice(0,5)))
assert.equal(table.total,direct.value.length)
assert.equal(table.next,undefined)
const residual=[]
let cursor=0
do{
 const {page}=await call(get,{...read,columns:fields,limit:2,offset:cursor})
 for(const [index,a,b,capacity,absorbed] of page.value){
  assert.equal(index,residual.length)
  assert.deepEqual([index,a,b,capacity,absorbed],table.value[index])
  assert.ok(Number.isFinite(capacity)&&Number.isFinite(absorbed)&&absorbed>0&&absorbed<=capacity)
  residual.push([a,b,capacity-absorbed])
 }
 assert.ok(page.next===undefined||page.next>cursor)
 cursor=page.next
}while(cursor!==undefined)
assert.deepEqual(residual.map(([a,b])=>[a,b]),[[10,11],[11,12],[12,13]])
assert.equal(residual[1][2],0)
for(const i of [0,2])assert.ok(Math.abs(residual[i][2]-.2625)<1e-10)
assert.ok(Math.abs(residual.reduce((sum,row)=>sum+row[2],0)-one.damage.remaining)<1e-10)
assert.equal(runs,2)
const {find,direct:initial,list,four,six:allFields}=costs
console.log(JSON.stringify({find,initial,list,four,allFields,residual}))

// Same island, two simultaneous contacts, as in test-rigid-contributors.
const local='/breaks/1/contributors',metric='/exchange'+local
for(const query of ['contributors','urti simultanei','/breaks/0/contributors',local,metric,
 '/rigid'+metric+'/0/energyJ','breaks[1].contributors[0].on']){
 const found=await call(help,{tool,query},query==='contributors'?'lookup':undefined)
 assert.equal(found.matches[0].fields[0],'rigid.fracture.progressive')
 assert.deepEqual(found.hint.guide,{topic:'ai',section:'Urti simultanei sulla stessa parte'})
 assert.ok(found.hint.description.includes(metric))
}
assert.equal((await call(help,{tool,query:'progressive'})).hint.guide.section,'Distacco di gruppi')
const [pad,init]=single.bodies
const pair={seconds:.1,hz:100,iterations:12,gravity:[0,0,0],floor:null,eventLimit:0,
 exchange:{metresPerUnit:2,kilogramsPerUnit:3},fracture:single.fracture,
 bodies:[pad,ball('a',-.73,.12,2.5),ball('b',-.73,.38,2.5),init]}
const result=await call(run,{tool,args:{rigid:pair},path:metric},'pair')
const cached={ref:result.ref},both=store.read(result.ref).result
assert.deepEqual(both.events,[])
assert.deepEqual(both.exchange.events,[])
assert.equal(both.exchange.truncated,true)
assert.equal(both.breaks[1].tick,7)
assert.deepEqual(both.breaks[1].sourceParts,[12,13])
const absent='/exchange/breaks/0/contributors'
const picked=await call(get,{...cached,pick:[absent,metric]},'bothSplits')
assert.deepEqual(picked,{missing:[absent],values:{[metric]:result.value}})
const scan=await call(get,{...cached,path:'/breaks',columns:['/tick','/contributors/0/on']},'scan')
assert.deepEqual(scan.page.value,[[0,2,m],[1,7,'a']])
for(const [path,key,unit] of [[local,'solver','energy'],[metric,'si','energyJ']]){
 const {value}=await call(get,{...cached,path},key)
 const {page}=await call(get,{...cached,path,columns:['/body','/on','/'+unit]},key+'Columns')
 assert.deepEqual(page.value,value.map((c,i)=>[i,c.body,c.on,c[unit]]))
 assert.deepEqual(value.map(c=>[c.body,c.on]),[['fragment-12','a'],['fragment-13','b']])
 const split=path===metric?both.exchange.breaks[1]:both.breaks[1]
 assert.ok(Math.abs(value.reduce((s,c)=>s+c[unit],0)-split[unit])<1e-10)
}
for(const [i,c] of result.value.entries())
 assert.ok(Math.abs(c.energyJ-12*both.breaks[1].contributors[i].energy)<1e-10)
const lengths=store.put('sample',{},{exchange:rigidExchange(both,{metresPerUnit:2})})
const noMass=await call(get,{ref:lengths,path:metric,columns:['/on','/energyJ']})
assert.deepEqual(noMass.page.value,[[0,'a',m],[1,'b',m]])
assert.equal(runs,3)
const {lookup,pair:setup,bothSplits,scan:locate,solver,solverColumns,si,siColumns}=costs
console.log(JSON.stringify({lookup,setup,bothSplits,locate,solver,solverColumns,si,siColumns,contributors:result.value}))
