import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {capturePages} from '../../engine/game/capture.js'
import {restoreScene} from '../../engine/game/map-check.js'

const copy=value=>JSON.parse(JSON.stringify(value))
const sceneOf=n=>({elements:Array.from({length:n},(_,i)=>({
  id:'element-'+i,center:[i,2,-10],dimensions:[.75,1,1]
}))})
const request=(w,offset=0,expectedVersion=w.map.version)=>
  dispatch(w,{op:'capture',expectedVersion,offset})

function pageAt(w,offset){
  const reply=request(w,offset)
  assert.deepEqual(Object.keys(reply).sort(),['capture','version'])
  assert.equal(reply.version,w.map.version)
  const wire=JSON.stringify({id:123,state:reply})
  assert.ok(Buffer.byteLength(wire)<128*1024)
  const page=JSON.parse(wire).state.capture
  assert.deepEqual(Object.keys(page).sort(),
    ['dimension','elements','format','next','offset','revision','total','turns','version'])
  assert.equal(page.format,1)
  assert.equal(page.version,w.map.version)
  assert.match(page.revision,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i)
  const total=w.map.elements.length
  assert.equal(page.total,total)
  assert.equal(page.offset,offset)
  assert.equal(page.next,offset+64<total?offset+64:null)
  assert.deepEqual(page.elements,copy(w.map.elements.slice(offset,offset+64)))
  assert.equal(page.turns.length,page.elements.length)
  assert.ok(page.turns.every(v=>Number.isInteger(v)&&v>=0&&v<=3))
  return page
}

test('capture round-trips all 1024 authored elements over sixteen bounded JSON pages',()=>{
  const source=sceneOf(1024),w=createWorld(source)
  dispatch(w,{op:'edit',expectedVersion:0,changes:[
    {id:'element-67',remove:true},
    {id:'replacement',add:{center:[1100,2,-10],dimensions:[1,1,1]}}
  ]})
  const map=w.map,prior=dispatch(w,{op:'state'})
  const pages=Array.from({length:16},(_,i)=>pageAt(w,i*64))
  assert.equal(new Set(pages.map(p=>p.revision)).size,1)
  assert.ok(pages.every(p=>p.dimension===3&&p.turns.every(v=>v===0)))
  assert.deepEqual(pageAt(w,0),pages[0])
  const snapshot=copy(pages)
  const restored=restoreScene(source,pages,1)
  assert.equal(restored.version,1)
  assert.deepEqual(copy(restored.scene.elements),copy(map.elements))
  assert.deepEqual(createWorld(copy(restored.scene)).map.elements,map.elements)
  assert.deepEqual(pages,snapshot)
  assert.deepEqual(source,sceneOf(1024))
  assert.equal(w.map,map)
  assert.deepEqual(dispatch(w,{op:'state'}),prior)
})

test('a dense page with long IDs, attachments, decimal parameters and openings stays below the channel limit',()=>{
  const id=i=>'a'.repeat(60)+String(i).padStart(3,'0')
  const elements=Array.from({length:64},(_,i)=>({
    id:id(i),center:[i+Math.PI,1.2345678901234567,-10.345678901234567],
    dimensions:[3.141592653589793,3.718281828459045,1.4142135623730951],
    opening:{width:1.123456789012345,height:2.012345678901234,offset:.123456789012345},
    tint:[.123456789012345,.718281828459045,.414213562373095],
    emission:1.123456789012345,coverage:.123456789012345,size:1.123456789012345,
    ...(i?{attach:{to:id(i-1),anchor:'openingTop'}}:{}),
    ...(i<2?{lamp:{offset:[Math.PI,Math.E,Math.SQRT2]}}:{})
  }))
  const w=createWorld({elements})
  const page=pageAt(w,0)
  assert.equal(page.next,null)
  assert.equal(restoreScene({elements},[page],0).scene.elements.length,64)
})

test('capture restores private source data locally and materializes each rotated recovery offset once',()=>{
  const source={
    models:{pilot:{source:'assets/private-model.rvp',count:1024}},
    music:{file:'private-song.wav',timing:'assets/private-timing.json'},
    elements:[{id:'floor',center:[0,-.1,0],dimensions:[8,.2,6]}],
    player:{position:[2,0,0],recovery:{below:-3,points:[{on:'floor',offset:[1,.5]}]}},
    actors:[{key:'pilot',position:[-2,0,0],fitParts:[{id:7,sphereCount:3}],
      recovery:{below:-3,points:[{on:'floor',offset:[-1,-.5]}]}}]
  }
  const initial=copy(source)
  // Simulate host resolution without opening any model or music files.
  const w=createWorld({elements:source.elements,player:source.player,
    actors:source.actors.map(({fitParts,...actor})=>({...actor,parts:[{id:7,anchor:[0,0,0],radius:10}]}))})
  dispatch(w,{op:'edit',expectedVersion:0,transform:{ids:['floor'],quarterTurns:-1,pivot:[0,0,0]}})
  const page=pageAt(w,0)
  assert.deepEqual(page.turns,[3])
  assert.doesNotMatch(JSON.stringify(page),/private-|fitParts|models|music|actors|player|parts|recovery/)
  const expected=copy(source)
  expected.elements=copy(w.map.elements)
  expected.player.recovery.points[0].offset=[.5,-1]
  expected.actors[0].recovery.points[0].offset=[-.5,1]
  assert.deepEqual(copy(restoreScene(source,[page],1)),{version:1,scene:expected})
  assert.deepEqual(copy(restoreScene(source,[page],1)),{version:1,scene:expected})
  assert.deepEqual(source,initial)
})

test('restore rejects incomplete, duplicated, reordered and mixed pages even from identical scenes',()=>{
  const source=sceneOf(129),w=createWorld(source),other=createWorld(copy(source))
  const a=pageAt(w,0),b=pageAt(w,64),c=pageAt(w,128)
  const foreign=pageAt(other,64)
  assert.notEqual(foreign.revision,b.revision)
  assert.equal(restoreScene(source,[a,b,c],0).version,0)
  for(const pages of [[],[a],[a,b],[b,c],[a,c],[a,b,b,c],[a,a,c],[a,c,b],[b,a,c],
    [a,b,c,c],[a,foreign,c],[a,{...b,version:1},c],[a,{...b,dimension:2},c],
    [a,{...b,total:130},c],[a,{...b,next:null},c],[a,{...b,offset:63},c]]){
    assert.throws(()=>restoreScene(source,pages,0))
  }
  dispatch(w,{op:'edit',expectedVersion:0,changes:[{id:'element-90',set:{size:4}}]})
  const edited=pageAt(w,64)
  assert.notEqual(edited.revision,b.revision)
  assert.throws(()=>restoreScene(source,[a,edited,c],0))
  assert.throws(()=>request(w,128,0))
  assert.throws(()=>restoreScene(source,[a,b,c],1))
  dispatch(w,{op:'undo',expectedVersion:1})
  assert.throws(()=>request(w,0,1))
  assert.notEqual(pageAt(w,0).revision,a.revision)
})

test('malformed capture metadata and untrusted fields cannot override source configuration',()=>{
  const source=sceneOf(2),w=createWorld(source),page=pageAt(w,0)
  const [a,b]=page.elements
  for(const patch of [
    {format:2},{version:'0'},{dimension:2},{revision:'bad'},{total:1},{offset:1},{next:64},
    {elements:[a]},{elements:[a,a]},{elements:[{...a,file:'unapproved.rvp'},b]},
    {elements:[{...a,dimensions:[1,-1,1]},b]},{elements:[{...a,attach:{to:'missing'}},b]},
    {turns:[]},{turns:[0,0,0]},{turns:[-1,0]},{turns:[0,4]},{turns:[.5,0]},{turns:['0',0]},
    {models:{}},{music:{file:'unapproved.wav'}},{actors:[{fitParts:[{id:99}]}]}
  ])assert.throws(()=>restoreScene(source,[{...page,...patch}],0),JSON.stringify(patch))
  for(const offset of [-1,1,1.5,64,1024,'0'])assert.throws(()=>request(w,offset))
  assert.throws(()=>dispatch(w,{op:'capture',offset:0}))
  assert.throws(()=>dispatch(w,{op:'capture',expectedVersion:0,changes:[{id:a.id,remove:true}]}))
  assert.deepEqual(source,sceneOf(2))
  assert.deepEqual(pageAt(w,0),page)
})

test('capture retains the XY dimension and an empty final scene can replace the original scene',()=>{
  const source={dimension:2,elements:[{id:'stage',center:[4,0,0],dimensions:[2,1,1]}]}
  const w=createWorld(source)
  const before=pageAt(w,0)
  assert.equal(before.dimension,2)
  assert.equal(restoreScene(source,[before],0).scene.dimension,2)
  assert.throws(()=>restoreScene({...source,dimension:3},[before],0))
  assert.throws(()=>restoreScene(source,[{...before,turns:[1]}],0))
  dispatch(w,{op:'edit',expectedVersion:0,changes:[{id:'stage',remove:true}]})
  const after=pageAt(w,0)
  assert.equal(after.next,null)
  assert.deepEqual(after.turns,[])
  assert.deepEqual(restoreScene(source,[after],1),{scene:{dimension:2,elements:[]},version:1})
})

test('capture client stops on malformed progress, a stale reply or a reconnect between pages',async()=>{
  const source=sceneOf(65),w=createWorld(source),other=createWorld(source)
  const offsets=[]
  const pages=await capturePages(async request=>{
    offsets.push(request.offset)
    return copy(dispatch(w,request))
  },0)
  assert.deepEqual(offsets,[0,64])
  assert.deepEqual(pages,[pageAt(w,0),pageAt(w,64)])
  await assert.rejects(capturePages(req=>dispatch(req.offset?other:w,req),0))
  await assert.rejects(capturePages(req=>({...dispatch(w,req),version:1}),0))
  let calls=0
  await assert.rejects(capturePages(req=>{
    if(++calls>1)throw Error('repeated malformed offset')
    const reply=dispatch(w,req)
    reply.capture.next=0
    return reply
  },0))
  assert.equal(calls,1)
})

test('restore rechecks local spawns, required routes and recovery supports before returning a scene',()=>{
  const floor={id:'floor',center:[0,-.1,0],dimensions:[12,.2,12]}
  const source={elements:[floor],player:{position:[3,0,0]}}
  const w=createWorld(source)
  dispatch(w,{op:'edit',expectedVersion:0,changes:[
    {id:'barrier',add:{center:[0,1,0],dimensions:[2,2,.2]}}
  ]})
  const pages=[pageAt(w,0)]
  const route={id:'crossing',points:[[0,0,2],[0,0,-2]]}
  assert.throws(()=>restoreScene({...source,player:{position:[0,0,0]}},pages,1),/intersects actor/)
  assert.throws(()=>restoreScene({...source,requiredRoutes:[route]},pages,1),/crossing.*blocked/)
  const recovery={below:-2,points:[{on:'floor',offset:[0,0]}]}
  assert.throws(()=>restoreScene({...source,player:{...source.player,recovery}},pages,1),/recovery/)
  assert.deepEqual(restoreScene(source,pages,1).scene.elements,w.map.elements)
})
