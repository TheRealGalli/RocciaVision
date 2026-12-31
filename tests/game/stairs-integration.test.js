import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {revise} from '../../engine/game/map-check.js'
import {dispatch} from '../../engine/game/commands.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
const elements=[
  {id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,2],stairs:{count:12}},
  {id:'base',center:[-2,-.1,0],dimensions:[4,.2,2],attach:{to:'flight',anchor:'stairsStart'}},
  {id:'landing',center:[5.84,2.3,0],dimensions:[4,.2,2],attach:{to:'flight',anchor:'stairsEnd'},
    lamp:{offset:[.4,1.4,.1]}},
  {id:'wall',center:[2,3,-10],dimensions:[18,6,.2]}
]
const requiredRoutes=[{id:'climb',stairs:'flight'},{id:'descend',stairs:'flight',reverse:true}]
const recovery={below:-4,points:[{on:'landing',offset:[.25,.25]}]}

test('landings, supports and light follow a resized stair and agree with saved scene and physical trace',()=>{
  let scene={elements,requiredRoutes,player:{position:[16,0,16],recovery}}
  const w=createWorld(scene),wall=w.map.boxes.at(-1)
  const changes=[{id:'flight',set:{center:[2,1.5,0],dimensions:[4,3,2]}}]
  const transform={ids:['flight'],quarterTurns:-1,pivot:[0,0,0],requireClear:true}
  for(const payload of [{changes},{transform},{transform},{transform},{transform}]){
    const saved=revise({scene,...payload})
    const state=dispatch(w,{op:'edit',expectedVersion:w.map.version,...payload})
    if(payload.transform)assert.deepEqual(state.group.ids,['flight','base','landing'])
    scene=JSON.parse(JSON.stringify(saved.scene))
    const copy=createWorld(scene)
    assert.deepEqual(copy.map.boxes,w.map.boxes)
    assert.deepEqual(copy.map.lamps,w.map.lamps)
    assert.deepEqual(copy.checkRoutes(),w.checkRoutes())
    assert.equal(w.map.boxes.at(-1),wall)
    const rays=w.map.instances.slice(0,12).map(({position:[x,,z]})=>({from:[x,5,z],to:[x,-1,z],solidsOnly:true}))
    for(const [i,hit] of w.trace(rays).entries()){
      assert.equal(hit.box,-3073-i)
      close(hit.point[1],(i+1)*.25)
    }
    copy.player.motor.position[1]=-5
    copy.advance(1/120)
    assert.equal(copy.player.motor.groundId,w.map.boxes[13].id)
  }
  for(const [i,value] of w.map.lamps[0].position.entries())close(value,[6.4,4.3,.1][i])
})

test('recovery by ID needs a flat support, while an explicit point may use a sufficiently wide tread',()=>{
  const slab={id:'slab',center:[0,.5,0],dimensions:[4,1,2],stairs:{count:2}}
  function scene(site){
    return {elements:[slab],player:{position:[-6,0,0],recovery:{below:-4,points:[site]}}}
  }
  assert.throws(()=>createWorld(scene({on:'slab',offset:[1,0]})),/no supported point/)
  const w=createWorld(scene([1,1,0]))
  w.player.motor.position[1]=-6
  w.advance(1/120)
  assert.equal(w.player.motor.groundId,-3074)
})

test('smoothed eyes and horizontal hitscan follow the same height on ascent and descent, even on a changed support',()=>{
  for(const dir of [1,-1]){
    const position=dir>0?[-1,0,0]:[5,2.4,0]
    const w=createWorld({elements,comfort:{stepSmooth:.09,intensity:0},player:{position}})
    const dt=1/120
    let shots=0,steps=0
    for(let i=0;i<100;i++){
      const before=w.player.motor.position[1]
      w.advance(dt,()=>({x:dir,fire:true})).frame(1)
      const m=w.player.motor
      if(Math.abs(m.position[1]-before)>.01){
        steps++
        assert.ok((m.position[1]+m.height*.88-w.camera.position[1])*dir>0)
      }
      for(const event of w.events)if(event.type==='block'){
        assert.equal(event.box,w.map.boxes.at(-1).id)
        close(event.point[1],w.camera.position[1])
        close(event.point[0],w.camera.position[0])
        shots++
      }
    }
    assert.equal(steps,12)
    assert.ok(shots>2)
  }
})
