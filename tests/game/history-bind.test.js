import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap,supportTurns} from '../../engine/game/map.js'

// Forward links, a free slot in the middle after the last edit and a
// separate collider band for the steps exercise distinct restoration paths.
const elements=[
  {id:'sign',center:[-7.5,2.25,0],dimensions:[.1,.1,.1],solid:false,
    attach:{to:'gate',anchor:'openingTop'},lamp:{offset:[.25,.25,0]}},
  {id:'filler',center:[-9,1,9],dimensions:[1,2,1]},
  {id:'gate',center:[-8,1.5,0],dimensions:[4,3,.25],
    opening:{axis:'x',width:2,height:2.25,offset:.5}},
  {id:'landing',center:[3,1.875,0],dimensions:[2,.25,2],attach:{to:'flight',anchor:'stairsEnd'}},
  {id:'flight',center:[0,1,0],dimensions:[4,2,2],stairs:{axis:'x',count:4}}
]
const bind={transform:{ids:['gate'],translate:[1,0,0],align:{bind:true,
  from:{id:'gate',anchor:'openingBase'},to:{id:'flight',anchor:'stairsEnd'}}}}
const turn={transform:{ids:['flight'],quarterTurns:1,pivot:[0,0,0]}}
const duplicate={transform:{ids:['flight'],copy:{prefix:'east-'},translate:[10,0,0],requireClear:true}}
const replace=[
  {id:'stop',add:{center:[10,2.25,1.25],dimensions:[.125,.25,.125]}},
  {id:'landing',remove:true},{id:'filler',remove:true}
]
const stages=[bind,turn,duplicate,replace]
const fixture=()=>createMap(elements,{historyDepth:4})
const get=(s,id)=>s.elements.find(e=>e.id===id)
const ids=(s,id)=>s.boxes.filter(b=>b.elementId===id).map(b=>b.id)
const edit=(id,set)=>({id,set})
const walk=(m,op)=>m.restore(op,m.current.version)
const add=(id,center=[20,0,0])=>({id,add:{center,dimensions:[1,1,1]}})

// Keep a value copy rather than a live reference. Changes to a shared
// record would otherwise also change the expected result of a later undo.
function geometry(s){
  const instances=s.instances.map(({elementId,component,position,dimensions})=>
    ({elementId,component,position,dimensions}))
  return structuredClone({elements:s.elements,turns:s.elements.map(supportTurns),
    boxes:s.boxes,lamps:s.lamps,instances})
}
function checkSlots(s){
  assert.equal(new Set(s.boxes.map(b=>b.id)).size,s.boxes.length)
  assert.deepEqual(ids(s,'gate'),[-7,-8,-9])
  assert.deepEqual(ids(s,'flight'),[-3329,-3330,-3331,-3332])
  assert.deepEqual(ids(s,get(s,'stop')?'stop':'filler'),[-4])
  if(get(s,'landing'))assert.deepEqual(ids(s,'landing'),[-10])
  if(get(s,'east-gate')){
    assert.deepEqual(ids(s,'east-gate'),[-19,-20,-21])
    assert.deepEqual(ids(s,'east-landing'),[-22])
    assert.deepEqual(ids(s,'east-flight'),[-3585,-3586,-3587,-3588])
  }
}
function checkOverlap(m,stage){
  if(stage<3){
    assert.throws(()=>m.inspect(['east-flight']))
    return
  }
  const group=m.inspect(['east-flight'])
  assert.deepEqual(group.ids,['east-sign','east-gate','east-landing','east-flight'])
  assert.equal(group.overlapCount,stage===4?1:0)
  assert.equal(group.clear,stage!==4)
  if(stage===4){
    const hit=group.overlaps[0]
    assert.equal(hit.elementId,'east-gate')
    assert.equal(hit.otherElementId,'stop')
    assert.equal(hit.box,-19)
    assert.equal(hit.otherBox,-4)
  }
}
function exercise(m){
  const snapshots=[geometry(m.current)]
  for(const [i,action] of stages.entries()){
    const s=m.edit(action,i)
    assert.equal(s.version,i+1)
    checkSlots(s)
    checkOverlap(m,i+1)
    snapshots.push(geometry(s))
  }
  return snapshots
}

function resize(prefix='',rotated=true){
  return [
    edit(prefix+'gate',{dimensions:rotated?[.25,4,8]:[8,4,.25],opening:{width:1,offset:1.25}}),
    edit(prefix+'flight',{dimensions:rotated?[2,3,8]:[8,3,2]})
  ]
}
function checkResized(s,prefix='',rotated=true){
  const x=prefix?10:0
  const gate=get(s,prefix+'gate'),sign=get(s,prefix+'sign')
  assert.deepEqual(gate.attach,{to:prefix+'flight',anchor:'stairsEnd',from:'openingBase'})
  assert.deepEqual(sign.attach,{to:prefix+'gate',anchor:'openingTop'})
  // Summit at 4 along the ascent axis and Y=2.5. The aperture base
  // remains one metre beyond it, despite both envelopes changing.
  assert.deepEqual(gate.center,rotated?[x,4.5,3.75]:[3.75,4.5,0])
  assert.deepEqual(sign.center,rotated?[x,4.75,5]:[5,4.75,0])
  const landing=get(s,prefix+'landing')
  if(landing)assert.deepEqual(landing.center,rotated?[x,2.375,5]:[5,2.375,0])
  const lamp=s.lamps.find(l=>l.elementId===prefix+'sign')
  assert.deepEqual(lamp.position,rotated?[x,5,5.25]:[5.25,5,0])
}

test('four undos and four redos preserve bindings, headings, visual bounds, colliders and overlaps',()=>{
  const m=fixture(),expected=exercise(m)
  let version=4
  for(const [op,order] of [['undo',[3,2,1,0]],['redo',[1,2,3,4]]]){
    for(const i of order){
      const restored=m.restore(op,version)
      assert.equal(restored.version,++version)
      assert.deepEqual(geometry(restored),expected[i])
      checkSlots(restored)
      checkOverlap(m,i)
    }
    const before=m.current
    assert.throws(()=>walk(m,op))
    assert.equal(m.current,before)
  }
  const final=m.edit([...resize(),...resize('east-')],12)
  checkResized(final)
  checkResized(final,'east-')
  checkSlots(final)
  checkOverlap(m,3)
  assert.deepEqual(geometry(walk(m,'undo')),expected[4])
  checkOverlap(m,4)
  assert.deepEqual(geometry(walk(m,'redo')),geometry(final))
})

test('after undo, previews and vetoes preserve the redo branch and a new resize replaces it',()=>{
  const m=fixture(),expected=exercise(m)
  for(let n=0;n<3;n++)walk(m,'undo')
  const joint=m.current
  assert.deepEqual(geometry(joint),expected[1])
  const changes=resize('',false)
  checkResized(m.preview(changes,7),'',false)
  assert.throws(()=>m.edit([edit('gate',{opening:null})],7))
  assert.throws(()=>m.restore('redo',6),/stale/)
  assert.throws(()=>m.restore('redo',7,()=>{throw Error('veto')}),/veto/)
  assert.equal(m.current,joint)
  assert.deepEqual(geometry(walk(m,'redo')),expected[2])
  assert.deepEqual(geometry(walk(m,'undo')),expected[1])
  const resized=m.edit(changes,9)
  checkResized(resized,'',false)
  assert.throws(()=>walk(m,'redo'))
  assert.deepEqual(geometry(walk(m,'undo')),expected[1])
  assert.deepEqual(geometry(walk(m,'undo')),expected[0])
  assert.deepEqual(geometry(walk(m,'redo')),expected[1])
  checkResized(walk(m,'redo'),'',false)
})

test('a replaced child cannot inherit the removed generation’s origin or heading through a reused slot',()=>{
  const m=fixture()
  m.edit(bind)
  const original=m.edit(turn)
  const heading=supportTurns(get(original,'gate'))
  assert.equal(heading,1)
  const lost=m.edit([{id:'gate',remove:true},{id:'sign',remove:true}])
  const replacement=m.edit([add('extra'),add('gate',[30,0,0])])
  assert.deepEqual(ids(replacement,'gate'),[-7])
  assert.equal(supportTurns(get(replacement,'gate')),0)
  assert.ok(!get(replacement,'gate').attach)
  assert.deepEqual(geometry(walk(m,'undo')),geometry(lost))
  const revived=walk(m,'undo')
  assert.deepEqual(geometry(revived),geometry(original))
  assert.equal(supportTurns(get(revived,'gate')),heading)
  checkResized(m.preview(resize()))
  walk(m,'redo')
  assert.deepEqual(geometry(walk(m,'redo')),geometry(replacement))
  const next=m.edit([edit('flight',{center:[1,3,2]}),edit('gate',{dimensions:[3,2,4]})])
  assert.deepEqual(get(next,'gate').center,[30,0,0])
  assert.equal(supportTurns(get(next,'gate')),0)
})

test('restoring explicit centre overrides restores their separate anchor origins rather than the newest gap',()=>{
  const m=fixture()
  m.edit(bind)
  const shifted=m.edit([edit('gate',{center:[5.5,2.5,1]})])
  // Opening base [6,1,1] is now offset [4,-1,1] from the original summit.
  m.edit([edit('gate',{center:[-6,5,-4]})])
  m.edit([edit('gate',{attach:null}),edit('flight',{dimensions:[8,3,2]})])
  walk(m,'undo')
  assert.deepEqual(geometry(walk(m,'undo')),geometry(shifted))
  const resized=m.edit(resize('',false))
  assert.deepEqual(get(resized,'gate').center,[6.75,3.5,1])
  assert.deepEqual(get(resized,'sign').center,[8,3.75,1])
  assert.deepEqual(get(resized,'landing').center,[5,2.375,0])
  assert.deepEqual(geometry(walk(m,'undo')),geometry(shifted))
  walk(m,'undo')
  checkResized(m.edit(resize('',false)),'',false)
})

test('undoing all four edits restores independent roots and deterministic slot allocation on a new branch',()=>{
  const m=fixture(),expected=exercise(m)
  for(let n=0;n<4;n++)walk(m,'undo')
  assert.deepEqual(geometry(m.current),expected[0])
  const changes=[edit('flight',{dimensions:[8,3,2]}),edit('gate',{opening:{height:2.5,offset:1}}),add('fresh')]
  const candidate=m.preview(changes)
  const after=m.edit(changes)
  assert.deepEqual(geometry(after),geometry(candidate))
  assert.deepEqual(get(after,'gate').center,[-8,1.5,0])
  assert.deepEqual(get(after,'sign').center,[-7,2.5,0])
  assert.deepEqual(get(after,'landing').center,[5,2.375,0])
  assert.deepEqual(ids(after,'fresh'),[-16])
  assert.throws(()=>walk(m,'redo'))
})

test('rebuilding an older edit preserves a gap too small to measure at the temporary world position',()=>{
  const delta=2**-42
  const m=createMap([
    {id:'base',center:[0,0,0],dimensions:[2,2,2]},
    {id:'panel',center:[6,0,0],dimensions:[2,2,2]}
  ],{historyDepth:4})
  const first=m.edit({transform:{ids:['panel'],translate:[delta,0,0],
    align:{from:{id:'panel',anchor:'minX'},to:{id:'base',anchor:'maxX'},bind:true}}})
  assert.equal(get(first,'panel').center[0],2+delta)
  // Precision at 9 km cannot encode delta. Rebinding from the visible
  // centres on restore would lose the authored gap permanently.
  const far=m.edit([edit('base',{center:[9000,0,0]})])
  assert.equal(get(far,'panel').center[0],9002)
  m.edit([edit('panel',{center:[9007,0,0]})])
  m.edit([edit('panel',{attach:null})])
  m.edit([edit('base',{center:[100,0,0]})])
  for(let n=0;n<4;n++)walk(m,'undo')
  assert.deepEqual(geometry(m.current),geometry(first))
  assert.throws(()=>walk(m,'undo'))
  const checkGap=()=>{
    const close=m.preview([edit('base',{center:[1,0,0]}),edit('panel',{dimensions:[4,2,2]})])
    assert.equal(get(close,'panel').center[0],4+delta)
    assert.equal(close.boxes[1].min[0]-close.boxes[0].max[0],delta)
  }
  assert.deepEqual(geometry(walk(m,'redo')),geometry(far))
  checkGap()
  for(let n=0;n<3;n++)walk(m,'redo')
  for(let n=0;n<3;n++)walk(m,'undo')
  assert.deepEqual(geometry(m.current),geometry(far))
  checkGap()
})
