import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const stairs=[
  {id:'base',center:[-3,-.125,0],dimensions:[2,.25,2],attach:{to:'flight',anchor:'stairsStart'}},
  {id:'flight',center:[0,.625,0],dimensions:[4,1.25,2],stairs:{count:5}},
  {id:'landing',center:[3,1.125,0],dimensions:[2,.25,2],attach:{to:'flight',anchor:'stairsEnd'}}
]
const source=[{id:'original',stairs:'flight'}]
const routes=[{id:'up',stairs:'east-flight'},{id:'down',stairs:'east-flight',reverse:true}]
const item=(map,id)=>map.elements.find(e=>e.id===id)
const copy=dimension=>({transform:{
  ids:['flight'],copy:{prefix:'east-'},translate:[10,0,0],requireClear:true,
  ...(dimension===3?{quarterTurns:1,pivot:[0,0,0]}:{})
}})

function traverse(w,k,direction){
  const m=w.player.motor,input=k===0?{x:direction}:{z:-direction}
  const target=(k===0?10:0)+direction*2.8
  let climbs=0
  for(let i=0;i<180&&(target-m.position[k])*direction>0;i++){
    w.advance(1/120,()=>input)
    assert.ok(m.grounded&&!m.jumped&&!m.stuck)
    if(m.stepped)climbs++
  }
  assert.ok((m.position[k]-target)*direction>=0)
  assert.equal(climbs,direction===1?5:0)
  assert.equal(m.position[1],direction===1?1.25:0)
  const support=w.boxes.find(b=>b.id===m.groundId)
  assert.equal(support?.elementId,direction===1?'east-landing':'east-base')
}

for(const dimension of [3,2]){
  test((dimension===3?'rotated XYZ':'translated XY')+' stair copy supports a live climb and descent after undo/redo',()=>{
    const position=dimension===3?[10,0,-3]:[7,0,.25]
    const w=createWorld({dimension,elements:stairs,player:{position},requiredRoutes:source})
    const initial=w.map,operation=copy(dimension)
    const preview=w.previewElements(operation,0,routes)
    assert.equal(preview.pass,true)
    assert.deepEqual(preview.before.map(r=>r.reason),['ok','missing','missing'])
    assert.deepEqual(preview.routes.map(r=>r.reason),['ok','ok','ok'])
    assert.equal(preview.group.clear,true)
    assert.deepEqual(preview.group.previousBounds,w.inspectElements(['flight'],0).bounds)
    assert.deepEqual(preview.group.bounds.center,[10,.5,0])
    assert.deepEqual(preview.group.bounds.dimensions,dimension===3?[2,1.5,8]:[8,1.5,2])
    assert.equal(w.map,initial)
    assert.equal(w.history,null)
    const snapshot=w.editElements(operation,0,routes)
    assert.deepEqual(snapshot.elements,preview.snapshot.elements)
    for(const o of initial.elements)assert.deepEqual(item(snapshot,o.id),o)
    assert.equal(item(snapshot,'east-flight').stairs.axis,dimension===3?'z':'x')
    for(const id of ['base','landing']){
      const anchor=item(initial,id).attach.anchor
      assert.deepEqual(item(snapshot,'east-'+id).attach,{to:'east-flight',anchor})
    }
    dispatch(w,{op:'undo',expectedVersion:1})
    assert.deepEqual(w.map.elements,initial.elements)
    assert.ok(w.boxes.every(b=>!b.elementId.startsWith('east-')))
    dispatch(w,{op:'redo',expectedVersion:2,routes})
    assert.deepEqual(w.map.elements,snapshot.elements)
    assert.equal(w.clock.tick,0)
    const k=dimension===3?2:0
    traverse(w,k,1)
    traverse(w,k,-1)
    assert.equal(w.player.motor.position[k===2?0:2],dimension===3?10:.25)
  })
}

test('resizing a rotated stair copy repositions both landings without moving its source',()=>{
  const w=createWorld({elements:stairs,player:{position:[-8,0,0]},requiredRoutes:source})
  const initial=w.map
  w.editElements(copy(3),0,routes)
  const resized=w.editElements([{id:'east-flight',set:{center:[10,.75,0],dimensions:[2,1.5,6]}}],1,routes)
  assert.deepEqual(item(resized,'east-base').center,[10,-.125,-4])
  assert.deepEqual(item(resized,'east-landing').center,[10,1.375,4])
  for(const o of initial.elements)assert.deepEqual(item(resized,o.id),o)
  const moved=w.editElements([{id:'flight',set:{center:[0,.625,-6]}}],2,routes)
  for(const id of ['east-base','east-flight','east-landing'])assert.deepEqual(item(moved,id),item(resized,id))
  assert.deepEqual(w.checkRoutes(routes).map(r=>r.to[1]),[1.25,1.5,0])
})

test('the copied landing cannot obstruct a protected path even when every solid fits',()=>{
  const w=createWorld({elements:stairs,player:{position:[-8,0,0]},
    boxes:[{min:[7,-.25,2],max:[13,0,4]}],
    requiredRoutes:[{id:'passage',points:[[8,0,3],[12,0,3]]}]})
  const initial=w.map,solids=w.boxes.slice(),operation=copy(3)
  const preview=w.previewElements(operation,0,routes)
  assert.equal(preview.group.clear,true)
  assert.equal(preview.pass,false)
  assert.equal(preview.before[0].pass,true)
  assert.equal(preview.routes[0].elementId,'east-landing')
  assert.deepEqual(preview.routes.map(r=>r.reason),['blocked','ok','ok'])
  assert.throws(()=>w.editElements(operation,0,routes),/passage.*blocked/)
  assert.equal(w.map,initial)
  assert.deepEqual(w.boxes,solids)
  assert.equal(w.history,null)
  assert.equal(w.checkRoutes()[0].pass,true)
})
