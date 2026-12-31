import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const transform={
  ids:['far'],
  align:{from:{id:'far',anchor:'openingBase'},to:{id:'gate',anchor:'openingBase'}},
  translate:[4,0,0],requireClear:true
}
const start=[-4,0,.5],end=[8,0,.5]
const routes=[
  {id:'direct',actor:1,points:[start,end]},
  {id:'via',actor:1,via:[start,{through:'gate'},{through:'far'},end]}
]
function setup(x=6){
  return createWorld({
    bodyContacts:true,boxes:[{min:[-15,-.2,-15],max:[15,0,15]}],
    player:{position:end,health:1e6},actors:[{
      position:start,ai:{style:'pressure',spacing:.7,reaction:.1,telegraph:.2},shot:{damage:11}
    }],
    elements:[
      {id:'gate',center:[0,1.5,.75],dimensions:[.2,3,12],opening:{axis:'z',width:.7,height:2.2,offset:-.25}},
      {id:'far',center:[x,1.75,-.25],dimensions:[.2,3,12],opening:{axis:'z',width:.64,height:2.2,offset:-.5}}
    ]
  })
}
const send=(w,op,args={})=>dispatch(w,{op,expectedVersion:w.map.version,...args})
const sight=w=>w.trace([{from:w.actors[1].center,to:w.player.center,solidsOnly:true}])[0]

// The brain samples sight before motion. Use the same pose for an independent
// combat trace, including the first tick of every edit, undo and redo.
function step(w){
  const a=w.actors[1],visible=sight(w).type==='clear'
  w.advance(w.clock.dt)
  assert.equal(a.input.visible,visible)
  assert.ok(a.motor.grounded&&!a.motor.stuck)
  if(!visible){
    assert.equal(a.input.fire,false)
    assert.equal(a.fired,0)
  }
  const [x,,z]=a.center
  for(const {center,dimensions,opening} of w.map.elements){
    const r=a.motor.radius
    if(Math.abs(x-center[0])<dimensions[0]/2+r-1e-8)
      assert.ok(Math.abs(z-center[2]-opening.offset)+r<=opening.width/2+1e-8)
  }
  return x
}

test('aligning opening bases clears sight, hitscan and a straight pursuit through an exact-width exit',()=>{
  const w=setup(),before=w.map
  assert.equal(sight(w).elementId,'far')
  const preview=send(w,'preview',{transform,routes})
  assert.equal(preview.before[0].elementId,'far')
  assert.ok(preview.pass&&preview.group.clear)
  assert.equal(w.map,before)
  for(let i=0;i<30;i++)assert.equal(step(w),start[0])
  assert.equal(w.actors[1].input.state,'idle')

  const edit=send(w,'edit',{transform,routes})
  assert.deepEqual(edit.routes,preview.routes)
  assert.deepEqual(w.map.elements.find(e=>e.id==='far').center,[4,1.5,1])
  assert.equal(sight(w).type,'clear')
  let first=false,second=false,hit=false
  for(let i=0;i<240;i++){
    const x=step(w)
    if(i===0)assert.equal(w.actors[1].input.state,'react')
    if(Math.abs(x)<.42)first=true
    if(Math.abs(x-4)<.42)second=true
    if(x<-.42&&w.events.some(e=>e.type==='hit'&&e.owner===1&&e.target===0&&e.damage===11))hit=true
    if(x>4.42)break
  }
  assert.ok(first&&second&&w.actors[1].center[0]>4.42)
  assert.ok(hit&&w.player.health<1e6,'no shot passed through both gates')
})

test('undo restores cover for an airborne projectile and interrupts fire before the next tick',()=>{
  const w=setup(),a=w.actors[1]
  send(w,'edit',{transform})
  for(let i=0;i<120&&!a.fired;i++)step(w)
  assert.ok(a.fired)
  const shot=w.combat.fire({owner:w.player.id,origin:w.player.center,direction:[-1,0,0],speed:20})
  step(w)
  assert.ok(a.input.fire)
  send(w,'undo')
  const cover=sight(w),health=w.player.health
  assert.equal(cover.elementId,'far')
  assert.equal(w.checkRoutes(routes)[0].pass,false)
  let blocked=false
  for(let i=0;i<20;i++){
    step(w)
    assert.equal(a.input.visible,false)
    if(w.events.some(e=>e.shot===shot&&e.type==='block'&&e.box===cover.box))blocked=true
  }
  assert.ok(blocked)
  assert.equal(w.player.health,health)
  send(w,'redo',{routes})
  step(w)
  assert.equal(a.input.state,'react')
  for(let i=0;i<180&&a.center[0]<=4.42;i++)step(w)
  assert.ok(w.player.health<health&&a.center[0]>4.42)
})

test('undo cannot push the previous jamb through an agent occupying the aligned opening',()=>{
  const w=setup(4),a=w.actors[1]
  send(w,'edit',{transform})
  for(let i=0;i<180&&a.center[0]<3.98;i++)step(w)
  assert.ok(Math.abs(a.center[0]-4)<.1)
  const occupied=w.map
  assert.throws(()=>send(w,'undo'),/far intersects actor/)
  assert.equal(w.map,occupied)
  assert.equal(w.history,'undo')
  for(let i=0;i<60&&a.center[0]<=4.42;i++)step(w)
  assert.ok(a.center[0]>4.42)
  send(w,'undo')
  assert.equal(w.checkRoutes(routes)[0].pass,false)
})
