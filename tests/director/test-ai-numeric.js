// Two synthetic snapshots in RAM. No tool execution or project access.
import assert from 'node:assert/strict'
import {memory} from '../../mcp/ai-memory.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {valid} from '../../mcp/stdio.js'

const store=memory()
const txt=v=>({type:'text',text:JSON.stringify(v)})
const {published}=aiProfile([],txt,store)
const get=published.find(t=>t.name==='vision_get')
assert.ok(get.annotations.readOnlyHint)
const add=(value,args={})=>store.put('case',args,value)
const zero={abs:0,rel:0}
const jsonBytes=v=>Buffer.byteLength(JSON.stringify(v)+'\n')
let peak=0
function ask(compare,ref,options={},cost){
 const args={ref,compare,...options}
 valid(get.inputSchema,args)
 const content=get.run(args)
 const n=Buffer.byteLength(content[0].text)
 assert.ok(n<=2048,n+' bytes')
 peak=Math.max(peak,n)
 if(cost){
  const id=++cost.calls
  cost.in+=jsonBytes({jsonrpc:'2.0',id,method:'tools/call',params:{name:'vision_get',arguments:args}})
  cost.out+=jsonBytes({jsonrpc:'2.0',id,result:{content,isError:false}})
 }
 const result=JSON.parse(content[0].text)
 if(result.next!==undefined)assert.ok(result.next>(options.offset??0))
 return result
}
const first=add({parts:[{part:3,center:[0,100,10]}]}, {h:100})
const second=add({parts:[{part:3,center:[.125,101,12]}]}, {h:150})
const exact=ask(first,second)
assert.equal(exact.changes.length,3)
assert.deepEqual(Object.keys(exact),['same','changes'])
const numeric={abs:.125,rel:.01}
const dims=ask(first,second,{numeric})
assert.equal(dims.complete,true)
assert.deepEqual(dims.counts,{number:1,within:2,structure:0,boolean:0,string:0})
assert.deepEqual(dims.max,{path:'/parts/0/center/2',absolute:2,relative:2/12,within:false})
assert.equal(dims.changes[0].delta,2)
assert.equal(dims.changes[0].item.part,3)
assert.equal(ask(second,first,{numeric}).changes[0].delta,-2)
assert.deepEqual(ask(second,first,{numeric}).max,dims.max)
assert.equal(ask(first,second,{input:true,numeric}).max.absolute,50)
assert.equal(ask(first,second,{input:true,numeric}).max.path,'/h')
const close=ask(first,second,{numeric:{abs:2,rel:0}})
assert.equal(close.same,true)
assert.equal(close.max.within,true)
assert.equal(close.counts.within,3)
assert.equal(ask(first,second,{numeric:zero}).counts.number,3)
assert.deepEqual(ask(first,second),exact)

const a=add({events:[{a:'box',b:null,time:.25,hit:true,label:'before',speed:2,optional:null}]})
const b=add({events:[{a:'box',b:null,time:.25001,hit:false,label:'after',speed:'2',added:0}]})
const mixed=ask(a,b,{numeric:{abs:.001,rel:0},path:'/events'})
assert.equal(mixed.same,false)
assert.deepEqual(mixed.counts,{number:0,within:1,structure:3,boolean:1,string:1})
assert.deepEqual(mixed.changes.map(c=>c.kind),['boolean','string','structure','structure','structure'])
assert.equal(mixed.max.path,'/events/0/time')
assert.equal(mixed.max.within,true)
assert.equal(ask(a,b,{numeric,path:'/events/0/optional'}).changes[0].op,'remove')
assert.equal(ask(a,b,{numeric,path:'/events/0/added'}).changes[0].op,'add')
assert.equal(ask(a,a,{numeric}).max,null)
assert.equal(ask(add([1]),add([1,2,3]),{numeric}).counts.structure,1)

const prior=add([0,1,2,3,4,5]),current=add([0,1,2,3,4,9])
const partial=ask(prior,current,{numeric:{...zero,maxNodes:6}})
assert.equal(partial.same,null)
assert.equal(partial.complete,false)
assert.equal(partial.visited,6)
assert.equal(partial.stop,'maxNodes')
const entire=ask(prior,current,{numeric:{...zero,maxNodes:7}})
assert.equal(entire.complete,true)
assert.equal(entire.max.path,'/5')
const incomplete=ask(prior,add([1,2,3,4,5,20]),{numeric:{...zero,maxNodes:3},limit:1})
assert.equal(incomplete.complete,false)
assert.equal(incomplete.same,false)
assert.equal(incomplete.next,1)
assert.equal(incomplete.max.path,'/0')
assert.throws(()=>ask(prior,current,{numeric:{...zero,maxNodes:2},offset:1}),/scanned/)
assert.throws(()=>ask(prior,current,{numeric,offset:2}),/outside/)
for(const option of [null,false,{}, {abs:0},{abs:-1,rel:0},{abs:1,rel:Infinity},
 {...zero,maxNodes:0},{...zero,maxNodes:32769},{...zero,maxNodes:.5},{...zero,unknown:1}]){
 assert.throws(()=>ask(a,b,{numeric:option}))
}
assert.throws(()=>get.run({ref:first,numeric}),/only with compare/)
assert.throws(()=>ask(a,b,{numeric,full:true}),/Use compare/)
assert.throws(()=>ask('missing',a,{numeric}),/expired/)

const extreme=ask(add(Number.MAX_VALUE),add(-Number.MAX_VALUE),{numeric:{abs:0,rel:1.9}})
assert.equal(extreme.same,false)
assert.deepEqual(extreme.max,{absolute:null,relative:2,within:false,overflow:true,path:''})
const near=ask(add([1000,0]),add([1010,2]),{numeric:{abs:0,rel:.01}})
assert.equal(near.max.within,true)
assert.equal(near.same,false)
assert.equal(near.changes[0].path,'/1')

// Unicode and JSON Pointer expansion can exhaust the page before limit.
const key='🎞'.repeat(145)+'/~'
const longA=add(Array.from({length:6},()=>({[key]:0})))
const longB=add(Array.from({length:6},(_,i)=>({[key]:i+1})))
const indices=[]
let offset=0
do{
 const page=ask(longA,longB,{numeric:zero,limit:12,offset})
 assert.equal(page.max.absolute,6)
 assert.equal(page.max.path,'/5/'+'🎞'.repeat(145)+'~1~0')
 indices.push(...page.changes.map(row=>row.delta))
 offset=page.next
}while(offset!==undefined)
assert.deepEqual(indices,[1,2,3,4,5,6])

// Same question in both modes: locate all shifts exceeding 1 ms in a
// contact timeline. One larger shift is deliberately at the last event.
const events=Array.from({length:32},(_,i)=>({a:'block',b:'floor',time:i/8}))
const old=add({events}),next=add({events:events.map(({time,...rest},i)=>({...rest,time:time+(i===31?.025:.00001)}))})
const reference={calls:0,in:0,out:0},filtered={calls:0,in:0,out:0}
const above=[]
offset=0
do{
 const page=ask(old,next,{path:'/events',offset},reference)
 above.push(...page.changes.filter(c=>Math.abs(c.delta)>.001))
 offset=page.next
}while(offset!==undefined)
const result=ask(old,next,{path:'/events',numeric:{abs:.001,rel:0}},filtered)
assert.equal(result.complete,true)
assert.equal(result.counts.within,31)
assert.equal(result.max.path,'/events/31/time')
assert.deepEqual(result.changes.map(({kind,...row})=>row),above)
assert.equal(result.changes.length,1)
assert.ok(filtered.in+filtered.out<reference.in+reference.out)
console.log(JSON.stringify({reference,filtered,visited:result.visited,peak,definitions:Buffer.byteLength(JSON.stringify(published))}))
