import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// Same dimensions as bench-stairs. Leave route guards optional so the world
// can accept a genuinely blocking edit while the agent is on the flight.
const dt=1/120
const flight=[
 {id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,3],stairs:{count:12}},
 {id:'floor',center:[-3,-.1,0],dimensions:[6,.2,3],attach:{to:'flight',anchor:'stairsStart'}},
 {id:'top',center:[6.84,2.3,0],dimensions:[6,.2,3],attach:{to:'flight',anchor:'stairsEnd'}}
]
const barrier={id:'gate',center:[2.98,3,0],dimensions:[.18,6,5]}
const low={id:'gate',center:[1.55,.88,0],dimensions:[.16,1.76,5]}
const bottom=[-1,0,0],top=[4.84,2.4,0]
function setup({gate,down=false,memory=3,destination}={}){
 return createWorld({
  elements:gate?[...flight,gate]:flight,
  player:{position:destination??(down?bottom:top),health:1e6},
  actors:[{position:down?top:bottom,ai:{style:'pressure',spacing:.7,memory}}]
 })
}
const sight=w=>w.trace([{from:w.actors[1].center,to:w.player.center,solidsOnly:true}])[0]
const route=w=>w.checkRoutes([{id:'walk',stairs:'flight',actor:1}])[0]
const open=w=>w.editElements([{id:'gate',remove:true}],w.map.version)

function step(w,control){
 const a=w.actors[1]
 // Brains use pre-movement poses. Verify with the combat ray before the tick.
 const exposed=sight(w).type==='clear'
 w.advance(dt,control)
 assert.equal(a.input.visible,exposed)
 assert.ok(a.motor.grounded&&!a.motor.stuck,'lost support at tick '+w.clock.tick)
 if(!exposed){
  assert.equal(a.input.fire,false)
  assert.equal(a.fired,0)
  assert.equal(w.events.some(e=>e.type==='fire'&&e.owner===a.id),false)
 }
 return a.input
}

function reachLanding(w,down=false){
 const a=w.actors[1]
 let guided=0,fired=0
 for(let i=0;i<240;i++){
  const u=step(w)
  if(u.stairs){
   assert.equal(u.stairs,'flight')
   guided++
  }
  fired+=a.fired
  if(down?a.center[0]<-.36:a.center[0]>3.88)break
 }
 assert.ok(guided>0,'never followed the flight')
 assert.ok(down?a.center[0]<-.36:a.center[0]>3.88,'did not reach the landing')
 assert.ok(Math.abs(a.motor.position[1]-(down?0:2.4))<1e-8)
 return fired
}

test('stair guidance preserves sight, reaction and live fire in both directions',()=>{
 for(const down of [false,true]){
  const w=setup({down})
  assert.equal(sight(w).type,'clear')
  assert.equal(step(w).state,'react')
  assert.equal(w.actors[1].fired,0)
  assert.ok(reachLanding(w,down)>0)
  assert.ok(w.player.health<1e6)
 }
})

test('a never-observed target cannot trigger guidance even with a clear stair route',()=>{
 const w=setup({destination:[5.84,2.4,0],gate:{...barrier,center:[4.98,3,0]}})
 assert.equal(route(w).pass,true)
 assert.equal(sight(w).elementId,'gate')
 for(let i=0;i<120;i++){
  const u=step(w)
  assert.equal(u.state,'idle')
  assert.equal(u.stairs,undefined)
  assert.deepEqual(w.actors[1].motor.position,bottom)
 }
 open(w)
 assert.equal(step(w).state,'react')
 reachLanding(w)
})

test('a low barricade blocks climbing but not an unobstructed shot',()=>{
 const w=setup({gate:low})
 assert.equal(route(w).reason,'blocked')
 for(let i=0;i<110;i++){
  const u=step(w)
  assert.equal(u.visible,true)
  assert.equal(u.stairs,undefined)
  assert.deepEqual(w.actors[1].motor.position,bottom)
 }
 assert.ok(w.player.health<1e6)
 open(w)
 assert.equal(route(w).pass,true)
 reachLanding(w)
})

test('a live obstacle cancels an active crossing and firing, removal restores both',()=>{
 const w=setup(),a=w.actors[1]
 while(!a.fired&&w.clock.tick<120)step(w)
 assert.equal(a.input.state,'burst')
 assert.ok(a.fired>0&&w.player.health<1e6)
 assert.equal(a.input.stairs,'flight')
 assert.ok(a.motor.position[1]>0&&a.motor.position[1]<2.4)
 const {id,...add}=barrier
 w.editElements([{id,add}],0)
 assert.equal(route(w).reason,'blocked')
 const health=w.player.health
 for(let i=0;i<90;i++){
  const u=step(w)
  assert.equal(u.visible,false)
  assert.equal(u.stairs,undefined)
  assert.ok(a.center[0]+a.motor.radius<=2.89+1e-8)
  assert.ok(Math.abs(a.center[2])<1)
 }
 assert.equal(w.player.health,health)
 assert.ok(Math.hypot(...a.velocity)<1e-8)
 open(w)
 assert.equal(w.map.version,2)
 assert.equal(step(w).state,'react')
 reachLanding(w)
 for(let i=0;i<90;i++)step(w)
 assert.ok(w.player.health<health)
})

test('hidden player motion cannot retarget the last sighting or extend search',()=>{
 const options={destination:[5.84,2.4,0],memory:.2}
 const a=setup(options),b=setup(options)
 for(const w of [a,b]){
  for(let i=0;i<15;i++)assert.equal(step(w).visible,true)
  w.editElements([{id:'screen',add:{center:[4.98,3,0],dimensions:[.1,5,5]}}],0)
  assert.equal(route(w).pass,true)
 }
 let followed=false
 for(let i=0;i<60;i++){
  const u=step(a,()=>({z:i<20?.45:0})),v=step(b,()=>({z:i<20?-.45:0}))
  assert.equal(u.visible,false)
  assert.deepEqual(u,v)
  assert.deepEqual(a.actors[1].center,b.actors[1].center)
  if(i<23){
   assert.equal(u.state,'search')
   if(u.stairs==='flight')followed=true
  }
  if(i>=25){
   assert.equal(u.state,'idle')
   assert.equal(u.stairs,undefined)
  }
 }
 assert.ok(followed,'lost the remembered route immediately')
 assert.ok(Math.abs(a.player.center[2]-b.player.center[2])>1)
})
