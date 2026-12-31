import test from 'node:test'
import assert from 'node:assert/strict'
import {serveGame} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'

// Use the real loopback transport with an in-memory world in place of a GPU.
async function session(t,config){
  const host=await serveGame('.',config,{live:true})
  const stream=await fetch(host.url+'control'),reader=stream.body.getReader()
  t.after(async()=>{await reader.cancel();await host.close()})
  await reader.read()
  const boot=async()=>await (await fetch(host.url+'config')).json()
  const start=async()=>{
    const c=await boot()
    return createWorld(c,{mapStart:c.liveStart})
  }
  async function answer(world,patch){
    const req=JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6))
    assert.equal(req.op,'capture')
    const reply=dispatch(world,req)
    patch?.(reply)
    const result=await fetch(host.url+'ack',{method:'POST',
      headers:{'content-type':'application/json',origin:new URL(host.url).origin},
      body:JSON.stringify({id:req.id,state:reply})})
    assert.equal(result.status,200)
  }
  const checkpoint=w=>host.command({op:'checkpoint',expectedVersion:w.map.version})
  return {host,boot,start,checkpoint,answer}
}
const floor={id:'floor',center:[0,-.1,0],dimensions:[5,.2,5]}
const source={elements:[floor],player:{recovery:{below:-2,points:[{on:'floor',offset:[1,.25]}]}}}
const turn={ids:['floor'],quarterTurns:1,pivot:[0,0,0]}
const fall=w=>{
  w.player.motor.position[1]=-5
  w.advance(1/120)
  return w.events.find(e=>e.type==='recover').position
}

test('retaining and restarting twice keeps cumulative headings, original spawns and a fresh clock',async t=>{
  const original=structuredClone(source)
  const {start,checkpoint,answer,host}=await session(t,source)
  let w=await start()
  for(const [i,position] of [[1,[-.25,0,1]],[2,[-1,0,-.25]]]){
    w.editElements({transform:turn})
    const write=checkpoint(w)
    await assert.rejects(host.command({op:'state'}),/progress/)
    await answer(w)
    assert.deepEqual(await write,{version:i,count:1,checkpoint:true})
    assert.equal(w.history,'undo')
    assert.deepEqual(fall(w),position)
    w=await start()
    assert.equal(w.history,null)
    assert.equal(w.clock.tick,0)
    assert.equal(w.map.version,i)
    assert.deepEqual(w.player.motor.position,[0,0,0])
    assert.deepEqual(fall(w),position)
    const reading=host.capture(i)
    await answer(w)
    const capture=await reading
    assert.deepEqual(capture[0].turns,[i])
    const offline=revise({scene:source,capture,expectedVersion:i})
    assert.deepEqual(fall(createWorld(offline.scene)),position)
    assert.deepEqual(source,original)
  }
})

test('interrupted or mixed sessions, extra fields and a blocked start cannot replace the last valid boot',async t=>{
  const scene={...source,elements:[floor,...Array.from({length:64},(_,i)=>
    ({id:'b'+i,center:[10+i,1,1],dimensions:[.1,.1,.1]}))]}
  const {start,checkpoint,answer,host,boot}=await session(t,scene)
  const w=await start()
  w.editElements({transform:turn})
  const write=checkpoint(w)
  await answer(w);await answer(w)
  await write
  const valid=await boot(),other=await start()
  assert.equal(valid.liveStart.version,1)
  await assert.rejects(host.command({op:'checkpoint',expectedVersion:1,changes:[]}),/unexpected/)
  const mixed=assert.rejects(checkpoint(w),/mixed/)
  await answer(w);await answer(other)
  await mixed
  const unexpected=assert.rejects(checkpoint(w),/invalid page/)
  await answer(w,r=>{r.capture.player={health:900}})
  await unexpected
  const bad=assert.rejects(checkpoint(w),/unknown field/)
  await answer(w,r=>{r.capture.elements[1]={...r.capture.elements[1],path:'assets/model.rvp'}})
  await answer(w)
  await bad
  w.player.motor.position[0]=1.5
  w.editElements([{id:'block',add:{center:[0,1,0],dimensions:[.5,2,.5]}}])
  const blocked=assert.rejects(checkpoint(w),/intersects actor/)
  await answer(w);await answer(w)
  await blocked
  assert.deepEqual(await boot(),valid)
  assert.deepEqual(fall(await start()),[-.25,0,1])
})

test('host ignores an injected bootstrap and validates a resumed map even at nonzero versions',async t=>{
  const {boot,host}=await session(t,{...source,liveStart:{version:5,turns:[1]}})
  assert.equal((await boot()).liveStart,undefined)
  await assert.rejects(host.command({op:'capture',changes:[],expectedVersion:0}),/unexpected/)
  await assert.rejects(host.capture(-1),/expectedVersion/)
  const mapStart={version:5,turns:[1]}
  const trial=extra=>createWorld({...source,...extra},{mapStart})
  assert.deepEqual(fall(trial()),[-.25,0,1])
  assert.throws(()=>trial({dimension:2}),/heading/)
  assert.throws(()=>trial({requiredRoutes:[{id:'over-edge',points:[[0,0,0],[0,0,8]]}]}),/over-edge/)
  for(const start of [null,{}, {version:0,turns:[]},{version:1,turns:[-1]},
    {version:0,turns:[.5]},{version:-1,turns:[0]}]){
    assert.throws(()=>createWorld(source,{mapStart:start}))
  }
})

test('the offline API restores an originally empty configuration and rejects mixed requests',()=>{
  const w=createWorld()
  w.editElements([{id:'pad',add:{center:[0,-.5,0],dimensions:[2,1,2]}}])
  const capture=[dispatch(w,{op:'capture',expectedVersion:1}).capture]
  const request={scene:{},capture,expectedVersion:1}
  assert.deepEqual(revise(request).scene.elements,w.map.elements)
  for(const extra of [{version:0},{expectedVersion:undefined},{preview:true},{transform:{}},
    {inspect:[]},{routes:[]},{survey:{}},{changes:[]}]){
    assert.throws(()=>revise({...request,...extra}))
  }
})

test('deferred validation rigs reproduce native joint rows, including turned steps and an attached light',()=>{
  const config={elements:[
    {id:'gate',center:[0,1.5,-4],dimensions:[5,3,.2],opening:{width:1,height:2.1}},
    {id:'light',center:[0,2.4,-3.8],dimensions:[1,.1,.1],solid:false,lamp:{},
      attach:{to:'gate',anchor:'openingTop'}},
    {id:'flight',center:[5,.6,-6],dimensions:[3,1.2,2],stairs:{count:6}}
  ]}
  const eager=createWorld(config),lazy=createWorld(config,{deferRigs:true})
  const compare=()=>{
    assert.deepEqual(lazy.boxes,eager.boxes)
    assert.deepEqual(lazy.map.lamps,eager.map.lamps)
    for(const [i,item] of lazy.map.instances.entries()){
      const other=eager.map.instances[i]
      assert.deepEqual(item.position,other.position)
      assert.deepEqual(item.dimensions,other.dimensions)
      assert.equal(item.rig,item.rig)
      assert.deepEqual(item.rig.ranges,other.rig.ranges)
      assert.deepEqual(item.rig.matrices,other.rig.matrices)
    }
  }
  compare()
  for(const w of [lazy,eager]){
    w.editElements({transform:{ids:['flight'],quarterTurns:1,pivot:[5,0,-6]}})
    w.editElements([{id:'gate',set:{opening:{height:2.6,width:1.75}}}])
  }
  compare()
  for(const w of [lazy,eager])w.restoreElements('undo',2)
  compare()
})
