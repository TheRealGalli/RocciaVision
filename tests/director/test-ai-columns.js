// No handlers, projects or filesystem. Count both sides of each serialized
// JSON-RPC exchange, including the LF and the extra tool definition once.
import assert from 'node:assert/strict'
import {memory} from '../../mcp/ai-memory.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {valid} from '../../mcp/stdio.js'
import {bytes} from '../../mcp/ai-view.js'

let now=0,peak=0
const store=memory({now:()=>now,ttl:100})
const txt=v=>({type:'text',text:JSON.stringify(v)})
const {published}=aiProfile([],txt,store)
const get=published.find(t=>t.name==='vision_get')
assert.equal(get.annotations.readOnlyHint,true)
for(const t of published)if(t!==get)assert.equal(t.inputSchema.properties.columns,undefined)
const old=JSON.parse(JSON.stringify(published))
delete old.find(t=>t.name===get.name).inputSchema.properties.columns
const extra=bytes(published)-bytes(old)
const empty=()=>({calls:0,in:0,out:0})
function read(args,cost){
 valid(get.inputSchema,args)
 const content=get.run(args)
 const n=Buffer.byteLength(content[0].text)
 assert.ok(n<=2048,n+' bytes')
 peak=Math.max(peak,n)
 if(cost){
  const id=++cost.calls
  cost.in+=bytes({jsonrpc:'2.0',id,method:'tools/call',params:{name:'vision_get',arguments:args}})+1
  cost.out+=bytes({jsonrpc:'2.0',id,result:{content,isError:false}})+1
 }
 return JSON.parse(content[0].text)
}
function pages(args,cost){
 const rows=[]
 let offset
 do{
  const result=read({...args,...(offset===undefined?{}:{offset})},cost)
  if(args.columns){
   assert.deepEqual(result.page.columns,['#',...args.columns])
   assert.equal(result.page.offset,rows.length)
   assert.equal(result.page.path,args.path??'')
   assert.ok(result.page.value.length<=(args.limit??64))
   for(const [j,row] of result.page.value.entries())assert.equal(row[0],rows.length+j)
  }
  assert.equal(result.page?.omitted,undefined)
  rows.push(...(result.page?.value??result.value))
  offset=result.page?.next
  if(offset!==undefined)assert.ok(offset>result.page.offset&&offset<result.page.total)
 }while(offset!==undefined)
 return rows
}
function compare(snapshot,path,columns,expected){
 const ref=store.put('sample',{},snapshot)
 const plain=empty(),pick=empty(),projected=empty()
 const full=pages({ref,path},plain)
 const rows=pages({ref,path,columns},projected)
 assert.deepEqual(rows,expected)
 assert.deepEqual(full.map((item,i)=>[i,...columns.map(p=>item[p.slice(1)])]),expected)
 const pointers=full.flatMap((_,i)=>columns.map(p=>path+'/'+i+p))
 const fields=[]
 for(let i=0;i<pointers.length;i+=8){
  const keys=pointers.slice(i,i+8)
  const result=read({ref,pick:keys},pick)
  assert.equal(result.missing,undefined)
  assert.equal(result.omitted,undefined)
  fields.push(...keys.map(k=>result.values[k]))
 }
 assert.deepEqual(fields,expected.flatMap(r=>r.slice(1)))
 const net=projected.in+projected.out+extra
 if(full.length>1)assert.ok(net<Math.min(plain.in+plain.out,pick.in+pick.out))
 return {plain,pick,projected,net}
}
const events=Array.from({length:32},(_,i)=>({a:'box',b:null,time:i/8,tick:i*15,
 point:[i/4,0,0],normal:[0,1,0],speed:2,impulse:(i+1)/4}))
const timeline=items=>compare({events:items},'/events',['/time','/impulse'],items.map((e,i)=>[i,e.time,e.impulse]))
const contacts=timeline(events),defaultList=timeline(events.slice(0,8)),one=timeline(events.slice(0,1))
const groups=Array.from({length:16},(_,i)=>({id:i+1,size:[i+1,2,3],density:i?1000:null,
 example:{name:'part'+i,part:i},quantity:1,volumeM3:(i+1)/1000,mass:i?i+1:null}))
const bom=compare({bom:{groups}},'/bom/groups',['/id','/mass'],groups.map((g,i)=>[i,g.id,g.mass]))

const input={parts:[{name:'a',at:[3,0,4],mass:null},{name:'b',at:[0],active:false},{'x/y':{'~':''}}]}
const ref=store.put('draft',input)
const request={ref,input:true,path:'/parts',columns:['/name','/mass','/at/0','/active','/x~1y/~0','/constructor','/at']}
const m={missing:true},o={omitted:true}
assert.deepEqual(pages({...request,limit:1}),[
 [0,'a',null,3,m,m,m,o],[1,'b',m,0,false,m,m,o],[2,m,m,m,m,'',m,m]])
assert.throws(()=>read({...request,input:false}),/input:true/)
const top=store.put('sample',{},Array.from({length:65},(_,i)=>[i]))
assert.equal(read({ref:top,columns:['/0']}).page.next,64)
assert.deepEqual(pages({ref:top,columns:['/0']}).at(-1),[64,64])
assert.deepEqual(pages({ref:store.put('sample',{},[]),columns:['/id']}),[])
const long=store.put('sample',{},[{value:'🎬'.repeat(100)}])
assert.deepEqual(pages({ref:long,columns:['/value']}),[[0,o]])
assert.equal(read({ref:long,path:'/0/value'}).value,'🎬'.repeat(100))

// Near both header limits every page must still fit a row and advance.
const key='é'.repeat(319)
const names=Array.from({length:8},(_,i)=>'n'+i+'x'.repeat(56))
const row=Object.fromEntries(names.map(k=>[k,'🎬'.repeat(20)]))
const dense=store.put('sample',{},{[key]:Array(5).fill(row)})
const denseCost=empty()
const denseRows=pages({ref:dense,path:'/'+key,columns:names.map(k=>'/'+k)},denseCost)
assert.ok(denseCost.calls>1)
assert.deepEqual(denseRows,Array.from({length:5},(_,i)=>[i,...Object.values(row)]))
for(const options of [
 {limit:65},{limit:0},{offset:3},{offset:-1},{path:''},{path:'/missing'},{path:'/'+key+'é'},
 {columns:[]},{columns:['/x','/x']},{columns:['x']},{columns:['']},{columns:['/~2']},
 {columns:['/'+'x'.repeat(510)]},{columns:Array.from({length:9},(_,i)=>'/'+i)},
 {keys:true},{full:true},{pick:['/x']},{compare:ref},{image:0},{numeric:{abs:0,rel:0}}
])assert.throws(()=>read({...request,...options}))
now=100
assert.throws(()=>read(request),/expired/)
console.log(JSON.stringify({contacts,defaultList,bom,one,peak,extra,definitions:bytes(published)}))
