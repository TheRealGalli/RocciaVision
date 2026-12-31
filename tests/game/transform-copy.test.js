import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap} from '../../engine/game/map.js'
import {expandTransform,inspectGroup} from '../../engine/game/transform.js'

const floor={id:'floor',center:[0,-.1,0],dimensions:[16,.2,16]}
const door={id:'door',center:[2,1.5,-4],dimensions:[.25,3,6],
  opening:{axis:'z',offset:.5,width:2,height:2.25},attach:{to:'floor',anchor:'top'}}
const flight={id:'steps',center:[2,1,-2.5],dimensions:[.5,2,4],
  stairs:{axis:'z',count:8},attach:{to:'door',anchor:'openingMax'}}
const sign={id:'sign',center:[2.5,2,-.25],dimensions:[.5,.25,.125],solid:false,
  emission:.8,coverage:1.75,size:4,tint:[.5,.25,1],
  lamp:{offset:[1,.5,-.25],radius:7,intensity:2,shadow:.75,color:[1,0,.5]},
  attach:{to:'steps',anchor:'stairsEnd'}}
const fixture=()=>createMap([sign,flight,door,floor])
const spec={ids:['steps','door'],quarterTurns:1,pivot:[3,0,-1],translate:[3,.5,-2],
  copy:{prefix:'east-'},requireClear:true}
const byId=(s,id)=>s.elements.find(e=>e.id===id)

test('copy emits complete additions in authored order and detaches only the external parent',()=>{
  const map=fixture(),before=map.current,prior=structuredClone(before.elements),input=structuredClone(spec)
  const expanded=expandTransform(before.elements,input)
  const {changes,sourceIds}=expanded
  assert.deepEqual(expanded.copy,{prefix:'east-',lamps:true})
  assert.equal(expanded.turns,0)
  assert.deepEqual(sourceIds,['sign','steps','door'])
  assert.deepEqual(changes.map(c=>c.id),['east-sign','east-steps','east-door'])
  assert.deepEqual(changes,expandTransform(before.elements,{...spec,ids:['door']}).changes)
  for(const entry of changes){
    assert.deepEqual(Object.keys(entry).sort(),['add','id'])
    assert.ok(!Object.hasOwn(entry.add,'id'))
  }
  const after=map.preview(changes)
  assert.equal(map.current,before)
  assert.deepEqual(input,spec)
  assert.deepEqual(before.elements,prior)
  for(const original of before.elements)assert.equal(byId(after,original.id),original)
  for(const id of sourceIds){
    const original=byId(before,id),copy=byId(after,'east-'+id)
    const [x,y,z]=original.center
    assert.deepEqual(copy.center,[5-z,y+.5,x-6])
    assert.deepEqual(copy.dimensions,[...original.dimensions].reverse())
    for(const field of ['solid','emission','tint','coverage','size'])assert.deepEqual(copy[field],original[field])
  }
  const parent=byId(after,'east-door'),steps=byId(after,'east-steps'),child=byId(after,'east-sign')
  assert.ok(!Object.hasOwn(parent,'attach'))
  assert.deepEqual(parent.opening,{axis:'x',width:2,height:2.25,offset:-.5})
  assert.deepEqual(steps.attach,{to:'east-door',anchor:'openingMin'})
  assert.deepEqual(steps.stairs,{axis:'x',count:8,reverse:true})
  assert.deepEqual(child.attach,{to:'east-steps',anchor:'stairsEnd'})
  assert.deepEqual(child.lamp,{...sign.lamp,offset:[.25,.5,1]})
  assert.equal(after.lamps.length,2)
  assert.deepEqual(map.edit(changes).elements,after.elements)
  const wider=map.edit([{id:'east-door',set:{opening:{width:3}}}])
  for(const id of ['east-steps','east-sign'])assert.equal(byId(wider,id).center[0],byId(after,id).center[0]-.5)
  const reversed=map.edit([{id:'east-steps',set:{stairs:{reverse:false}}}])
  assert.equal(byId(reversed,'east-sign').center[0],byId(wider,'east-sign').center[0]+4)
  const raised=map.edit([{id:'floor',set:{center:[0,.9,0]}}])
  for(const id of sourceIds){
    assert.equal(byId(raised,id).center[1],byId(before,id).center[1]+1)
    assert.equal(byId(raised,'east-'+id),byId(reversed,'east-'+id))
  }
})

test('lamps false removes only the copied light on translations and rotations',()=>{
  for(const movement of [{translate:[8,1,0]},{quarterTurns:-1,pivot:[0,0,0]}]){
    const map=fixture(),before=map.current
    const action={ids:['sign'],...movement,copy:{prefix:'other-',lamps:false}}
    const expanded=expandTransform(before.elements,action)
    assert.deepEqual(expanded.copy,action.copy)
    assert.ok(!Object.hasOwn(expanded.changes[0].add,'lamp'))
    const after=map.edit(expanded.changes),item=byId(after,'other-sign')
    assert.ok(!Object.hasOwn(item,'lamp')&&!Object.hasOwn(item,'attach'))
    assert.deepEqual(after.lamps,before.lamps)
    assert.equal(item.emission,sign.emission)
    assert.deepEqual(item.tint,sign.tint)
    assert.equal(item.solid,false)
  }
})

test('a pure XY copy preserves normalized fields, remaps links and enforces plane constraints',()=>{
  const map=createMap([sign,{...flight,stairs:{count:4}},door,floor],{dimension:2})
  const action={ids:['door'],translate:[10,-1,0],copy:{prefix:'b-'}}
  const {changes}=expandTransform(map.current.elements,action,2)
  const before=map.current,after=map.edit(changes)
  for(const item of before.elements.slice(0,3)){
    const {id,attach,center:[x,y,z],...fields}=item
    const expected={...fields,id:'b-'+id,center:[x+10,y-1,z]}
    if(attach.to!=='floor')expected.attach={...attach,to:'b-'+attach.to}
    assert.deepEqual(byId(after,expected.id),expected)
  }
  assert.throws(()=>expandTransform(before.elements,spec,2),/XY/)
  assert.throws(()=>expandTransform(before.elements,{...action,translate:[1,1,1]},2),/XY/)
})

test('copy checks the new solids against the source and obstacles and reports the old envelope',()=>{
  const map=createMap([{id:'block',center:[0,0,0],dimensions:[4,2,4]},
    {id:'trim',solid:false,center:[0,2,0],dimensions:[1,2,1],attach:{to:'block'}}])
  const prior=map.current,legacy=[{id:89,min:[2,-1,-1],max:[3,1,1]}]
  const before=inspectGroup(prior,['block'])
  for(const dx of [1,5,8]){
    const request={ids:['block'],translate:[dx,0,0],copy:{prefix:'c-'},requireClear:true}
    const {changes,sourceIds}=expandTransform(prior.elements,request)
    const next=map.preview(changes),ids=changes.map(c=>c.id)
    const group=inspectGroup(next,ids,legacy,prior,true,sourceIds)
    assert.deepEqual(group.previousBounds,before.bounds)
    assert.deepEqual(group.ids,['c-block','c-trim'])
    assert.deepEqual(group.bounds.center,[dx,1,0])
    assert.equal(group.count,2)
    assert.equal(group.solidCount,1)
    assert.equal(group.required,true)
    assert.equal(group.clear,dx!==1)
    assert.equal(group.overlapCount,dx===1?2:0)
    if(dx===1){
      assert.deepEqual(group.overlaps.map(b=>b.otherElementId),['block',null])
      assert.ok(group.overlaps.every(b=>b.elementId==='c-block'))
    }
    assert.equal(map.current,prior)
  }
})

test('copy rejects invalid prefixes, collisions with descendants and unsupported options before edits',()=>{
  const map=fixture(),before=map.current
  for(const copy of [undefined,null,true,'a',[],{}, {prefix:''},{prefix:1},{prefix:'-a'},{prefix:'a/'},
    {prefix:'x'.repeat(60)},{prefix:'a',lamps:0},{prefix:'a',lamps:null},{prefix:'a',extra:true}]){
    assert.throws(()=>expandTransform(before.elements,{...spec,copy}),/transform/)
  }
  for(const id of ['east-sign','east-door']){
    assert.throws(()=>expandTransform([...before.elements,{...floor,id}],spec),/duplicate/)
  }
  assert.throws(()=>expandTransform(before.elements,{ids:['door'],copy:{prefix:'e'}}),/nonzero/)
  assert.equal(map.current,before)
  const ordinary=expandTransform(before.elements,{ids:['sign'],translate:[1,2,3]})
  assert.deepEqual(ordinary,{changes:[{id:'sign',set:{center:[3.5,4,2.75]}}],turns:0})
})

test('copy preflights the total with descendants and accepts exactly 1024 elements without recursion',()=>{
  const source=Array.from({length:512},(_,i)=>({id:'s'+i,center:[i,0,0],dimensions:[1,1,1],
    ...(i<511?{attach:{to:'s'+(i+1)}}:{})}))
  const map=createMap(source),action={ids:['s511','s0'],translate:[0,3,0],copy:{prefix:'t-'}}
  assert.throws(()=>expandTransform([...map.current.elements,floor],action),/1024/)
  const {changes,sourceIds}=expandTransform(map.current.elements,action)
  assert.equal(changes.length,512)
  assert.deepEqual(sourceIds,source.map(q=>q.id))
  const result=map.edit(changes)
  assert.equal(result.elements.length,1024)
  assert.deepEqual(byId(result,'t-s0').attach,{to:'t-s1',anchor:'center'})
  assert.deepEqual(byId(result,'t-s511').center,[511,3,0])
})
