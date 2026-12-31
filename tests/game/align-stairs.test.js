import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'

const align=(anchor,options={})=>({transform:{ids:['deck'],requireClear:true,
  align:{from:{id:'deck',anchor},to:{id:'flight',anchor:'stairsEnd'}},...options}})
const item=(map,id)=>map.elements.find(e=>e.id===id)
const routes=foot=>{
  const via=[foot,{stairs:'flight'}]
  return [{id:'climb',via},{id:'descend',via,reverse:true}]
}

function linked(dimension,sign){
  return {dimension,player:{position:[-10,0,3.25]},elements:[
    {id:'flight',center:[4,.625,3],dimensions:[4,1.25,2],stairs:{count:5,reverse:sign<0}},
    {id:'base',center:[4-sign*3,-.125,3],dimensions:[2,.25,2],attach:{to:'flight',anchor:'stairsStart'}},
    // Already linked to the endpoint, but bound at the wrong offset.
    {id:'deck',center:[14,-.5,3.5],dimensions:[2,.25,3],attach:{to:'flight',anchor:'stairsEnd'}}
  ]}
}

for(const dimension of [2,3]){
  test((dimension===2?'XY':'XYZ')+' aligns both stair directions, guards undo and rebinds the landing when the flight changes',()=>{
    for(const sign of [1,-1]){
      const config=linked(dimension,sign),w=createWorld(config),initial=w.map
      const operation=align(sign===1?'topMinX':'topMaxX')
      const plane=dimension===2?3.25:3,deckZ=dimension===2?3.5:3
      const paths=routes([4-sign*3,0,plane])
      const preview=w.previewElements(operation,0,paths)
      assert.deepEqual(preview.before.map(r=>r.reason),['unsupported','unsupported'])
      assert.equal(preview.pass,true)
      const edgeX=4+sign*2
      assert.deepEqual(preview.group.align.to.point,[edgeX,1.25,3])
      assert.deepEqual(preview.group.align.result.point,[edgeX,1.25,deckZ])
      assert.equal(preview.group.clear,true)
      assert.deepEqual(preview.routes,revise({scene:config,...operation,preview:true,routes:paths}).routes)
      assert.equal(w.map,initial)
      const connected=w.editElements(operation,0,paths)
      assert.deepEqual(item(connected,'deck').center,[4+sign*3,1.125,deckZ])
      assert.deepEqual(item(connected,'deck').attach,{to:'flight',anchor:'stairsEnd'})
      assert.deepEqual(w.checkRoutes(paths),preview.routes)
      assert.throws(()=>dispatch(w,{op:'undo',expectedVersion:1,routes:paths}),/climb.*unsupported/)
      assert.equal(w.map,connected)
      assert.equal(w.history,'undo')
      dispatch(w,{op:'undo',expectedVersion:1})
      assert.deepEqual(w.map.elements,initial.elements)
      assert.deepEqual(w.checkRoutes(paths),preview.before)
      dispatch(w,{op:'redo',expectedVersion:2,routes:paths})
      const longer=routes([4-sign*4,0,plane])
      const map=w.editElements([{id:'flight',set:{center:[4,.75,3],dimensions:[6,1.5,2]}}],3,longer)
      assert.deepEqual(item(map,'deck').center,[4+sign*4,1.375,deckZ])
      assert.deepEqual(item(map,'base').center,[4-sign*4,-.125,3])
      assert.ok(w.checkRoutes(longer).every(r=>r.pass))
      assert.equal(w.clock.tick,0)
    }
  })
}

function alongZ(sign){
  const foot=[1,0,3-sign*3]
  return {player:{position:foot},elements:[
    {id:'flight',center:[1,.625,3],dimensions:[2,1.25,4],stairs:{count:5,axis:'z',reverse:sign<0}},
    {id:'base',center:[1,-.125,foot[2]],dimensions:[2,.25,2]},
    {id:'deck',center:[10,-1,12],dimensions:[2,.25,3]},
    {id:'marker',center:[10,-.5,13],dimensions:[.1,.1,.1],solid:false,attach:{to:'deck'}}
  ]}
}

test('rotated copies snap the original edge to stairsEnd, then offset along world axes in both Z directions',()=>{
  for(const sign of [1,-1]){
    const config=alongZ(sign),w=createWorld(config),paths=routes(config.player.position)
    const original=w.map
    const copy={prefix:'new-'},quarterTurns=sign
    const raised=align('topMinX',{copy,quarterTurns,translate:[.25,.25,sign*.125]})
    const z=3+sign*3.125
    const preview=w.previewElements(raised,0,paths)
    assert.deepEqual(item(preview.snapshot,'new-deck').center,[1.25,1.375,z])
    assert.equal(preview.group.clear,true)
    assert.equal(preview.pass,false)
    assert.equal(preview.routes[0].reason,'height')
    assert.deepEqual(preview.group.align.from,{id:'deck',anchor:'topMinX',point:[9,-.875,12]})
    assert.deepEqual(preview.group.align.to,{id:'flight',anchor:'stairsEnd',point:[1,1.25,3+sign*2]})
    assert.deepEqual(preview.group.align.result,{id:'new-deck',anchor:sign===1?'topMinZ':'topMaxZ',
      point:[1.25,1.5,z-sign]})
    assert.throws(()=>w.editElements(raised,0,paths),/climb/)
    assert.equal(w.map,original)
    const operation=align('topMinX',{copy,quarterTurns,translate:[.25,0,sign*.125]})
    const {snapshot:map,group}=w.commitElements(operation,0,paths)
    assert.deepEqual(group.align.result.point,[1.25,1.25,z-sign])
    assert.deepEqual(item(map,'deck'),item(original,'deck'))
    assert.deepEqual(item(map,'marker'),item(original,'marker'))
    assert.deepEqual(item(map,'new-deck').center,[1.25,1.125,z])
    assert.deepEqual(item(map,'new-deck').dimensions,[3,.25,2])
    assert.deepEqual(item(map,'new-marker').center,[1.25-sign,1.625,z])
    assert.equal(item(map,'new-marker').attach.to,'new-deck')
    const m=w.player.motor
    for(let i=0;i<200&&(z-m.position[2])*sign>0;i++){
      w.advance(1/120,()=>({z:-sign}))
      assert.ok(m.grounded&&!m.stuck&&!m.jumped)
    }
    assert.ok((m.position[2]-z)*sign>=0)
    assert.equal(m.position[1],1.25)
    assert.equal(w.boxes.find(b=>b.id===m.groundId)?.elementId,'new-deck')
  }
})

test('requireClear rejects a one millimetre overlap with the last tread but permits exact face contact',()=>{
  const config=alongZ(1),w=createWorld(config),original=w.map
  const paths=routes(config.player.position)
  const overlap=align('topMinX',{quarterTurns:1,translate:[0,0,-.001]})
  const preview=w.previewElements(overlap,0,paths)
  assert.ok(preview.routes.every(r=>r.pass))
  assert.equal(preview.pass,false)
  assert.equal(preview.group.overlaps[0].otherElementId,'flight')
  assert.throws(()=>w.editElements(overlap,0,paths),/overlaps flight/)
  assert.equal(w.map,original)
  assert.equal(w.history,null)
  const flush=align('topMinX',{quarterTurns:1})
  const aligned=w.editElements(flush,0,paths)
  assert.deepEqual(item(aligned,'deck').center,[1,1.125,6])
  assert.equal(w.inspectElements(['deck'],1).clear,true)
  assert.ok(w.checkRoutes(paths).every(r=>r.pass))
})

test('XY bind keeps the upper edge flush through a shared resize and undo while a plain alignment stays independent',()=>{
  const config=linked(2,1),paths=routes([1,0,3.25])
  delete item(config,'deck').attach
  const resize=[
    {id:'deck',set:{dimensions:[4,1,3]}},
    {id:'flight',set:{center:[5,.75,3],dimensions:[6,1.5,2]}}
  ]
  const plain=createWorld(config)
  plain.editElements(align('topMinX'),0,paths)
  const independent=plain.editElements(resize,1)
  assert.equal(item(independent,'deck').attach,undefined)
  assert.deepEqual(item(independent,'deck').center,[7,1.125,3.5])
  assert.ok(plain.checkRoutes(paths).some(r=>!r.pass))

  const w=createWorld(config),operation=align('topMinX')
  operation.transform.align.bind=true
  const attached={to:'flight',anchor:'stairsEnd',from:'topMinX'}
  const preview=w.previewElements(operation,0,paths)
  assert.deepEqual(item(preview.snapshot,'deck').attach,attached)
  assert.equal(item(w.map,'deck').attach,undefined)
  const initial=w.editElements(operation,0,paths)
  const resized=w.editElements(resize,1,paths)
  assert.deepEqual(item(resized,'deck').center,[10,1,3.5])
  assert.deepEqual(item(resized,'deck').attach,attached)
  assert.ok(w.inspectElements(['deck'],2).clear)
  assert.ok(w.checkRoutes(paths).every(r=>r.pass))
  dispatch(w,{op:'undo',expectedVersion:2,routes:paths})
  assert.deepEqual(item(w.map,'deck'),item(initial,'deck'))
  // Resize only the child after undo. Neither the old centre nor the old
  // dimensions should be used to calculate the new upper edge.
  const short=w.editElements([{id:'deck',set:{dimensions:[1,.5,3]}}],3,paths)
  assert.deepEqual(item(short,'deck').center,[6.5,1,3.5])
  assert.ok(w.checkRoutes(paths).every(r=>r.pass))
})

test('a rotated bound copy reconnects on redo and tracks the upper edge on both Z directions',()=>{
  for(const sign of [1,-1]){
    const config=alongZ(sign),w=createWorld(config),paths=routes(config.player.position)
    const operation=align('topMinX',{quarterTurns:sign,copy:{prefix:'new-'}})
    operation.transform.align.bind=true
    const attached={to:'flight',anchor:'stairsEnd',from:sign===1?'topMinZ':'topMaxZ'}
    const joined=w.editElements(operation,0,paths)
    assert.deepEqual(item(joined,'new-deck').attach,attached)
    assert.equal(item(joined,'deck').attach,undefined)
    dispatch(w,{op:'undo',expectedVersion:1})
    assert.equal(item(w.map,'new-deck'),undefined)
    assert.ok(w.checkRoutes(paths).every(r=>r.reason==='unsupported'))
    dispatch(w,{op:'redo',expectedVersion:2,routes:paths})
    assert.deepEqual(item(w.map,'new-deck').attach,attached)
    const resized=w.editElements([
      {id:'flight',set:{center:[1,.75,3+sign],dimensions:[2,1.5,6]}},
      {id:'new-deck',set:{dimensions:[3,1,4]}}
    ],3,paths)
    assert.deepEqual(item(resized,'new-deck').center,[1,1,3+sign*6])
    assert.deepEqual(item(resized,'deck'),item(joined,'deck'))
    assert.equal(w.inspectElements(['new-deck'],4).clear,true)
    assert.ok(w.checkRoutes(paths).every(r=>r.pass))
  }
})
