import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const floor={id:'platform',center:[0,-.1,0],dimensions:[3,.2,3]}
const second={id:'second',center:[6,-.1,0],dimensions:[3,.2,3]}
const recovery={below:-2,points:[{on:'platform'},[6,0,0]]}
const dt=1/120
test('walking off in XY and XYZ returns to a safe surface, preserving ammo, time and vectors',()=>{
  for(const dimension of [2,3]){
    const results=[30,60,144].map(rate=>{
      const w=createWorld({dimension,player:{weapon:{magazine:8},recovery,position:[0,0,0]},
        elements:[floor,second]})
      const {player:a}=w,v=a.velocity,p=a.motor.position
      const events=[]
      for(let i=0;i<rate*2;i++){
        w.advance(1/rate,(_,tick)=>({fire:tick===1,x:tick<55?1:0,crouch:tick===52}))
        events.push(...w.events.filter(e=>e.type==='recover'))
      }
      assert.equal(events.length,1)
      assert.equal(events[0].point,0)
      assert.equal(a.velocity,v)
      assert.equal(a.motor.position,p)
      assert.deepEqual(p,[0,0,0])
      assert.equal(a.weapon.ammo,7)
      assert.equal(w.clock.tick,240)
      assert.equal(w.map.version,0)
      assert.equal(dispatch(w,{op:'state'}).recoveries,1)
      return events
    })
    assert.deepEqual(results[0],results[1]);assert.deepEqual(results[0],results[2])
  }
})
test('point validation is atomic across actors and map changes, anchored respawn tracks floor',()=>{
  const w=createWorld({elements:[floor,second],player:{position:[-6,0,0],recovery},
    actors:[{position:[8,2,0],recovery:{below:-2,points:[[6,0,0]]}}]})
  const original=w.map
  assert.throws(()=>w.editElements([{id:'platform',set:{center:[3,-.1,0]}},
    {id:'second',set:{solid:false}}]),/supported point/)
  assert.equal(w.map,original)
  const a=w.player
  a.motor.position[1]=-3
  w.advance(dt)
  assert.deepEqual(a.motor.position,[0,0,0])
  w.editElements([{id:'platform',set:{center:[3,1.9,0]}}])
  a.motor.position[1]=-3
  w.advance(dt)
  assert.deepEqual(a.motor.position,[3,2,0])
  assert.equal(a.motor.groundId,w.boxes[0].id)
  assert.equal(w.actors[1].recoveries,0)
  assert.equal(a.recoveries,2)
})
test('a low ceiling or another actor selects a fallback, even if falling crouched',()=>{
  for(const occupied of [true,false]){
    const ceiling={id:'cap',center:[0,1.4,0],dimensions:[2,.2,2]}
    const w=createWorld({elements:occupied?[floor,second]:[floor,second,ceiling],
      actors:occupied?[{position:[0,0,0]}]:[],player:{position:[-3,-3,0],recovery}})
    w.advance(dt,()=>({crouch:true,dash:true,jump:true,fire:true})).frame(.35)
    assert.equal(w.events.length,1)
    assert.equal(w.events[0].point,1)
    assert.deepEqual(w.player.motor.position,[6,0,0])
    assert.deepEqual(w.player.velocity,[0,0,0])
    assert.deepEqual(w.player.previousCenter,w.player.center)
    assert.equal(w.player.motor.height,1.8)
    assert.equal(w.player.motor.dashCooldown,0)
    assert.equal(w.camera.position[0],6)
    assert.equal(w.camera.position[1],1.584)
  }
})
test('teleport never sweeps a phantom damage sphere along its path',()=>{
  const w=createWorld({elements:[floor,second],actors:[{position:[-6,-3,0],key:'target',
    health:20,recovery,parts:[{id:1,anchor:[0,0,0],radius:200}]}]})
  w.combat.fire({owner:0,origin:[0,-.6,3],direction:[0,0,-1],speed:720,damage:5})
  w.advance(dt).frame(0)
  const a=w.actors[1]
  assert.equal(a.health,20)
  assert.equal(a.recoveries,1)
  assert.deepEqual(a.center,[6,.9,0])
  assert.deepEqual(a.visual.position,a.center)
  assert.deepEqual(a.parts[0].previousCenter,a.parts[0].center)
})
test('invalid configurations fail, legacy XY plane and disabled behaviour stay intact',()=>{
  for(const r of [{below:0},{below:-2,points:[]},{below:-2,points:[[0,0,1]]},{below:-2,points:[{on:'none'}]},
    {below:-2,points:[[1.4,0,0]]},{below:-2,points:[null]},{below:-2,points:[{on:'platform',offset:[0]}]}]){
    assert.throws(()=>createWorld({dimension:2,elements:[floor],player:{recovery:r}}),/recovery/)
  }
  const w=createWorld({dimension:2,boxes:[{min:[-2,-1,2],max:[2,0,4]}],
    player:{position:[4,-4,3],recovery:{below:-2,points:[[0,0,3]]}}})
  w.advance(dt)
  assert.deepEqual(w.player.motor.position,[0,0,3])
  const fall=createWorld({player:{position:[4,-4,3]}})
  fall.advance(dt)
  assert.ok(fall.player.motor.position[1]<-4)
})
