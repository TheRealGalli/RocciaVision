import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap} from '../../engine/game/map.js'
import {expandTransform,turnXZ} from '../../engine/game/transform.js'

const origin=[0,0,0]
const door={id:'door',center:[2,1.5,-4],dimensions:[.25,3,6],
  opening:{axis:'z',offset:.5,width:2,height:2.25}}
const jamb={id:'jamb',center:[2,1,-2.5],dimensions:[.125,2,.125],
  attach:{to:'door',anchor:'openingMax'}}
const light={id:'light',center:[2.5,2,-2.25],dimensions:[.5,.25,.125],solid:false,
  lamp:{offset:[1,.5,-.25],radius:7,intensity:2,shadow:.75,color:[1,0,.5]},
  attach:{to:'jamb',anchor:'top'}}
const other={id:'other',center:[1,2,3],dimensions:[4,5,6]}
const fixture=()=>createMap([light,jamb,door,other])
const byId=(snapshot,id)=>snapshot.elements.find(e=>e.id===id)
const rotation=(quarterTurns=1)=>({ids:['door'],quarterTurns,pivot:origin})
const apply=(map,spec,dimension)=>map.edit(expandTransform(map.current.elements,spec,dimension).changes)

test('signed quarter turns map forward to right, invert exactly and canonicalize zero',()=>{
  const results=[[3,-4],[4,3],[-3,4],[-4,-3]]
  for(let n=-3;n<=3;n++){
    const [x,z]=turnXZ(3,-4,n)
    assert.deepEqual([x,z],results[(n+4)%4])
    assert.deepEqual(turnXZ(x,z,-n),[3,-4])
    assert.deepEqual(turnXZ(0,-0,n),[0,0])
  }
  assert.deepEqual(turnXZ(0,-1,1),[1,0])
  for(const args of [[NaN,0,1],[0,Infinity,1],[0,0,4],[0,0,.5]])
    assert.throws(()=>turnXZ(...args),/transform/)
})

test('rotate then translate each descendant once, including opening faces and lamp offsets',()=>{
  const map=fixture(), before=map.current, prior=structuredClone(before.elements)
  const spec=Object.freeze({
    ids:Object.freeze(['jamb','door','light']),quarterTurns:1,
    pivot:Object.freeze([3,5,-1]),translate:Object.freeze([3,.5,-2])
  })
  const {changes,turns}=expandTransform(before.elements,spec)
  assert.equal(turns,1)
  assert.deepEqual(changes.map(c=>c.id),['light','jamb','door'])
  assert.deepEqual(changes,expandTransform(before.elements,{...spec,ids:['door']}).changes)
  const after=map.preview(changes)
  assert.equal(map.current,before)
  assert.deepEqual(before.elements,prior)
  assert.equal(after.elements[3],before.elements[3])
  const transform=([x,y,z])=>[5-z,y+.5,x-6]
  for(const e of before.elements.slice(0,3)){
    const rotated=byId(after,e.id)
    assert.deepEqual(rotated.center,transform(e.center))
    assert.deepEqual(rotated.dimensions,[e.dimensions[2],e.dimensions[1],e.dimensions[0]])
  }
  assert.deepEqual(byId(after,'door').opening,{axis:'x',offset:-.5,width:2,height:2.25})
  assert.equal(byId(after,'jamb').attach.anchor,'openingMin')
  assert.deepEqual(byId(after,'light').lamp.offset,[.25,.5,1])
  assert.deepEqual(after.lamps[0],{...before.lamps[0],position:transform(before.lamps[0].position)})
  // First/last jamb indices can swap. Compare the transformed geometry.
  for(const b of before.boxes.filter(b=>b.elementId==='door')){
    const a=transform(b.min),c=transform(b.max)
    const min=[c[0],a[1],a[2]],max=[a[0],c[1],c[2]]
    assert.ok(after.boxes.some(q=>q.elementId==='door'&&
      min.every((v,k)=>v===q.min[k]&&max[k]===q.max[k])))
  }
  assert.deepEqual(map.edit(changes).elements,after.elements)
  const wider=map.edit([{id:'door',set:{opening:{width:3}}}])
  for(const name of ['jamb','light']){
    assert.equal(byId(wider,name).center[0],byId(after,name).center[0]-.5)
  }
  assert.equal(wider.lamps[0].position[0],after.lamps[0].position[0]-.5)
  assert.deepEqual(before.elements,prior)
})

test('both opening axes and signed turns preserve semantic sides and top anchors',()=>{
  for(const axis of ['x','z'])for(const n of [-3,-2,-1,1,2,3]){
    const parent={...door,dimensions:[6,3,6],opening:{...door.opening,axis}}
    const children=['openingMin','openingMax','openingTop','top','center'].map(anchor=>({
      ...jamb,id:anchor,attach:{to:'door',anchor}
    }))
    const map=createMap([parent,...children]),before=map.current
    const {changes,turns}=expandTransform(before.elements,rotation(n))
    assert.equal(turns,(n+4)%4)
    const after=map.edit(changes)
    const directedAxis=(axis==='x'?['x','z','-x','-z']:['z','-x','-z','x'])[turns]
    const flipped=directedAxis.startsWith('-')
    assert.equal(after.elements[0].opening.axis,directedAxis.at(-1))
    assert.equal(after.elements[0].opening.offset,flipped?-.5:.5)
    assert.equal(byId(after,'openingMin').attach.anchor,flipped?'openingMax':'openingMin')
    assert.equal(byId(after,'openingMax').attach.anchor,flipped?'openingMin':'openingMax')
    for(const name of ['top','openingTop','center'])assert.equal(byId(after,name).attach.anchor,name)
    assert.deepEqual(apply(map,rotation(-n)).elements,before.elements)
  }
})

test('rotating a subtree leaves an external opening unchanged and rebinds descendants',()=>{
  const map=fixture(),initial=map.current
  const next=apply(map,{...rotation(),ids:['jamb']})
  assert.equal(byId(next,'door'),byId(initial,'door'))
  assert.equal(byId(next,'jamb').attach.anchor,'openingMax')
  assert.deepEqual(next.elements[1].center,[2.5,1,2])
  const moved=map.edit([{id:'door',set:{opening:{offset:1}}}])
  for(const i of [0,1]){
    assert.equal(moved.elements[i].center[2],next.elements[i].center[2]+.5)
  }
})

test('XY translation keeps the plane, dimensions, openings and lamp offsets',()=>{
  const map=fixture(),prior=map.current
  const spec={ids:['door'],translate:[-.5,1,0]}
  const {changes,turns}=expandTransform(prior.elements,spec,2)
  assert.equal(turns,0)
  assert.deepEqual(changes,prior.elements.slice(0,3).map(({id,center:[x,y,z]})=>
    ({id,set:{center:[x-.5,y+1,z]}})))
  const moved=map.edit(changes)
  assert.deepEqual(moved.elements[0].lamp,prior.elements[0].lamp)
  assert.deepEqual(moved.elements[2].opening,prior.elements[2].opening)
  assert.throws(()=>expandTransform(prior.elements,{...spec,translate:[0,0,1]},2),/XY/)
  assert.throws(()=>expandTransform(prior.elements,rotation(),2),/XY/)
})

test('1024 forward-linked elements are selected once without recursion or input mutation',()=>{
  const source=Array.from({length:1024},(_,i)=>({
    id:'node'+i,center:[i,1,2],dimensions:[1,1,1],
    ...(i<1023?{attach:{to:'node'+(i+1)}}:{})
  }))
  const map=createMap(source)
  const {changes}=expandTransform(map.current.elements,{...rotation(),ids:['node1','node1023','node1022']})
  assert.equal(changes.length,1024)
  const after=map.edit(changes)
  for(let i=0;i<1024;i++){
    assert.deepEqual(after.elements[i].center,[-2,1,i])
    assert.deepEqual(source[i].center,[i,1,2])
  }
})

test('1000 repeated turns around an off-origin pivot preserve the original solids and light',()=>{
  const map=fixture(),before=map.current
  for(let i=0;i<1000;i++)apply(map,{...rotation(),pivot:[3.5,-6,5.25]})
  assert.deepEqual(map.current.elements,before.elements)
  assert.deepEqual(map.current.boxes,before.boxes)
  assert.deepEqual(map.current.lamps,before.lamps)
})

test('malformed transforms are rejected before producing map edits',()=>{
  const list=fixture().current.elements,valid=rotation()
  for(const spec of [null,[],{},true,{...valid,extra:1},{...valid,ids:null},{...valid,ids:[]},
    {...valid,ids:['door','door']},{...valid,ids:['missing']},{...valid,ids:[null]},
    {...valid,ids:Array(1025).fill('door')},{ids:['door']},{ids:['door'],quarterTurns:1},
    {ids:['door'],translate:[0,-0,0]},...[-4,4,NaN,null,1.5,Infinity,'1'].map(quarterTurns=>({...valid,quarterTurns})),
    ...[null,1,[3,4],[0,,0],[1,2,3,4],[1,null,3],['1',0,2],[Infinity,0,0],[0,0,NaN]]
      .flatMap(bad=>[{...valid,pivot:bad},{...valid,translate:bad}])]){
    assert.throws(()=>expandTransform(list,spec),/transform/)
  }
  assert.throws(()=>expandTransform(list,valid,4),/dimension/)
  assert.throws(()=>expandTransform([...list,...list],valid),/duplicate/)
  assert.throws(()=>expandTransform(Array(1025),valid),/1024/)
  assert.throws(()=>expandTransform(list,{...rotation(2),pivot:[Number.MAX_VALUE,0,0]}),/finite/)
})

test('decimal pivots stay fixed and preserve submillimetre offsets after 1000 rotations',()=>{
  const pivot=[.1,.02,-.8]
  const map=createMap([{...other,id:'pivot',center:pivot},{...other,center:[-.333,.015,35.002]}])
  const spec={ids:['pivot','other'],quarterTurns:1,pivot}
  const before=map.current
  for(let i=0;i<1000;i++)apply(map,spec)
  assert.deepEqual(map.current.elements[0].center,pivot)
  const p=map.current.elements[1].center
  assert.ok(Math.hypot(...p.map((x,k)=>x-before.elements[1].center[k]))<1e-12)
})
