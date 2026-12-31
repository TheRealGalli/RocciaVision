import assert from 'node:assert/strict'
import test from 'node:test'
import {createMap} from '../../engine/game/map.js'
import {revise} from '../../engine/game/map-check.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const wall={id:'door',center:[0,1.5,-4],dimensions:[6,3,.2],opening:{width:2,height:2.1}}
const pillar={id:'jamb',center:[1.25,1,-3.85],dimensions:[.2,2,.1],attach:{to:'door',anchor:'openingMax'}}
const lamp={id:'light',center:[1.25,1,-3.78],dimensions:[.04,1,.02],solid:false,attach:{to:'jamb'}}
const floor={id:'floor',center:[0,-.1,0],dimensions:[10,.2,20]}
const elements=[lamp,pillar,wall,floor]
const move=(id,set)=>({id,set})
const width=w=>move('door',{opening:{width:w}})
test('an opening moves linked light, contacts and nested geometry, preserving unrelated references',()=>{
  const w=createWorld({elements}),prior=w.map
  const result=dispatch(w,{op:'edit',expectedVersion:0,changes:[width(4)]})
  assert.equal(result.changedCount,3)
  assert.deepEqual(result.changed.map(o=>o.id),['light','jamb','door'])
  assert.deepEqual(w.map.elements[0].center,[2.25,1,-3.78])
  assert.equal(w.map.instances[0].position[0],2.25)
  assert.equal(w.map.boxes[0].min[0],2.15)
  assert.equal(w.map.boxes[0].id,prior.boxes[0].id)
  assert.equal(w.map.instances[0].rig,prior.instances[0].rig)
  assert.equal(w.map.instances[1].rig,prior.instances[1].rig)
  assert.equal(w.map.boxes.at(-1),prior.boxes.at(-1))
  assert.equal(w.map.instances.at(-1),prior.instances.at(-1))
  assert.equal(w.map.elements.at(-1),prior.elements.at(-1))
  assert.equal(prior.elements[0].center[0],1.25)
})
test('absolute child edit rebinds against the final parent independent of edit order',()=>{
  const changes=[width(4),move('light',{center:[1.9,1,-3.9]})]
  const results=[changes,changes.slice().reverse()].map(group=>{
    const a=createMap(elements)
    assert.equal(a.edit(group).elements[0].center[0],1.9)
    return a.edit([width(2)]).elements[0].center
  })
  assert.deepEqual(results[0],results[1])
  assert.ok(Math.abs(results[0][0]-.9)<1e-8)
  const m=createMap(elements)
  m.edit([width(4),move('light',{size:3})])
  assert.equal(m.current.elements[0].size,3)
  assert.equal(m.current.elements[0].center[0],2.25)
})
test('deleted anchors, cycles, unknown parent or indirect actor overlap roll back the whole group',()=>{
  const w=createWorld({elements,player:{position:[0,0,-2]}})
  const prior=w.map
  for(const group of [
    [move('door',{attach:{to:'light'}})],
    [width(4),move('jamb',{attach:{to:'absent'}})],
    [move('door',{opening:null})],
    [move('light',{attach:{to:'door',anchor:'bad'}})],
    [move('door',{center:[-1.25,1.5,-2.15]})]
  ]){
    assert.throws(()=>w.editElements(group,0))
    assert.equal(w.map,prior)
  }
  w.editElements([move('door',{opening:null}),move('jamb',{attach:null})],0)
  assert.equal(w.map.elements[1].attach,undefined)
  assert.equal(w.map.version,1)
})
test('Z openings and top anchors resolve in world metres and survive JSON round trips',()=>{
  const door={...wall,dimensions:[.2,3,6],opening:{...wall.opening,axis:'z'}}
  const cap={...lamp,id:'cap',attach:{to:'door',anchor:'openingTop'}}
  const lid={...lamp,id:'lid',attach:{to:'door',anchor:'top'}}
  const scene={elements:[pillar,cap,lid,door,floor]}
  const changes=[move('door',{center:[1,2,-4],dimensions:[.2,4,6],opening:{offset:.5,width:3,height:2.6}})]
  const r=revise({scene,changes})
  const [a,b,c]=r.scene.elements
  assert.deepEqual(a.center,[2.25,1,-2.85])
  assert.deepEqual(b.center,[2.25,1.5,-3.28])
  assert.deepEqual(c.center,[2.25,2,-3.78])
  assert.equal(r.scene.elements.at(-1),floor)
  const again=revise({...JSON.parse(JSON.stringify(r)),changes:[width(1)]})
  assert.equal(again.scene.elements[0].center[2],-3.85)
})
test('two thousand aperture changes restore the original positions without drift',()=>{
  const map=createMap(elements)
  for(let i=0;i<2000;i++)map.edit([width(.6+(i%103)*.03)])
  map.edit([width(2)])
  assert.deepEqual(map.current.elements[0].center,lamp.center)
  assert.deepEqual(map.current.elements[1].center,pillar.center)
})
test('a linked solid can block an edit even when the parent is clear',()=>{
  const front={...pillar,center:[1.25,1,-3]}
  const w=createWorld({elements:[front,wall],player:{position:[1.25,0,-2]}})
  const before=w.map
  assert.throws(()=>w.editElements([move('door',{center:[0,1.5,-3]})]),/jamb intersects/)
  assert.equal(w.map,before)
  w.editElements([move('door',{center:[0,1.5,-3]}),move('jamb',{attach:null})])
  assert.equal(w.map.elements[0].center[2],-3)
})
