import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {restoreScene} from '../../engine/game/map-check.js'

const json=value=>JSON.parse(JSON.stringify(value))
const act=(w,op,args={})=>dispatch(w,{op,expectedVersion:w.map.version,...args})
const recovery=(...points)=>({below:-2,points})
const dt=1/120

function capture(w){
  const pages=[]
  for(let offset=0;offset!==null;){
    const page=json(act(w,'capture',{offset}).capture)
    pages.push(page)
    if(page.next!==null)assert.equal(page.next,offset+64)
    offset=page.next
  }
  return pages
}
function restart(w,original){
  const pages=capture(w),input=json(original),saved=json(pages)
  const {scene,version}=json(restoreScene(original,pages,w.map.version))
  assert.equal(version,w.map.version)
  assert.deepEqual(original,input)
  assert.deepEqual(pages,saved)
  const fresh=createWorld(scene)
  assert.equal(fresh.history,null)
  assert.deepEqual(fresh.actors.map(a=>a.motor.position),
    [original.player,...original.actors].map(a=>a.position))
  return {scene,fresh}
}
function recover(w,expected){
  for(const a of w.actors)a.motor.position[1]=-5
  w.advance(dt)
  for(const [i,a] of w.actors.entries()){
    const event=w.events.find(e=>e.type==='recover'&&e.actor===a.id)
    assert.equal(event?.point,0)
    assert.deepEqual(event.position,expected[i])
    assert.deepEqual(a.motor.position,expected[i])
    assert.ok(a.motor.grounded)
  }
}

test('capture across pages preserves attached offsets through undo, redo and a second turn after restart',()=>{
  // The square root has no visible orientation. The deck is on the next page.
  const config={
    boxes:[{min:[-14,-1,-2],max:[-7,0,2]}],
    elements:[
      {id:'root',center:[0,-.125,0],dimensions:[4,.25,4]},
      ...Array.from({length:63},(_,i)=>({id:'f'+i,center:[i,10,0],dimensions:[1,1,1],solid:false})),
      {id:'deck',center:[6,-.125,0],dimensions:[4,.25,2],attach:{to:'root'}}
    ],
    player:{position:[-12,0,0],recovery:recovery({on:'deck',offset:[1,.25]},[-12,0,0])},
    actors:[
      {position:[-10,0,0],recovery:recovery({on:'root',offset:[-1,-.5]},{on:'deck'})},
      {position:[-8,0,0],recovery:recovery([-9,0,0])}
    ]
  }
  const original=json(config),w=createWorld(config)
  const prior=[[7,0,.25],[-1,0,-.5],[-9,0,0]]
  const once=[[1.75,1,4],[2.5,1,-4],[-9,0,0]]
  const twice=[[-5,1,-3.25],[3,1,-2.5],[-9,0,0]]
  act(w,'edit',{transform:{ids:['root'],quarterTurns:1,pivot:[0,0,0],translate:[2,1,-3]}})
  recover(w,once)
  assert.equal(capture(w).length,2)
  recover(restart(w,config).fresh,once)
  act(w,'undo')
  const undo=restart(w,config)
  assert.deepEqual(undo.scene.player,original.player)
  assert.deepEqual(undo.scene.actors,original.actors)
  recover(undo.fresh,prior)
  act(w,'redo')
  const {scene,fresh}=restart(w,config)
  assert.deepEqual(scene.player.recovery,recovery({on:'deck',offset:[-.25,1]},[-12,0,0]))
  assert.deepEqual(scene.actors[0].recovery,recovery({on:'root',offset:[.5,-1]},{on:'deck'}))
  assert.deepEqual(scene.actors[1],original.actors[1])
  recover(fresh,once)
  act(fresh,'edit',{transform:{ids:['root'],quarterTurns:1,pivot:[2,0,-3]}})
  recover(fresh,twice)
  recover(restart(fresh,scene).fresh,twice)
  assert.deepEqual(config,original)
})

test('XY capture keeps the actor plane, authored spawns and absolute sites while a linked floor moves',()=>{
  const config={dimension:2,
    boxes:[{min:[-12,-1,3],max:[-4,0,5]}],
    elements:[
      {id:'root',center:[0,-.125,4],dimensions:[2,.25,1]},
      {id:'deck',center:[5,-.125,4],dimensions:[4,.25,1],attach:{to:'root'}}
    ],
    player:{position:[-9,0,4],recovery:recovery({on:'deck',offset:[1,0]})},
    actors:[{position:[-7,0,4],recovery:recovery([-6,0,4])}]
  }
  const w=createWorld(config)
  act(w,'edit',{transform:{ids:['root'],translate:[2,1,0]}})
  recover(w,[[8,1,4],[-6,0,4]])
  const {scene,fresh}=restart(w,config)
  assert.deepEqual(scene.player,config.player)
  assert.deepEqual(scene.actors,config.actors)
  recover(fresh,[[8,1,4],[-6,0,4]])
  act(fresh,'edit',{transform:{ids:['root'],translate:[-1,0,0]}})
  recover(fresh,[[7,1,4],[-6,0,4]])
})

test('restoring a wall over a vacated player or actor spawn fails without altering the source or live world',()=>{
  for(const i of [0,1]){
    const config={
      boxes:[{min:[-12,-1,-3],max:[12,0,3]}],
      elements:[{id:'wall',center:[7,1,0],dimensions:[1,2,2]}],
      player:{position:[0,0,0],recovery:recovery([-7,0,0])},
      actors:[{position:[3,0,0],recovery:recovery([8,0,0])}]
    }
    const original=json(config),w=createWorld(config)
    const a=w.actors[i],x=a.motor.position[0]
    a.motor.position[0]-=2
    w.advance(dt)
    act(w,'edit',{changes:[{id:'wall',set:{center:[x,1,0]}}]})
    const pages=capture(w),saved=json(pages),map=w.map,tick=w.clock.tick
    assert.throws(()=>restoreScene(config,pages,map.version),/intersects actor|spawn/i)
    assert.deepEqual(config,original)
    assert.deepEqual(pages,saved)
    assert.deepEqual(capture(w),saved)
    assert.equal(w.map,map)
    assert.equal(w.clock.tick,tick)
    assert.deepEqual(a.motor.position,[x-2,0,0])
    act(w,'undo')
    recover(restart(w,config).fresh,[[-7,0,0],[8,0,0]])
  }
})
