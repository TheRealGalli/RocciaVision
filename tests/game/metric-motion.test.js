import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createMotor} from '../../engine/game/movement.js'

const dt=1/120
const floor={id:'floor',center:[0,-.1,0],dimensions:[100,.2,10]}
const distant=Array.from({length:96},(_,i)=>({id:'extra'+i,center:[20+i,1,0],dimensions:[.2,2,2]}))
const gate={id:'gate',center:[1.005,1.8,0],dimensions:[.01,3.6,4]}
const push=()=>({x:1})
function snapshot(w){
  return w.actors.map(({motor:m})=>[...m.position,...m.velocity,m.grounded,m.groundId,m.crouched,m.stepped,m.stuck])
}
for(const dimension of [2,3])test('metric selection matches full sweeps, support and contact corrections in '+dimension+'D',()=>{
  const actors=Array.from({length:5},(_,i)=>({position:[i-2,0,0],motor:{braking:0}}))
  const elements=[floor,...distant,
    {id:'left',center:[-5,1.8,0],dimensions:[.002,3.6,10]},
    {id:'right',center:[5,1.8,0],dimensions:[.002,3.6,10]},
    {id:'flight',center:[3.8,.4,0],dimensions:[2,.8,4],stairs:{count:5}},
    {id:'ceiling',center:[-3,2.1,0],dimensions:[1,1.2,10]}]
  if(dimension===3)for(const d of [-1,1])elements.push({id:'side'+d,center:[0,1.8,d*2],dimensions:[12,3.6,.01]})
  const config={actors,bodyContacts:true,dimension,player:{position:[-4.2,0,0]},boxes:[{id:80,min:[12,0,-1],max:[13,1,1]}]}
  const w=createWorld({...config,elements})
  // Legacy reference validates all coordinates on every motor call.
  const reference=createWorld({...config,boxes:w.boxes})
  let clips=0
  for(let i=0;i<240;i++){
    const input=()=>({x:Math.cos(i*.1),z:Math.sin(i*.25),crouch:i%20<12,dash:i%40===0,jump:i%95===33})
    for(const world of [w,reference]){
      for(const a of world.actors){
        a.velocity[0]=(i%25?12:220)*Math.sin(7*a.id+i*.15)
        if(dimension===3)a.velocity[2]=(i%30?15:180)*Math.cos(3*a.id+i*.16)
      }
      world.advance(dt,input)
    }
    clips+=w.contacts.clips
    assert.deepEqual(snapshot(w),snapshot(reference))
    assert.deepEqual(w.contacts,reference.contacts)
    assert.deepEqual(w.events,reference.events)
  }
  assert.ok(clips>10)
})

test('paused edits, rejected edits, undo and redo refresh only the committed geometry',()=>{
  const w=createWorld({elements:[floor,...distant,gate]})
  w.advance(.05,push)
  const before=w.map
  w.previewElements([{id:'gate',set:{center:[4,1.8,0]}}],0)
  assert.throws(()=>w.editElements([{id:'gate',set:{center:[0,1.8,0],dimensions:[4,3.6,4]}}],0),/intersects/)
  assert.equal(w.map,before)
  function run(limit){
    w.player.motor.reset([0,0,0])
    for(let i=0;i<90;i++)w.advance(dt,push)
    assert.ok(Math.abs(w.player.motor.position[0]-limit)<1e-8)
  }
  run(.68)
  w.editElements([{id:'gate',set:{center:[3.005,1.8,0]}}],0)
  run(2.68)
  w.player.motor.reset([0,0,0])
  w.restoreElements('undo',1)
  run(.68)
  w.restoreElements('redo',2)
  run(2.68)
  w.editElements([{id:'gate',remove:true}],3)
  for(let i=0;i<30;i++)w.advance(dt,push)
  assert.ok(w.player.motor.position[0]>3.5)
})

test('legacy mutations and public array replacements cannot bypass collision checks',()=>{
  const wall={id:99,min:[10,0,-2],max:[10.01,3,2]}
  const w=createWorld({boxes:[wall],elements:[floor,...distant]})
  w.advance(dt,push)
  const last=w.boxes.at(-1),m=w.player.motor
  const stop=()=>{
    m.reset([0,0,0])
    for(let i=0;i<30;i++)w.advance(dt,push)
    assert.ok(Math.abs(m.position[0]-.68)<1e-8)
  }
  wall.min[0]=1
  stop()
  wall.min[0]=10
  w.boxes[w.boxes.length-1]={id:42,min:[1,0,-1],max:[1.01,4,1]}
  stop()
  w.boxes[w.boxes.length-1]=last
  w.boxes.push({id:42,min:[1,0,-1],max:[1.01,4,1]})
  stop()
  w.boxes.pop()
  for(let i=0;i<30;i++)w.advance(dt,push)
  assert.ok(m.position[0]>1.5)
})

test('multi-pass depenetration checks solids outside the initial horizontal sweep',()=>{
  const m=createMotor({position:[0,0,0]})
  // Narrowest escape from the large overlap is at X=2.32. The second
  // obstacle is outside the initial sweep and forces a further shift.
  m.step(dt,{},[{min:[-10,-9,-10],max:[2,9,10]},
    {min:[1,-9,-10],max:[2.4,9,10]}])
  assert.ok(!m.stuck&&Math.abs(m.position[0]-2.72)<1e-8)
})
