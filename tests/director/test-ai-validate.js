// CPU only. Collect the registered schemas but discard every real handler.
import assert from 'node:assert/strict'
import {registerParticles} from '../../mcp/particles.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {valid} from '../../mcp/stdio.js'

const txt=o=>({type:'text',text:JSON.stringify(o)})
const scalar=type=>(description,extra)=>({type,description,...extra})
const s=scalar('string'),n=scalar('number')
let dispatches=0,time=0
const store=memory({now:()=>time,ttl:10}),tools=[]
registerParticles((name,title,description,properties,required)=>{
 tools.push({name,inputSchema:{type:'object',properties,required,additionalProperties:false},
  get run(){dispatches++;throw Error('Real handler lookup forbidden')}})
},{proj:s('project'),s,n,txt,P:{HOME:'unused'}})
const video=tools.find(t=>t.name==='particle_video')
let received
tools.push({name:'echo',inputSchema:video.inputSchema,run(args){received=args;return [txt({ok:true})]}})
const [,run,get]=aiProfile(tools,txt,store).published
assert.equal(run.annotations.readOnlyHint,false)
assert.equal(get.annotations.readOnlyHint,true)
const tool='particle_video'
const request=(args,id=1)=>({jsonrpc:'2.0',id,method:'tools/call',params:{name:'vision_run',arguments:args}})
const bytes=v=>Buffer.byteLength(JSON.stringify(v)+'\n')
async function check(args,id=1){
 const payload={tool,validateOnly:true,...args}
 valid(run.inputSchema,payload)
 const content=await run.run(payload)
 const result=JSON.parse(content[0].text)
 assert.equal(result.scope,'structure')
 assert.equal(result.executed,false)
 assert.equal(result.engineChecked,false)
 assert.equal(result.tool,payload.tool)
 assert.ok(result.ref)
 assert.equal(content.length,1)
 assert.ok(Buffer.byteLength(content[0].text)<=2048)
 const reply={jsonrpc:'2.0',id,result:{content,isError:false}}
 return {result,in:bytes(request(payload,id)),out:bytes(reply)}
}
const read=ref=>JSON.parse(get.run({ref,input:true,full:true})[0].text).value
const shot={camera:'locked',source:'assets/no-file-here.rvp',count:1024,material:'original',
 cue:{at:.5},slowMotion:{rate:.5},motion:{turn:[-10,15]}}
const args={project:'synthetic',name:'test',direction:'manual',video:{size:[360,640],duration:6,fps:24},
 shots:Array.from({length:6},(_,i)=>({...structuredClone(shot),...(i?{from:i}:{})}))}
const invalid=structuredClone(args)
invalid.shots[1].slowMotion.at=.5
invalid.shots[2].cue.at=1
invalid.shots[3].source=12
invalid.shots[4].camera=true
invalid.shots[5].macro={metresPerUnit:.001,widthMetres:.1,distanceMetres:.5,index:4}
const initial=await check({args:invalid})
assert.equal(initial.result.valid,false)
assert.deepEqual(initial.result.errors.map(e=>e.path).sort(),[
 '/shots/1','/shots/2/cue/at','/shots/3/source','/shots/4/camera','/shots/5/macro/part'])
assert.deepEqual(read(initial.result.ref),invalid)
assert.throws(()=>get.run({ref:initial.result.ref}),/input:true/)
const source=store.put('other',{name:'source'},{shot})
const fixes=[
 {path:'/shots/1/slowMotion/at',remove:true},
 {path:'/shots/2/cue/at',value:.5},
 {path:'/shots/3/source',from:source,at:'/shot/source'},
 {path:'/shots/4/camera',from:initial.result.ref,input:true,at:'/shots/0/camera'},
 {path:'/shots/5/macro',remove:true}
]
const fixed=await check({base:initial.result.ref,edits:fixes},2)
const resent=await check({args},2)
assert.equal(fixed.result.valid,true)
assert.equal(resent.result.valid,true)
assert.deepEqual(read(fixed.result.ref),args)
assert.deepEqual(read(initial.result.ref),invalid)
assert.deepEqual(read(resent.result.ref),args)
assert.ok(fixed.in<resent.in)
assert.equal(fixed.out,resent.out)
const edits=[{path:'/shots/5/camera',value:'orbit'}]
const changed=await check({base:fixed.result.ref,args:{name:'variant'},edits})
assert.equal(read(changed.result.ref).shots[5].camera,'orbit')
assert.equal(read(changed.result.ref).name,'variant')
assert.equal(read(fixed.result.ref).shots[5].camera,'locked')
const catalog=args=>check({tool:'particle_catalog',args}).then(x=>x.result)
assert.equal((await catalog({recognize:{ids:[1,1]}})).valid,false)
assert.equal((await catalog({ideas:{drive:'1.bad'}})).valid,false)
// Open objects are checked by the engine only when deliberately executed.
assert.equal((await catalog({rigid:{}})).valid,true)
const overflow=await check({args:{...args,shots:Array(9).fill({wrong:1})}})
assert.equal(overflow.result.errors.length,6)
assert.equal(overflow.result.truncated,true)
const hugeKey=await check({args:{...args,['a'.repeat(700)]:true}})
assert.equal(hugeKey.result.errors[0].pathOmitted,true)
for(const extra of [{tool:'unknown'},{path:'/saved'},{pick:['/name']},{deferImages:true},
 {base:source},{edits:[{path:'/missing/0',value:1}]},{base:'expired'},
 {edits:[{path:'/shots',from:'expired'}]},{edits:[{path:'/name',value:'x',remove:true}]}]){
 await assert.rejects(check({args,...extra}))
}
await assert.rejects(run.run({tool,args,validateOnly:'true'}),/validateOnly/)
const [,tiny]=aiProfile(tools,txt,memory({maxBytes:20})).published
await assert.rejects(tiny.run({tool,args,validateOnly:true}),/memory budget/)
assert.equal(dispatches,0)
assert.equal(received,undefined)
// Only this explicit non-validation request can call our in-memory echo.
const draft=await check({tool:'echo',args})
assert.equal(received,undefined)
await run.run({tool:'echo',base:draft.result.ref})
assert.deepEqual(received,args)
time=10
await assert.rejects(check({base:changed.result.ref}),/expired/)
assert.equal(dispatches,0)
console.log(JSON.stringify({unit:'JSON-RPC bytes including LF, in memory',dispatches,
 first:{in:initial.in,out:initial.out},fix:{in:fixed.in,out:fixed.out},
 resend:{in:resent.in,out:resent.out},
 reuseRequest:bytes(request({tool,base:fixed.result.ref})),repeatRequest:bytes(request({tool,args}))}))
