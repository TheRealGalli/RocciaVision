// Keep the registrations, discard all handlers. Nothing may open an RVP,
// create a model, resolve a project or run a physics/design calculation.
import assert from 'node:assert/strict'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {inspectArguments} from '../../mcp/ai-validate.js'
import {bytes} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const txt=v=>({type:'text',text:JSON.stringify(v)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
let dispatches=0
const tools=[]
function register(name,title,description,properties,required){
 if(!['design_3d','particle_catalog','particles'].includes(name))return
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  get run(){dispatches++;throw Error('No handler access')}})
}
registerShapeTools(register,{txt})
registerParticles(register,{proj:s('project'),s,n,txt,P:{HOME:'unused',inside(){assert.fail('Project access')}}})
const {published}=aiProfile(tools,txt)
const [help,run,get]=published
const read=(t,args)=>JSON.parse(t.run(args)[0].text)
const input=ref=>read(get,{ref,input:true,full:true}).value
async function check(args){
 const a={validateOnly:true,...args}
 valid(run.inputSchema,a)
 const content=await run.run(a)
 const data=JSON.parse(content[0].text)
 assert.ok(data.ref)
 assert.equal(data.executed,false)
 assert.equal(data.engineChecked,false)
 assert.ok(bytes(data)<=2048)
 const req={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'vision_run',arguments:a}}
 const res={jsonrpc:'2.0',id:1,result:{content,isError:false}}
 return {data,in:bytes(req)+1,out:bytes(res)+1}
}
const tool='particles',field='partition.rigid'
const hint=read(help,{tool,field})
assert.equal(hint.declared,false)
assert.deepEqual(hint.guide,{topic:'granular',section:'Dividere un modello esistente'})
assert.ok(hint.description.includes('"input":true'))
assert.ok(read(help,{tool,field:'partition'}).related.includes(field))
assert.equal(read(help,{query:field}).hint.description,hint.description)
const rigid={seconds:.125,eventLimit:1,design:{unit:'mm',params:{h:100},parts:[
 {name:'box',at:[0,100,0],size:[100,'h',100],density:1000}]},
 fracture:{body:'box',firstPart:10,cuts:[[.2,.65],[],[.5]],energyPerArea:30}}
const catalog=await check({tool:'particle_catalog',args:{rigid}})
assert.equal(catalog.data.valid,true)
const args={project:'studio',name:'celle',partition:{file:'assets/originale.rvp',part:3}}
const edit={path:'/partition/rigid',from:catalog.data.ref,at:'/rigid',input:true}
const reused=await check({tool,args,edits:[edit]})
const expected={...args,partition:{...args.partition,rigid}}
const literal=await check({tool,args:expected})
assert.equal(reused.data.valid,true)
assert.deepEqual(input(reused.data.ref),expected)
assert.deepEqual(input(literal.data.ref),expected)
assert.equal(reused.out,literal.out)
assert.ok(reused.in<literal.in)
await assert.rejects(check({tool,args,edits:[{...edit,input:false}]}),/input:true/)
const revised=await check({tool,base:reused.data.ref,edits:[{path:'/partition/rigid/design/params/h',value:125}]})
assert.equal(input(revised.data.ref).partition.rigid.design.params.h,125)
assert.deepEqual(input(catalog.data.ref),{rigid})
assert.deepEqual(input(reused.data.ref),expected)

// Same six errors and exact same pointers in both formats.
const parts=count=>({design:{unit:'mm',parts:Array(count).fill(null)}})
const model=(count,groupErrors)=>({tool:'design_3d',args:parts(count),...(groupErrors?{groupErrors}:{})})
const flat=r=>r.errors.flatMap(({message,paths})=>paths.map(path=>({path,message})))
const plain=await check(model(6))
const grouped=await check(model(6,true))
assert.deepEqual(flat(grouped.data),plain.data.errors)
assert.equal(grouped.data.errors.length,1)
assert.ok(grouped.out<plain.out)
assert.ok(grouped.in+grouped.out<plain.in+plain.out)

// Each retry uses exactly the paths that came back. A common prefix keeps
// the list edits short. Stop only when both prepared documents agree.
const part=i=>({name:'p'+i,at:[i*20,0,0],size:[10,10,10]})
async function fix(groupErrors){
 let request=model(18,groupErrors)
 const cost={calls:0,in:0,out:0}
 for(;;){
  const r=await check(request)
  cost.in+=r.in
  cost.out+=r.out
  assert.ok(++cost.calls<=4)
  if(r.data.valid){
   assert.deepEqual(input(r.data.ref),{design:{unit:'mm',parts:Array.from({length:18},(_,i)=>part(i))}})
   return cost
  }
  const issues=groupErrors?flat(r.data):r.data.errors
  const path='/design/parts'
  const ops=issues.map(e=>{
   assert.match(e.path,/^\/design\/parts\/\d+$/)
   const suffix=e.path.slice(path.length)
   return [suffix,part(Number(suffix.slice(1)))]
  })
  request={tool:'design_3d',base:r.data.ref,edits:[{path,ops}],...(groupErrors?{groupErrors}:{})}
 }
}
const legacy=await fix(false),compact=await fix(true)
assert.equal(legacy.calls,4)
assert.equal(compact.calls,2)
assert.ok(compact.in+compact.out<legacy.in+legacy.out)

// Interleaved groups, escaped keys, exact count cap and byte cap.
const mixed=model(5,true)
mixed.args.design.parts=[null,1,{},null,2]
const issues=(await check(mixed)).data.errors
assert.deepEqual(issues.map(e=>e.paths),[['/design/parts/0','/design/parts/3'],['/design/parts/1','/design/parts/4']])
const invalid={type:'object',properties:{},additionalProperties:false}
const escaped=inspectArguments(invalid,{'a~/b':1},true)
assert.deepEqual(escaped.errors[0].paths,['/a~0~1b'])
const exact=(await check(model(40,true))).data
assert.equal(exact.truncated,undefined)
assert.equal(flat(exact).length,40)
const overflow=(await check(model(41,true))).data
assert.equal(overflow.truncated,true)
assert.deepEqual(overflow.errors,exact.errors)
const wide=Object.fromEntries(Array.from({length:8},(_,i)=>['è'.repeat(120)+i,0]))
const limited=inspectArguments(invalid,wide,true)
assert.equal(limited.truncated,true)
assert.ok(bytes(limited.errors)<=1600)
assert.equal(inspectArguments(invalid,{['x'.repeat(700)]:1},true).errors[0].pathOmitted,true)
for(const validateOnly of [undefined,false])await assert.rejects(run.run({tool,args,groupErrors:true,validateOnly}),/validateOnly/)
await assert.rejects(run.run({tool,args,validateOnly:true,groupErrors:'yes'}),/groupErrors/)
assert.equal(dispatches,0)
console.log(JSON.stringify({partition:{literal:literal.in,reused:reused.in,out:reused.out},
 six:{plain:[plain.in,plain.out],grouped:[grouped.in,grouped.out]},legacy,compact,dispatches,definitions:bytes(published)}))
