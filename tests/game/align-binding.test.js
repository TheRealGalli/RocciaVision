import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap} from '../../engine/game/map.js'

const deck={id:'deck',center:[10,2,-4],dimensions:[8,4,10]}
const beam={id:'beam',center:[-3,1,2],dimensions:[4,2,6]}
const cap={id:'cap',center:[-3,2,2],dimensions:[.125,.125,.125],solid:false,attach:{to:'beam',anchor:'top'}}
const gap=[.5,.25,-.75]
const plus=(a,b)=>a.map((v,k)=>v+b[k])
const minus=(a,b)=>a.map((v,k)=>v-b[k])
const element=(s,id)=>s.elements.find(o=>o.id===id)
const change=(id,set)=>({id,set})
const align=(from,to,extra={})=>({transform:{ids:[from.id],align:{from,to,bind:true},...extra}})
const bind=extra=>align({id:'beam',anchor:'topMinX'},{id:'deck',anchor:'topMaxX'},
  {quarterTurns:1,translate:gap,...extra})
const fixture=()=>createMap([cap,beam,deck])

// The first quarter-turn takes the beam's -X roof edge to its -Z edge.
// Compute both physical points from the saved centres and full dimensions.
function checkJoint(snapshot,expected=gap,prefix=''){
  const b=element(snapshot,prefix+'beam'),d=element(snapshot,'deck')
  assert.deepEqual(b.attach,{to:'deck',anchor:'topMaxX',from:'topMinZ'})
  const start=plus(b.center,[0,b.dimensions[1]/2,-b.dimensions[2]/2])
  const end=plus(d.center,[d.dimensions[0]/2,d.dimensions[1]/2,0])
  assert.deepEqual(minus(start,end),expected)
  const tip=element(snapshot,prefix+'cap')
  assert.deepEqual(tip.center,plus(b.center,[0,b.dimensions[1]/2,0]))
  assert.deepEqual(tip.attach,{to:prefix+'beam',anchor:'top'})
}

test('align.bind preserves the world gap through independent and simultaneous resizes, undo and redo',()=>{
  const map=fixture(),before=map.current,operation=bind()
  const preview=map.preview(operation)
  assert.equal(map.current,before)
  checkJoint(preview)
  const placed=map.edit(operation)
  assert.deepEqual(preview.elements,placed.elements)
  assert.deepEqual(element(placed,'beam').center,[14.5,3.25,-2.75])
  assert.ok(Object.isFrozen(element(placed,'beam').attach))
  checkJoint(placed)
  const resized=map.edit([change('beam',{dimensions:[8,4,6]})])
  checkJoint(resized)
  assert.deepEqual(element(resized,'beam').center,[14.5,2.25,-1.75])
  const widened=map.edit([change('deck',{dimensions:[12,6,14]})])
  checkJoint(widened)
  assert.deepEqual(element(widened,'beam').center,[16.5,3.25,-1.75])
  const both=[change('beam',{dimensions:[4,8,2]}),change('deck',{center:[1,3,7],dimensions:[2,6,8]})]
  const candidate=map.preview(both)
  checkJoint(candidate)
  const committed=map.edit(both.slice().reverse())
  assert.deepEqual(candidate.elements,committed.elements)
  assert.deepEqual(map.restore('undo',4).elements,widened.elements)
  const back=map.restore('redo',5)
  assert.deepEqual(back.elements,committed.elements)
  checkJoint(map.edit([change('beam',{dimensions:[1,2,3]})]))
})

test('an explicit centre redefines the offset against both final anchors and survives JSON reload',()=>{
  const map=fixture()
  map.edit(bind())
  const changes=[
    change('beam',{center:[4,7,-5],dimensions:[2,6,8]}),
    change('deck',{center:[0,1,-1],dimensions:[12,2,6]})
  ]
  const placed=map.edit(changes)
  // Source [4,10,-9] minus target [6,2,-1].
  const revised=[-2,8,-8]
  checkJoint(placed,revised)
  const reload=createMap(JSON.parse(JSON.stringify(placed.elements)))
  for(const instance of [map,reload]){
    const next=instance.edit([change('deck',{dimensions:[8,4,10]}),change('beam',{dimensions:[2,4,6]})])
    checkJoint(next,revised)
    const detached=instance.edit([change('beam',{attach:null})])
    const frozen=element(detached,'beam').center
    const independent=instance.edit([change('deck',{center:[12,0,2]}),change('beam',{dimensions:[1,2,3]})])
    assert.deepEqual(element(independent,'beam').center,frozen)
  }
})

for(const copy of [false,true])test('rotating a bound assembly '+(copy?'as a copy':'in place')+' rotates both references and their gap',()=>{
  const map=fixture(),bound=map.edit(bind())
  const prefix=copy?'new-':''
  const transform={ids:['deck'],quarterTurns:1,pivot:[0,0,0],translate:[40,0,0],
    ...(copy?{copy:{prefix}}:{})}
  const moved=map.edit({transform})
  const resized=map.edit([
    change(prefix+'deck',{dimensions:[10,6,12]}),
    change(prefix+'beam',{dimensions:[8,4,6]})
  ])
  for(const snapshot of [moved,resized]){
    const d=element(snapshot,prefix+'deck'),b=element(snapshot,prefix+'beam')
    assert.deepEqual(b.attach,{to:prefix+'deck',anchor:'topMaxZ',from:'topMaxX'})
    const source=plus(b.center,[b.dimensions[0]/2,b.dimensions[1]/2,0])
    const target=plus(d.center,[0,d.dimensions[1]/2,d.dimensions[2]/2])
    assert.deepEqual(minus(source,target),[.75,.25,.5])
    if(copy)for(const e of bound.elements)assert.equal(element(snapshot,e.id),e)
  }
})

test('binding a new copy remaps descendants but keeps the target external and the original free',()=>{
  const map=fixture(),prior=map.current
  const created=map.edit(bind({copy:{prefix:'east-'}}))
  checkJoint(created,gap,'east-')
  const resized=map.edit([change('east-beam',{dimensions:[3,4,5]}),change('deck',{dimensions:[10,8,4]})])
  checkJoint(resized,gap,'east-')
  for(const id of ['beam','cap'])assert.equal(element(resized,id),element(prior,id))
})

test('opening and stair references track changes at both ends and reject a lost source atomically',()=>{
  const lintel={id:'wall',center:[0,2,0],dimensions:[1,4,8],
    opening:{axis:'z',width:2,height:3,offset:1}}
  const stairs={id:'stairs',center:[10,2,4],dimensions:[8,4,4],
    stairs:{axis:'x',count:8,reverse:true}}
  const map=createMap([lintel,stairs])
  const bound=map.edit(align({id:'wall',anchor:'openingMin'},{id:'stairs',anchor:'stairsEnd'},{quarterTurns:1}))
  const wall=element(bound,'wall')
  assert.deepEqual(wall.attach,{to:'stairs',anchor:'stairsEnd',from:'openingMax'})
  assert.deepEqual(wall.center,[6,6,4])
  const changes=[change('wall',{dimensions:[12,6,1],opening:{width:4,offset:.5}}),
    change('stairs',{dimensions:[12,6,4],stairs:{reverse:false}})]
  const resized=map.edit(changes)
  // World top [16,5,4] minus local opening edge [2.5,-3,0].
  assert.deepEqual(element(resized,'wall').center,[13.5,8,4])
  for(const patch of [change('wall',{opening:null}),change('stairs',{stairs:null})]){
    assert.throws(()=>map.preview([patch]))
    assert.throws(()=>map.edit([patch]))
    assert.equal(map.current,resized)
    assert.equal(map.history,'undo')
  }
  const removed=map.edit([change('wall',{opening:null,attach:null}),change('stairs',{stairs:null})])
  assert.deepEqual(element(removed,'wall').center,[13.5,8,4])
  assert.deepEqual(map.restore('undo',3).elements,resized.elements)
  const inverse=createMap([lintel,stairs])
  const joined=inverse.edit(align({id:'stairs',anchor:'stairsStart'},{id:'wall',anchor:'openingTop'}))
  assert.throws(()=>inverse.edit([change('stairs',{stairs:null})]))
  assert.equal(inverse.current,joined)
})

test('only a single selected root can initiate a binding and an invalid source never publishes',()=>{
  const map=fixture(),before=map.current
  const {transform}=bind()
  for(const bad of [
    {...transform,ids:['beam','deck'],copy:{prefix:'x-'}},
    {...transform,align:{...transform.align,from:{id:'cap',anchor:'top'}}},
    {...transform,align:{...transform.align,bind:1}},
    {...transform,align:{...transform.align,bind:'true'}},
    {...transform,align:{...transform.align,to:{id:'cap'}}}
  ]){
    assert.throws(()=>map.edit({transform:bad}))
    assert.equal(map.current,before)
  }
  for(const from of ['unknown','stairsStart','openingBase',false]){
    assert.throws(()=>map.edit([change('beam',{attach:{to:'deck',anchor:'top',from}})]))
    assert.equal(map.current,before)
  }
  const loose=map.edit({transform:{...transform,align:{...transform.align,bind:false}}})
  assert.ok(!element(loose,'beam').attach)
})

test('rotating only the bound subtree changes its own edge while the fixed parent keeps its edge',()=>{
  const map=fixture()
  map.edit(bind())
  const rotated=map.edit({transform:{ids:['beam'],pivot:[14,4,-4],quarterTurns:1}})
  const resized=map.edit([change('beam',{dimensions:[10,4,8]}),change('deck',{dimensions:[6,6,6]})])
  for(const s of [rotated,resized]){
    const b=element(s,'beam'),d=element(s,'deck')
    assert.deepEqual(b.attach,{to:'deck',anchor:'topMaxX',from:'topMaxX'})
    const source=plus(b.center,[b.dimensions[0]/2,b.dimensions[1]/2,0])
    const target=plus(d.center,[d.dimensions[0]/2,d.dimensions[1]/2,0])
    assert.deepEqual(minus(source,target),[.75,.25,.5])
  }
})

test('a copy bound to its own source stays flush through repeated independent decimal edits',()=>{
  const map=createMap([beam])
  const action=align({id:'beam',anchor:'minX'},{id:'beam',anchor:'maxX'},{copy:{prefix:'next-'}})
  const before=map.edit(action)
  assert.deepEqual(element(before,'next-beam').attach,{to:'beam',anchor:'maxX',from:'minX'})
  for(let i=0;i<100;i++){
    const snapshot=map.edit([
      change('beam',{dimensions:[1.1+(i%13)*.25,2,6]}),
      change('next-beam',{dimensions:[3.7+(i%11)*.4,2,6]})
    ])
    const a=element(snapshot,'beam'),b=element(snapshot,'next-beam')
    const left=a.center[0]+a.dimensions[0]*.5,right=b.center[0]-b.dimensions[0]*.5
    assert.ok(Math.abs(left-right)<1e-12)
  }
  const reset=map.edit(['beam','next-beam'].map(id=>change(id,{dimensions:beam.dimensions})))
  assert.deepEqual(reset.elements,before.elements)
  assert.deepEqual(reset.boxes,before.boxes)
})
