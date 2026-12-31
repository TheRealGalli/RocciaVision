import assert from 'node:assert/strict'
import {pointer,resolve,view,checkView,selection} from '../../mcp/ai-view.js'

const large=process.argv.includes('--large')
let peak=0
const bytes=v=>Buffer.byteLength(JSON.stringify(v))
function page(v,options){
 const result=view(v,options)
 const n=bytes(result)
 peak=Math.max(peak,n)
 assert.ok(n<=2048,n+' bytes')
 if('next' in result)assert.ok(result.next>result.offset&&result.next<result.total)
 if(result.complete)assert.deepEqual(result.value,resolve(v,result.path))
 else assert.ok(result.next||result.offset||result.omitted)
 return result
}
function pages(v,options){
 const all=[]
 let offset=0
 do{
   const p=page(v,{...options,offset})
   all.push(p)
   offset=p.next
 }while(offset!==undefined)
 return all
}

for(const small of [true,false,0,null,'','città 📖',[],{},[3.2,0,false,null],{id:'one',warnings:['test']}])
 assert.ok(page(small).complete)

const obj=JSON.parse('{"": {"a/b": {"~1":[{"name":"a"}]}}, "__proto__":{"sample":3}, "constructor":0}')
assert.deepEqual(pointer(''),[])
assert.deepEqual(pointer('//a~1b/~01/0/name'),['','a/b','~1','0','name'])
assert.equal(page(obj,{path:'//a~1b/~01/0/name'}).value,'a')
assert.equal(page(obj,{path:'/__proto__/sample'}).value,3)
assert.equal(page(obj,{path:'/constructor'}).value,0)
assert.ok(page(obj).complete)
assert.equal(Object.getPrototypeOf(page(obj).value),Object.prototype)
for(const path of ['/toString','/missing','/constructor/name','/__proto__/toString'])
 assert.throws(()=>view(obj,{path}),/not found/)
for(const path of [false,3,null,'field','/~','/a~2'])
 assert.throws(()=>view(obj,{path}),/JSON Pointer/)
for(const path of ['/length','/-','/-1','/01','/0.0','/1','/999999999999999999999'])
 assert.throws(()=>view(['abc'],{path}),/index|not found/)
for(const offset of [1,-1,0.5,null,NaN,'0',Number.MAX_SAFE_INTEGER+1])
 assert.throws(()=>view([0],{offset}),/offset/)
for(const limit of [0,-1,1.5,null,Infinity,'2',Number.MAX_SAFE_INTEGER+1])
 assert.throws(()=>view({}, {limit}),/limit/)

const unicode='è🎥𝌆東京\n\t"\\\u0000\ud800a'.repeat(large?1600:110)
for(const limit of [130,undefined]){
 const chunks=pages(unicode,{limit})
 assert.equal(chunks.map(x=>x.value).join(''),unicode)
 for(const p of chunks){
   assert.equal(p.total,[...unicode].length)
   assert.equal([...p.value].length,(p.next??p.total)-p.offset)
 }
}
assert.equal(page('é🎥⏱',{offset:1,limit:1}).value,'🎥')
const long='é'.repeat(large?2**21:2800)
assert.equal(page(long,{offset:long.length-2}).value,'éé')

const data=Array.from({length:large?1400:90},(_,i)=>({at:i/30,position:[i,0,-i]}))
const timeline=Array.from({length:large?20:4},(_,i)=>({id:i,name:'shot'+i,data}))
const report={timeline,saved:'demo',fps:30,frames:5000,warnings:['Silent video.'],['a/b~c']:long}
const summary=page(report)
assert.deepEqual(summary.value,{warnings:report.warnings,saved:'demo',fps:30,frames:5000})
assert.deepEqual(summary.omitted.map(x=>x.path),['/timeline','/a~1b~0c'])
assert.equal(page(report,{path:summary.omitted[1].path,limit:2}).value,'éé')
const shots=page(report,{path:'/timeline',limit:3})
assert.equal(shots.next,3)
assert.equal(shots.omitted[2].id,2)
assert.equal(shots.omitted[2].path,'/timeline/2')
const quality={warnings:['cut','hidden'],errors:[],issues:['partial'],data}
assert.deepEqual(page({quality}).omitted,[{path:'/quality',type:'object',warnings:2,issues:1}])
assert.deepEqual(pages(report,{path:'/timeline/2/data'}).flatMap(p=>p.value),data)
const mixed=pages([0,null,long,long,2])
assert.deepEqual(mixed.flatMap(p=>p.value),[0,null,2])
assert.deepEqual(mixed.flatMap(p=>p.omitted??[]).map(x=>x.path),['/2','/3'])

const many=Object.fromEntries(Array.from({length:large?500:80},(_,i)=>['part'+i,'🎬'.repeat(8)]))
many.errors=['missing camera']
const fields=pages(many,{limit:30})
assert.deepEqual(fields[0].value.errors,many.errors)
assert.deepEqual(Object.assign({},...fields.map(x=>x.value)),many)
assert.equal(Object.keys(many).at(-1),'errors')
const hugeKey='🎥'.repeat(large?10000:1000)
assert.match(page({[hugeKey]:long}).omitted[0].error,/full result/)
assert.throws(()=>view({[hugeKey]:long},{path:'/'+hugeKey}),/640/)
assert.equal(resolve({[hugeKey]:long},'/'+hugeKey),long)
let deep=0
for(let i=0;i<(large?10000:120);i++)deep=[deep]
assert.equal(page(deep).omitted[0].path,'/0')
console.log('AI view UTF-8 bytes',{report:bytes(report),summary:bytes(summary),peak})

const smallReport={warnings:['one'],timeline:[{fps:30},{fps:24}],source:'x'.repeat(2400)}
const pick=['/timeline/1/fps','/source','/timeline/2']
checkView({pick})
assert.deepEqual(selection(smallReport,{pick}),{
 values:{'/timeline/1/fps':24},missing:['/timeline/2'],omitted:['/source']})
assert.deepEqual(selection(smallReport,{keys:true}).value,['warnings','timeline','source'])
assert.equal(selection(smallReport,{keys:true,limit:2}).page.next,2)
assert.deepEqual(selection(smallReport,{path:'/timeline/0',keys:true}).value,['fps'])
assert.throws(()=>selection(smallReport,{keys:true,path:'/timeline'}),/object/)
assert.deepEqual(selection(smallReport,{path:'/source',full:true}).value,smallReport.source)
for(const options of [{pick:[]},{pick:['/x','/x']},{pick:['/x'],path:''},{pick:['/x'],offset:1},
 {pick:['bad']},{pick:['/'+long.slice(0,300)]},{keys:true,full:true},{path:'bad'}]){
 assert.throws(()=>checkView(options))
}
