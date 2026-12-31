import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap,METRIC_KEY} from '../../engine/game/map.js'
import {createPickFrames,pickMetric,validatePick} from '../../engine/game/pick.js'
import {createDrawPlan} from '../../engine/game/draw.js'
import {serveGame} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'

const assets=new Map([[METRIC_KEY,{id:1,count:384,radius:780,pairs:true}]])
const scene=[
  {id:'front',center:[0,0,-2],dimensions:[.5,2,.25],solid:false},
  {id:'back',center:[0,0,-4],dimensions:[.5,2,.25]},
  {id:'right',center:[1,0,-2],dimensions:[.5,2,.25]}
]
const request={op:'pick',points:[[.5,.5]],expectedVersion:0,layers:8}
const ids=r=>r.picks[0].hits.map(h=>h.elementId)
function setup(elements=scene){
  const map=createMap(elements,{historyDepth:4})
  const plan=createDrawPlan(),views=createPickFrames()
  const read=(fields={})=>views.read(map.current,{...request,expectedVersion:map.current.version,...fields})
  function begin(x=0,budget=10000,tick=1,width=800){
    const s=map.current,view=views.begin(s,tick,.25,width,450)
    const {frame,items}=plan(assets,width,450,{position:[x,0,0]},s.instances,{pointBudget:budget})
    view.capture(frame,items)
    return view
  }
  return {map,views,read,begin,complete:views.complete}
}

test('two pending submissions do not overwrite the last completed lens or visible list',()=>{
  const {read,begin,complete}=setup()
  assert.throws(()=>read(),/completed frame/)
  const a=begin(0,10000,1)
  assert.throws(()=>read(),/completed frame/)
  complete(a)
  const b=begin(1,10000,2),c=begin(0,1,3,640)
  assert.throws(()=>begin(),/pending/)
  const original=read({expectedFrame:1})
  assert.deepEqual(ids(original),['front','back'])
  assert.deepEqual(original.view.position,[0,0,0])
  assert.equal(original.view.alpha,.25)
  assert.equal(original.view.tick,1)
  complete(b)
  assert.deepEqual(ids(read()),['right'])
  assert.equal(read().view.tick,2)
  assert.throws(()=>read({expectedFrame:1}),/stale frame/)
  complete(c)
  assert.equal(read().view.width,640)
  assert.equal(read().view.tick,3)
  assert.deepEqual(ids(read()),['front'])
  assert.equal(read().view.components,1)
  // The missing wall is solid but was not submitted with a one-point budget.
  assert.deepEqual(ids(read({solidsOnly:true})),[])
  assert.deepEqual(ids(original),['front','back'])
})

test('camera capture ignores copied instances and cannot publish an earlier asynchronous result over a later one',()=>{
  const {map,views,read,begin,complete}=setup()
  const a=begin(),b=begin(1)
  complete(b)
  complete(a)
  assert.equal(read().view.frame,2)
  assert.deepEqual(ids(read()),['right'])
  const c=views.begin(map.current,10,0,800,450)
  assert.throws(()=>complete(c),/missing/)
  const {frame}=createDrawPlan()(assets,800,450,{},[])
  c.capture(frame,[{instance:{...map.current.instances[0]}},{instance:map.current.instances[1]}])
  complete(c)
  assert.deepEqual(ids(read()),['back'])
})

test('revisions must match by identity, including after reload and while edits or undo are pending',()=>{
  const {map,views,begin,complete,read}=setup()
  complete(begin())
  const r=read()
  assert.throws(()=>views.read(createMap(scene).current,request),/completed/)
  const shift=[{id:'front',set:{center:[3,0,-2]}}]
  map.preview(shift)
  assert.deepEqual(read(),r)
  map.edit(shift)
  assert.throws(()=>read({expectedVersion:0}),/stale revision/)
  assert.throws(()=>read(),/completed/)
  const inFlight=begin()
  map.restore('undo',1)
  complete(inFlight)
  assert.throws(()=>read(),/completed/)
  complete(begin())
  assert.deepEqual(read().picks,r.picks)
  assert.equal(read().version,2)
  map.restore('redo',2)
  assert.throws(()=>read(),/completed/)
  complete(begin())
  assert.deepEqual(ids(read()),['back'])
})

test('query results are detached and neither run the clock nor change the map',()=>{
  const w=createWorld({elements:scene})
  const original=w.map,frames=createPickFrames(),view=frames.begin(w.map,0,0,600,400)
  const {frame,items}=createDrawPlan()(assets,600,400,{},w.map.instances)
  view.capture(frame,items)
  frames.complete(view)
  const args=structuredClone(request),res=frames.read(w.map,args)
  const expected=structuredClone(res)
  res.view.position.fill(3);res.picks[0].uv.fill(0)
  res.picks[0].hits[0].normal.fill(-2);res.picks[0].hits[1].point.fill(9)
  frame.fill(7)
  assert.deepEqual(frames.read(w.map,args),expected)
  assert.deepEqual(args,request)
  assert.equal(w.map,original)
  assert.equal(w.clock.tick,0)
  assert.deepEqual(w.historyCounts,{undo:0,redo:0})
  assert.deepEqual(w.events,[])
})

test('rejects malformed or mixed reads, missing or degenerate lenses and oversized lists',()=>{
  for(const extra of [
    {points:[]},{points:[null]},{points:[[-.1,1]]},{points:[[.5,1.1]]},{points:[[0,.1,1]]},
    {points:[[,1]]},{points:[[0,NaN]]},{points:Array(17).fill([.5,.5])},{points:[[Infinity,.3]]},
    {changes:[]},{op:'undo'},{transform:{}},{solidsOnly:1},{expectedFrame:-1},{expectedFrame:1.75},
    {expectedVersion:null},{expectedVersion:undefined},{expectedVersion:-1},{layers:null},{layers:9},{layers:0}
  ])assert.throws(()=>validatePick({...request,...extra}),/pick/)
  const m=createMap(scene).current
  for(const f of [null,[],new Float32Array(17),new Float32Array(20).fill(1)])
    assert.throws(()=>pickMetric(m,f,request.points),/pick/)
})

test('the largest layered response fits the channel and preserves frame and normalized points',async t=>{
  const elements=Array.from({length:8},(_,i)=>({id:'s'.repeat(62)+i,center:[0,0,-4-i],
    dimensions:[64,64,.1],attach:i?{to:'s'.repeat(62)+(i-1)}:undefined}))
  const host=await serveGame('.',{elements},{live:true})
  t.after(host.close)
  const reader=(await fetch(host.url+'control')).body.getReader()
  const next=async()=>new TextDecoder().decode((await reader.read()).value)
  assert.match(await next(),/connected/)
  await assert.rejects(host.command({...request,changes:[]}),/unexpected/)
  await assert.rejects(host.command({...request,points:[]}),/points/)
  const {read,begin,complete}=setup(elements)
  complete(begin())
  const data={...request,points:Array.from({length:16},(_,i)=>[i/15,1-i/15]),solidsOnly:true,expectedFrame:1}
  const pending=host.command(data)
  const {id,...received}=JSON.parse((await next()).slice(6))
  assert.deepEqual(received,data)
  const state=read(received)
  assert.equal(state.picks.flatMap(p=>p.hits).length,128)
  const body=JSON.stringify({id,state})
  assert.ok(Buffer.byteLength(body)<128*1024)
  const ack=await fetch(host.url+'ack',{method:'POST',headers:{'content-type':'application/json',
    origin:new URL(host.url).origin},body})
  assert.equal(ack.status,200)
  assert.deepEqual(await pending,JSON.parse(JSON.stringify(state)))
  await reader.cancel()
})

test('locate distinguishes a projected component omitted by point budget from an occluded one',()=>{
  const {begin,complete,views,map}=setup()
  const targets=[{id:'back',face:'maxZ'},{id:'front',face:'maxZ'},{id:'right'}]
  const read=()=>views.read(map.current,{op:'locate',expectedVersion:0,targets})
  complete(begin())
  const unlimited=read()
  assert.deepEqual(unlimited.locations.map(x=>x.status),['covered','clear','clear'])
  complete(begin(0,1))
  const limited=read()
  assert.deepEqual(limited.locations.map(x=>x.status),['notSubmitted','clear','notSubmitted'])
  assert.deepEqual(limited.locations[0].uv,unlimited.locations[0].uv)
  assert.equal(limited.locations[0].front.elementId,'front')
  assert.equal(limited.locations[2].front,null)
  assert.equal(limited.view.components,1)
  assert.throws(()=>views.read(map.current,{op:'locate',expectedVersion:0,expectedFrame:1,targets}),/stale frame/)
})

test('malformed targets or selectors are rejected before looking up an element',()=>{
  const locate={op:'locate',expectedVersion:0,targets:[{id:'front'}]}
  for(const extra of [{targets:[]},{targets:Array(17).fill({id:'s'})},{targets:[null]},
    {targets:[{id:'a',component:64}]},{targets:[{id:'a',component:1.5}]},{targets:[{id:'a',component:null}]},
    {targets:[{id:'a',face:'front'}]},{targets:[{id:'a',world:[0,0,0]}]},{targets:[{id:'bad id'}]},
    {expectedFrame:0},{points:[[.5,.5]]},{layers:1},{expectedVersion:undefined},{changes:[]}]){
    assert.throws(()=>validatePick({...locate,...extra}),/pick/)
  }
})

// Compare screen-space picking against the physical traversal, including
// the indexed path above 32 solids. The extra decorative screen intentionally
// has no collider. It must not be used by a solids-only read.
test('4096 perspective and parallel samples agree with physical traces through edits and restores',()=>{
  const elements=[
    {id:'veil',center:[0,0,-1],dimensions:[20,20,.02],solid:false},
    {id:'gate',center:[0,0,-4],dimensions:[9,7,.35],opening:{width:2.5,height:4.5}},
    {id:'flight',center:[0,-.8,-7],dimensions:[3.5,2.4,4],stairs:{axis:'z',count:12,reverse:true}},
    ...Array.from({length:64},(_,i)=>({id:'s'+i,center:[i%8-3.5,(i>>3)-3.5,-11-(i%3)],dimensions:[.75,.8,.5]}))
  ]
  const w=createWorld({elements,historyDepth:4},{deferRigs:true})
  const plan=createDrawPlan()
  let seed=9,contacts=0,clear=0
  const uniform=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296
  for(let n=0;n<8;n++){
    if(n===4)w.restoreElements('undo',w.map.version,undefined,3)
    else if(n===5)w.restoreElements('redo',w.map.version,undefined,2)
    else w.editElements([{id:'gate',set:{opening:{offset:(n-3)*.33,width:1+n*.5}}}])
    for(const ortho of [false,true]){
      const camera={near:.125,far:64,fov:Math.PI/2,...(ortho?{orthoHeight:12}:{})}
      const {frame}=plan(assets,640,640,camera,w.map.instances)
      for(let j=0;j<16;j++){
        const uv=Array.from({length:16},()=>[uniform(),uniform()])
        const actual=pickMetric(w.map,frame,uv,{solidsOnly:true})
        const rays=uv.map(([u,v])=>{
          const x=(u*2-1)/frame[12],y=(1-v*2)/frame[13]
          return {from:ortho?[x,y,0]:[0,0,0],to:ortho?[x,y,-64]:[64*x,64*y,-64],solidsOnly:true}
        })
        for(const [k,ref] of w.trace(rays).entries()){
          const hit=actual[k].hits[0]
          assert.equal(hit?.elementId,ref.elementId)
          if(!hit){clear++;continue}
          contacts++
          assert.deepEqual(hit.normal,ref.normal)
          assert.ok(hit.point.every((p,i)=>Math.abs(p-ref.point[i])<1e-8))
        }
      }
    }
  }
  assert.equal(contacts+clear,4096)
  assert.ok(contacts>1000&&clear>1000)
  assert.equal(w.clock.tick,0)
})
