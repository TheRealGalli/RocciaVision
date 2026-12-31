// Browser contract, room lifetime and compact/full MCP. No capture or rendering.
import assert from 'node:assert/strict'
import {session} from '../bench/bench-ai-client.js'
import {openRealtime,closeRealtime,checkRealtime} from '../../live/realtime-server.js'

const zones=[{id:'pad',shape:'circle',x:.5,y:.5,r:.1}]
const samples=[.2,.8].map((x,i)=>({t:i*.1,points:[{id:'one',x,y:.5}]}))
const probe={do:'simulate',zones,samples}
for(const mode of ['full','ai']){
 await session(mode,async({call,raw,rpc})=>{
  const ai=mode==='ai'
  const tool=ai?'vision_run':'realtime'
  const args=a=>ai?{tool:'realtime',args:a}:a
  const run=async a=>{
   const r=await call(tool,args(a))
   if(ai&&r.page)return (await call('vision_get',{ref:r.ref,full:true})).value
   return ai?r.value:r
  }
  if(!ai)assert.ok((await rpc('tools/list')).tools.some(x=>x.name==='realtime'))
  const check=await run({do:'check'})
  assert.equal(check.active,false)
  assert.equal(typeof check.tracking.face,'boolean')
  assert.equal(typeof check.tracking.hands,'boolean')
  const result=await run(probe)
  assert.equal(result.hits,1)
  assert.equal(result.total,3)
  assert.equal(result.complete,true)
  assert.deepEqual(result.events.map(x=>x.type),['enter','hit','exit'])
  assert.ok(Math.abs(result.events[1].t-.1/3)<1e-8)
  const controls=await run({do:'simulate',bindings:[{name:'gain',point:'one',property:'x',smoothing:0}],samples})
  assert.deepEqual(controls.signals,{gain:.8})
  const long=await run({...probe,samples:Array.from({length:120},(_,i)=>({...samples[i%2],t:i*.1}))})
  assert.equal(long.complete,false)
  assert.equal(long.events.length,256)
  assert.equal(long.total,357)
  assert.equal(long.hits,119)
  for(const a of [{do:'simulate',zones},{...probe,samples:[samples[1],samples[0]]},
   {...probe,mask:{}},{do:'open',mask:{count:0}},{do:'open',mask:{color:'blue'}},
   {do:'open',zones:[...zones,...zones]},{do:'check',zones},{do:'close',samples}]){
   assert.equal((await raw(tool,args(a))).isError,true)
  }
  assert.equal((await run({do:'check'})).active,false)
  const room=await run({do:'open',zones,field:true})
  assert.equal(room.active,true)
  assert.equal((await fetch(room.url)).status,200)
  assert.equal((await run({do:'open'})).url,room.url)
  assert.equal((await run({do:'check'})).url,undefined)
  assert.equal((await run({do:'close'})).active,false)
 })
}

try{
 const config={zones:[{...zones[0],id:'<test> $&'}],mask:{color:'#fed321',count:3100}}
 const [a,b]=await Promise.all([openRealtime(config),openRealtime(config)])
 assert.equal(a.url,b.url)
 await assert.rejects(openRealtime({zones:[]}),/close/)
 const u=new URL(a.url)
 assert.equal(u.hostname,'127.0.0.1')
 assert.ok(u.searchParams.get('k'))
 const response=await fetch(a.url)
 const html=await response.text()
 assert.equal(response.status,200)
 assert.equal(response.headers.get('referrer-policy'),'no-referrer')
 assert.match(response.headers.get('content-security-policy'),/connect-src 'self'/)
 assert.ok(!html.includes('{{CONFIG}}')&&!html.includes('<test>'))
 assert.ok(html.includes('\\u003ctest> $&')&&html.includes('#fed321'))
 const ping=u.origin+'/alive'+u.search
 assert.deepEqual(await (await fetch(ping)).json(),{active:true})
 for(const file of ['/live/room.js','/live/field.js','/engine/realtime/signals.js','/live/inputs.js','/live/sampler.js','/live/mask.js',
  '/engine/core/face-rig.js','/engine/realtime/contacts.js','/engine/realtime/face.js']){
  const r=await fetch(u.origin+file)
  assert.equal(r.status,200,file)
  assert.equal(r.headers.get('content-type'),'text/javascript')
  await r.text()
 }
 assert.equal((await fetch(u.origin+'/')).status,403)
 assert.equal((await fetch(u.origin+'/alive')).status,403)
 assert.equal((await fetch(ping,{method:'POST'})).status,405)
 assert.equal((await fetch(u.origin+'/package.json'+u.search)).status,404)
 assert.equal((await fetch(u.origin+'/tracking/unknown.task'+u.search)).status,404)
 await closeRealtime()
 assert.equal(checkRealtime().active,false)
 await assert.rejects(fetch(ping))
}finally{await closeRealtime()}
console.log('Realtime room OK · MCP profiles, contacts, local resources and shutdown')
