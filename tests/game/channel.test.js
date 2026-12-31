import assert from 'node:assert/strict'
import test from 'node:test'
import {serveGame} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {stdinCommands} from '../../engine/game/channel.js'
import {Readable} from 'node:stream'

const elements=[{id:'gate',center:[0,1.5,-4],dimensions:[5,3,.2],opening:{width:1,height:2}}]
const update=(width,expectedVersion=0)=>({op:'edit',expectedVersion,changes:[{id:'gate',set:{opening:{width}}}]})
test('browser applies edits exactly once between ticks',()=>{
  const w=createWorld({elements})
  assert.equal(dispatch(w,{op:'state'}).version,0)
  assert.equal(dispatch(w,update(.52)).changed[0].opening.width,.52)
  assert.throws(()=>dispatch(w,update(.7)),/stale/)
  assert.throws(()=>dispatch(w,update(6,1)),/opening/)
  assert.throws(()=>dispatch(w,{op:'edit',changes:[]}))
  assert.throws(()=>dispatch(w,{op:'unknown'}))
  const snapshot=dispatch(w,{op:'state',ids:['absent','gate']})
  assert.equal(snapshot.elements[0],null)
  assert.equal(snapshot.elements[1].opening.width,.52)
  assert.throws(()=>dispatch(w,{op:'state',ids:Array(65).fill('gate')}),/64/)
  assert.equal(w.map.version,1)
  assert.equal(w.clock.tick,0)
})
test('only the local process issues edits, one page one request, ack and disconnect',async t=>{
  const host=await serveGame('.',{elements},{live:true})
  t.after(host.close)
  await assert.rejects(host.command(update(1)),/no active/)
  const stream=await fetch(host.url+'control')
  const reader=stream.body.getReader()
  const next=async()=>new TextDecoder().decode((await reader.read()).value)
  assert.match(await next(),/connected/)
  assert.equal((await fetch(host.url+'control')).status,409)
  const result=host.command(update(1.2))
  await assert.rejects(host.command(update(.5)),/progress/)
  const request=JSON.parse((await next()).slice(6))
  const state=dispatch(createWorld({elements}),request)
  const headers={'content-type':'application/json',origin:new URL(host.url).origin}
  const ack=(id,h=headers)=>fetch(host.url+'ack',{method:'POST',headers:h,body:JSON.stringify({id,state})})
  assert.equal((await ack(request.id,{})).status,403)
  assert.equal((await ack('wrong')).status,409)
  assert.equal((await ack(request.id)).status,200)
  assert.deepEqual(await result,state)
  assert.equal((await ack(request.id)).status,409)
  const failed=assert.rejects(host.command({op:'state',stride:true,navigation:true}),/disconnected|closed/)
  const query=JSON.parse((await next()).slice(6))
  assert.equal(query.stride,true)
  assert.equal(query.navigation,true)
  await reader.cancel()
  await host.close()
  await failed
})
test('bad stdin command does not kill the session, no file output',async()=>{
  let log=''
  const w=createWorld({elements})
  await stdinCommands({command:data=>dispatch(w,data)},Readable.from(['{bad\n'+JSON.stringify(update(.75))+'\n'+JSON.stringify(update(.85))+'\n']),{write:s=>log+=s})
  const results=log.trim().split('\n').map(s=>JSON.parse(s))
  assert.deepEqual(results.map(x=>x.ok),[false,true,false])
  assert.equal(w.map.version,1)
})
test('disabled by default, invalid lighting and element budgets rejected before opening',async t=>{
  const host=await serveGame('.',{liveControl:true})
  t.after(host.close)
  assert.equal(host.command,undefined)
  assert.equal((await fetch(host.url+'control')).status,404)
  assert.equal((await (await fetch(host.url+'config')).json()).liveControl,undefined)
  await assert.rejects(serveGame('.',{lighting:{points:[{position:[1,2,3],radius:0}]}}))
  await assert.rejects(serveGame('.',{elementPoints:23}))
})
