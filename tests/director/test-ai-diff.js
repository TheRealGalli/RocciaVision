// CPU only. No project, process, real tool, image or device.
import assert from 'node:assert/strict'
import {memory} from '../../mcp/ai-memory.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {valid} from '../../mcp/stdio.js'

let clock=0,peak=0
const store=memory({now:()=>clock,ttl:10})
const txt=data=>({type:'text',text:JSON.stringify(data)})
const [help,run,get]=aiProfile([{name:'example',run(){assert.fail('Tool invoked')}}],txt,store).published
assert.equal(get.annotations.readOnlyHint,true)
assert.equal(get.annotations.openWorldHint,false)
assert.equal(get.annotations.destructiveHint,false)
assert.equal(run.annotations.readOnlyHint,false)
for(const tool of [help,run])assert.ok(!Object.hasOwn(tool.inputSchema.properties,'compare'))
const add=(value,args={})=>store.put('example',args,value)
function compare(previous,current,options={}){
 const args={ref:current,compare:previous,...options}
 valid(get.inputSchema,args)
 const [{text}]=get.run(args)
 const n=Buffer.byteLength(text)
 assert.ok(n<=2048,n+' bytes')
 peak=Math.max(peak,n)
 const page=JSON.parse(text)
 if(page.next!==undefined)assert.ok(page.next>(options.offset??0))
 return page
}
const original={parts:[{part:5,center:[0,1,2]}],events:[{time:.25,a:'box',b:null}],warnings:[]}
const revised={events:[{time:.375,a:'box',b:null}],parts:[{center:[0,5,2],part:5}],warnings:['one']}
const a=add(original,{force:4}),b=add(revised,{force:6})
assert.deepEqual(compare(a,a),{same:true,changes:[]})
assert.deepEqual(compare(a,add({warnings:[],events:original.events,parts:original.parts})),{same:true,changes:[]})
const expected=[
 {path:'/parts/0/center/1',op:'replace',before:1,after:5,delta:4,item:{part:5}},
 {path:'/events/0/time',op:'replace',before:.25,after:.375,delta:.125,item:{a:'box',b:null}},
 {path:'/warnings/0',op:'add',after:'one'}
]
const result=compare(a,b)
assert.deepEqual(result,{same:false,changes:expected})
assert.deepEqual(compare(a,b,{path:'/events'}).changes,[expected[1]])
assert.equal(compare(b,a,{path:'/events/0/time'}).changes[0].delta,-.125)
assert.deepEqual(compare(b,a,{path:'/warnings/0'}).changes,[{path:'/warnings/0',op:'remove',before:'one'}])
assert.equal(compare(a,b,{input:true}).changes[0].delta,2)
assert.deepEqual(store.read(a).result,original)
assert.deepEqual(store.read(b).result,revised)

const swap=compare(add([{id:1,name:'same'}]),add([{id:2,name:'same'}]))
assert.equal(swap.changes[0].item,undefined)
const failed=add(undefined,{force:1})
assert.throws(()=>compare(failed,b),/compare: no result/)
assert.throws(()=>compare(a,failed),/ref: no result/)
assert.equal(compare(failed,a,{input:true}).changes[0].delta,3)
for(const opt of [{image:0},{full:true},{pick:['/parts']},{keys:true},{path:'invalid'},{offset:4},
 {offset:-1},{limit:13},{limit:0},{path:'/missing'},{path:'/'+ 'x'.repeat(650)}])
 assert.throws(()=>compare(a,b,opt))
const old=add({'part/~':null,empty:true})
const current=add({'part/~':false,new:null})
assert.deepEqual(compare(old,current).changes,[
 {path:'/part~1~0',op:'replace',before:null,after:false},
 {path:'/empty',op:'remove',before:true},{path:'/new',op:'add',after:null}])
const rows=Array.from({length:512},(_,i)=>i)
const base=add(rows)
const tail=compare(base,add([...rows,512,513,514]))
assert.deepEqual(tail.changes,[{path:'',op:'resize',beforeLength:512,afterLength:515,firstExtra:512}])
const sparse=rows.slice()
sparse[511]=513
const delta=compare(base,add(sparse))
assert.equal(delta.changes[0].path,'/511')
assert.equal(delta.changes[0].delta,2)
const shifted=add(rows.map(x=>x+5))
const first=compare(base,shifted)
assert.equal(first.next,5)
assert.equal(first.changes.length,5)
assert.equal(compare(base,shifted,{offset:510}).changes.length,2)
const key='🎞'.repeat(145)
const records=Array.from({length:16},(_,i)=>({[key]:i}))
const left=add(records),right=add(records.map((_,i)=>({[key]:i+1})))
const all=[]
let offset=0
do{
 const page=compare(left,right,{offset,limit:12})
 all.push(...page.changes)
 offset=page.next
}while(offset!==undefined)
assert.deepEqual(all.map(c=>c.path),records.map((_,i)=>'/'+i+'/'+key))
const long='é'.repeat(1400)
const huge=compare(add({}),add({[long]:long,parts:records}))
assert.ok(huge.changes[0].pathOmitted)
assert.equal(huge.changes[0].afterSummary.bytes,2800)
assert.equal(huge.changes[1].afterSummary.total,16)
assert.equal(compare(add(null),add(0)).changes[0].path,'')
clock=10
const fresh=add(original)
assert.throws(()=>compare(a,fresh),/compare: unknown or expired/)
assert.throws(()=>compare(fresh,b),/ref: unknown or expired/)
assert.throws(()=>compare(a,a),/expired/)
const bytes=v=>Buffer.byteLength(JSON.stringify(v))
console.log('Read-only revision comparison, JSON bytes',{peak,pair:bytes(rows)+bytes(sparse),delta:bytes(delta)})
