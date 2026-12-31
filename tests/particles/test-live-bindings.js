// Exercise the registered MCP handler directly. No browser, camera or renderer.
import assert from 'node:assert/strict'
import {registerRealtime} from '../../mcp/realtime.js'
import {valid} from '../../mcp/stdio.js'

let schema,execute
registerRealtime((name,title,description,properties,required,run)=>{
 assert.equal(name,'realtime')
 schema={type:'object',properties,required,additionalProperties:false}
 execute=run
},{txt:value=>({type:'text',text:JSON.stringify(value)})})
const call=async args=>{
 valid(schema,args)
 const [reply]=await execute(args)
 return JSON.parse(reply.text)
}

const zones=[{id:'gate',shape:'circle',x:.5,y:.5,r:.1}]
const samples=[.2,.8].map((x,i)=>({t:i*.1,points:[
 {id:'tip',x,y:.5,z:.1},{id:'anchor',x:.2,y:.5,z:.1}
]}))
const base={do:'simulate',samples}
const turn={name:'turn',point:'tip',property:'x',range:[1,0],smoothing:0}
const span={name:'shape',point:'tip',property:'distance',other:'anchor',range:[0,1],smoothing:0}
const bindings=[turn,span]
const old=await call({...base,zones})
assert.equal(old.hits,1)
assert.ok(!('signals' in old))
const result=await call({...base,bindings})
assert.equal(result.total,0)
assert.deepEqual(result.events,[])
assert.deepEqual(Object.keys(result.signals).sort(),['shape','turn'])
assert.ok(Math.abs(result.signals.turn-.2)<1e-6)
assert.ok(Math.abs(result.signals.shape-.6)<1e-6)
const {signals,...contacts}=await call({...base,zones,bindings,field:true})
assert.deepEqual(signals,result.signals)
assert.deepEqual(contacts,old)
const defaults=await call({...base,field:true})
assert.ok(Object.keys(defaults.signals).length)
assert.ok(Object.values(defaults.signals).every(v=>Number.isFinite(v)&&v>=0&&v<=1))

for(const invalid of [{do:'close',field:true},{do:'check',bindings},base,
 {...base,field:false},{...base,field:1},{...base,bindings:[]},
 {...base,bindings:[{...turn,other:'anchor'}]},{...base,bindings:[{...turn,property:'distance'}]},
 {...base,bindings:[{...turn,name:'1bad'}]},{...base,bindings:[{...turn,range:[0]}]},
 {...base,bindings:[{...turn,smoothing:3}]},{...base,bindings:[{...turn,property:'axis'}]}]){
 await assert.rejects(call(invalid))
}
try{
 const {url}=await call({do:'open',field:true,bindings})
 const html=await (await fetch(url)).text()
 const cfg=JSON.parse(html.match(/<script[^>]*id="config"[^>]*>(.*?)<\/script>/s)[1])
 assert.equal(cfg.field,true)
 assert.equal(cfg.bindings[0].name,'turn')
 assert.equal(cfg.bindings[1].other,'anchor')
}finally{await call({do:'close'})}
console.log('Realtime signals OK · default field, inverted axis, distance, contacts and local room')
