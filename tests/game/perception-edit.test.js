import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const route=[{id:'straight',actor:1,points:[[0,0,4],[0,0,-4]]}]
const send=(w,op,args={})=>dispatch(w,{op,expectedVersion:w.map.version,...args})

function setup({offset=0,aimParts=false}={}){
  const fillers=Array.from({length:96},(_,i)=>({
    id:'remote-'+i,center:[20+i%12,1,16+Math.floor(i/12)],dimensions:[.75,2,.75]
  }))
  const w=createWorld({
    bodyContacts:true,
    boxes:[
      {min:[8,0,.45],max:[10,2,.55]},
      {min:[-2.2,0,-6],max:[-2,3,6]},
      {min:[2,0,-6],max:[2.2,3,6]},
      {min:[-2,0,-6.2],max:[2,3,-6]},
      {min:[-2,0,6],max:[2,3,6.2]}
    ],
    elements:[
      {id:'floor',center:[0,-.1,0],dimensions:[12,.2,12]},
      ...fillers,
      {id:'gate',center:[0,1.5,0],dimensions:[4,3,.2],opening:{width:.64,height:2.2,offset}}
    ],
    player:{position:[0,0,-4],health:1e6,scale:1,parts:aimParts?[{
      id:7,spheres:[-.25,.25].map(x=>({anchor:[x,0,0],radius:.1}))
    }]:[]},
    actors:[{
      position:[0,0,4],motor:{maxSpeed:aimParts?0:8},weapon:{interval:.03},
      ai:{style:'pressure',spacing:.7,memory:0,aimParts,turnRate:100,reaction:0,telegraph:0,burst:5}
    }]
  })
  assert.ok(w.map.boxes.length>64)
  return w
}

// Use combat traces at the same pre-movement pose that the brain observes.
// Starting on the first tick of a change, stale visibility must never fire.
function sample(w,visible,sphere){
  const a=w.actors[1]
  const targets=w.player.parts[0]?.spheres??[w.player]
  const rays=w.trace(targets.map(({center})=>({from:a.center,to:center,solidsOnly:true})))
  assert.equal(rays.some(r=>r.type==='clear'),visible)
  w.advance(w.clock.dt)
  assert.equal(a.input.visible,visible,'visibility at tick '+w.clock.tick)
  assert.ok(a.motor.grounded&&!a.motor.stuck)
  if(!visible){
    assert.equal(a.input.fire,false)
    assert.equal(a.fired,0)
    assert.equal(w.events.some(e=>e.type==='fire'),false)
  }
  if(sphere!==undefined){
    assert.equal(a.input.aimSphere,sphere)
    assert.equal(rays[sphere].type,'clear')
    for(const hit of w.events)if(hit.type==='hit')assert.equal(hit.sphere,sphere)
  }
  return a.center[2]
}

function cross(w){
  const a=w.actors[1]
  assert.ok(w.checkRoutes(route)[0].pass)
  let inside=false
  for(let i=0;i<180;i++){
    const z=sample(w,true)
    if(Math.abs(z)<.42-1e-8){
      inside=true
      assert.ok(Math.abs(a.center[0])+a.motor.radius<=.32+1e-8)
    }
    if(inside&&z<-.42)return
  }
  assert.fail('agent did not cross the reopened gate')
}

test('compound sight and fire immediately follow replacements and reordered entries in world.boxes',()=>{
  const w=setup({aimParts:true}),boxes=w.boxes
  const i=boxes.findIndex(b=>b.elementId==='remote-85')
  assert.ok(i>64)
  const remote=boxes[i],legacy=boxes[0]
  for(let n=0;n<36;n++)sample(w,true,0)
  assert.ok(w.player.health<1e6)
  // Same array, length, slot, element ID and collider ID, new bounds.
  const shutter={...remote,min:[-1,0,.45],max:[1,2,.55]}
  boxes[i]=shutter
  for(let n=0;n<20;n++)sample(w,false)
  boxes[0]=shutter
  boxes[i]=legacy
  for(let n=0;n<12;n++)sample(w,false)
  boxes[0]=legacy
  boxes[i]=remote
  for(let n=0;n<12;n++)sample(w,true,0)
  boxes[i]={...shutter,max:[0,2,.55]}
  const health=w.player.health
  for(let n=0;n<16;n++)sample(w,true,1)
  assert.ok(w.player.health<health)
  boxes[i]=remote
  boxes[i+1]={...shutter,id:boxes[i+1].id,elementId:boxes[i+1].elementId,min:[0,0,.45]}
  for(let n=0;n<16;n++)sample(w,true,0)
  assert.equal(w.map.version,0)
})

test('a replaced metric slot blocks approach until the original solid is restored',()=>{
  const w=setup(),boxes=w.boxes
  const i=boxes.findIndex(b=>b.elementId==='remote-42')
  const original=boxes[i]
  for(let n=0;n<24;n++)sample(w,true)
  const screen={...original,min:[-2,0,.45],max:[2,.65,.55]}
  boxes[i]=screen
  assert.equal(w.checkRoutes(route)[0].pass,false)
  for(let n=0;n<96;n++)assert.ok(sample(w,true)>=.55+.32-1e-8)
  boxes[i]={...screen,max:[2,2,.55]}
  for(let n=0;n<12;n++)sample(w,false)
  boxes[i]=original
  cross(w)
  assert.equal(w.map.version,0)
})

test('in-place legacy min and max edits distinguish a visible target from a walkable passage',()=>{
  const w=setup(),screen=w.boxes[0]
  for(let i=0;i<20;i++)sample(w,true)
  screen.min[0]=-2
  for(let i=0;i<24;i++)sample(w,false)
  screen.max[1]=.65
  assert.equal(w.checkRoutes(route)[0].pass,false)
  for(let i=0;i<96;i++)assert.ok(sample(w,true)>=.55+.32-1e-8)
  screen.max[0]=-1
  cross(w)
  assert.equal(w.map.version,0)
})

test('preview never publishes sight or traversal and history switches both on the next tick',()=>{
  const w=setup({offset:1}),before=w.map
  const args={changes:[{id:'gate',set:{opening:{offset:0}}}],routes:route}
  for(let i=0;i<32;i++)sample(w,false)
  const preview=send(w,'preview',args)
  assert.equal(preview.before[0].reason,'blocked')
  assert.ok(preview.pass)
  assert.equal(w.map,before)
  for(let i=0;i<16;i++)assert.equal(sample(w,false),4)
  send(w,'edit',args)
  for(let i=0;i<24;i++)sample(w,true)
  assert.ok(w.actors[1].center[2]<4)
  send(w,'undo')
  assert.equal(w.checkRoutes(route)[0].pass,false)
  for(let i=0;i<32;i++)sample(w,false)
  send(w,'redo',{routes:route})
  cross(w)
})
