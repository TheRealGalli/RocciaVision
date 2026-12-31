import {valid} from '../../mcp/stdio.js'
import assert from 'node:assert/strict'
import {memory,prepare,select} from '../../mcp/ai-memory.js'
import {aiProfile} from '../../mcp/ai-profile.js'

// Deterministic expiry and eviction. Only reads of own JSON data are allowed.
let time=0
const store=memory({maxBytes:400,maxEntries:2,ttl:10,now:()=>time})
const first=store.put('x',{list:[1,2],a:0},{'a/b':{'~':3}})
const change=(edits,base=first)=>prepare(store,{tool:'x',edits,base})
assert.deepEqual(change([{path:'/a',from:first,at:'/a~1b/~0'},{path:'/list/-',value:4},
 {path:'/list/0',remove:true}]),{list:[2,4],a:3})
assert.equal(change([{path:'/a',value:null}]).a,null)
assert.deepEqual(change([{path:'',from:first,at:'/a~1b'}]),{'~':3})
assert.deepEqual(select(store.read(first),true),{list:[1,2],a:0})
for(const edit of [{path:'/a',value:1,remove:true},{path:'/a',input:true,value:1},
 {path:'/list/3',value:1},{path:'/list/02',value:1},{path:'/list/length',value:1},
 {path:'/list/-',remove:true},{path:'/unknown',remove:true},{path:'',remove:true},
 {path:'/constructor/name',value:'x'},{path:'/__proto__/extra',value:1}]){
 assert.throws(()=>change([edit]))
}
assert.equal(store.put('x',{large:'x'.repeat(500)}),null)
assert.equal(store.read(first).tool,'x')
store.put('x',{})
const last=store.put('x',{})
assert.throws(()=>store.read(first),/expired/)
assert.throws(()=>select(store.read(last)),/No result/)
time=10
assert.throws(()=>store.read(last),/expired/)

// A bad view must never turn a completed operation into a retry.
let runs=0
const image={type:'image',mimeType:'image/png',data:'AA=='}
const mock={name:'once',inputSchema:{type:'object'},run(args){
 runs++
 args.key='changed'
 return [{type:'text',text:'{"saved":true}'},image]
}}
const txt=o=>({type:'text',text:JSON.stringify(o)})
const [,run,get]=aiProfile([mock],txt).published
const result=JSON.parse((await run.run({tool:'once',args:{key:'original'},path:'/missing'}))[0].text)
assert.match(result.viewError,/vision_get/)
assert.deepEqual(JSON.parse(get.run({ref:result.ref,input:true})[0].text).value,{key:'original'})
assert.equal(runs,1)
const [,large]=aiProfile([mock],txt,memory({maxBytes:8})).published
const fallback=await large.run({tool:'once'})
assert.equal(JSON.parse(fallback[0].text).ref,null)
assert.equal(JSON.parse(fallback[1].text).saved,true)
assert.equal(runs,2)
assert.deepEqual(fallback[2],image)
const deferred=await run.run({tool:'once',deferImages:true})
const {ref,images}=JSON.parse(deferred[0].text)
assert.equal(deferred.length,1)
assert.equal(images,1)
assert.deepEqual(get.run({ref,image:0}),[image])
assert.throws(()=>get.run({ref,image:1}),/index/)
assert.deepEqual((await run.run({tool:'once'}))[1],image)

const selected=await run.run({tool:'once',pick:['/saved','/extra']})
assert.deepEqual(JSON.parse(selected[0].text).values,{'/saved':true})
const before=runs
await assert.rejects(run.run({tool:'once',pick:['mistyped']}),/Pointer/)
assert.equal(runs,before)
const copies=memory()
const source=copies.put('shape',{}, {motion:[{value:1}]})
const copied=prepare(copies,{tool:'render-test',edits:[
 {path:'/a',from:source,at:'/motion'},{path:'/a/0/value',value:2},{path:'/b',from:source,at:'/motion'}
]})
assert.equal(copied.a[0].value,2)
assert.equal(copied.b[0].value,1)
assert.equal(copies.read(source).result.motion[0].value,1)

// Several independent structural mistakes should require just one retry.
const item={type:'object',properties:{x:{type:'number'},y:{type:'integer'}},additionalProperties:false}
const schema={type:'object',properties:{points:{type:'array',items:item}},required:['points']}
const points={points:[{x:'a',y:1.5},{'z/x':true}]}
let calls=0
const [,draw]=aiProfile([{name:'example',inputSchema:schema,run(a){calls++;return [txt(a)]}}],txt).published
let base
await assert.rejects(draw.run({tool:'example',args:points}),e=>{
 for(const path of ['/points/0/x','/points/0/y','/points/1/z~1x'])assert.ok(e.message.includes(path))
 base=/base="([^"]+)"/.exec(e.message)?.[1]
 return !!base
})
assert.equal(calls,0)
const accepted=await draw.run({tool:'example',base,edits:[
 {path:'/points/0/x',value:1},{path:'/points/0/y',value:2},{path:'/points/1/z~1x',remove:true}
]})
assert.equal(calls,1)
assert.deepEqual(JSON.parse(accepted[0].text).value,{points:[{x:1,y:2},{}]})
assert.throws(()=>valid(schema,points),{message:'x: expected number, got string'})
console.log('AI in-memory validation, revisions, paging and deferred content OK')
