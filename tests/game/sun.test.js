import assert from 'node:assert/strict'
import test from 'node:test'
import {createSunMap,SUN_SIDE} from '../../engine/game/sun.js'
import {createMap} from '../../engine/game/map.js'
const wall={id:'w',center:[0,1.5,0],dimensions:[5,3,.4],opening:{width:1,height:2.2}}
function height({data},x,z){
  const i=Math.round((x-data[0])/data[2]),j=Math.round((z-data[1])/data[2])
  return data[8+j*SUN_SIDE+i]
}
test('light through a doorway tracks edits, reuses storage and respects the last accepted snapshot',()=>{
  const map=createMap([wall])
  const bake=createSunMap({span:10},{directional:{direction:[0,1,-1]}})
  const a=bake(map.current)
  assert.equal(bake(map.current),a)
  assert.ok(height(a,0,1)<0&&height(a,1,1)>1&&height(a,0,2.7)>2.7)
  assert.equal(bake(map.edit([{id:'w',set:{emission:1}}])),a)
  assert.throws(()=>map.edit([{id:'w',set:{opening:{width:12}}}]))
  assert.equal(bake(map.current),a)
  const b=bake(map.edit([{id:'w',set:{opening:{offset:1}}}]))
  assert.notEqual(a,b);assert.equal(a.data,b.data)
  assert.ok(height(b,0,1)>1&&height(b,1,1)<0)
})
test('sun from different quadrants and overhead, nearest surface, bounded settings',()=>{
  const map=createMap([{...wall,opening:null}])
  for(const x of [-1,0,1])for(const z of [-1,0,1]){
    const s=createSunMap({span:12},{directional:{direction:[x,1,z]}})(map.current)
    assert.equal(height(s,-3*x,-3*z),3)
    assert.ok(height(s,5,5)<0)
  }
  for(const d of [[0,0,0],[0,-1,1],[9,1,0]])assert.throws(()=>createSunMap({},{directional:{direction:d}}))
  assert.throws(()=>createSunMap({strength:5},{directional:{direction:[0,1,0]}}))
  assert.equal(createSunMap(),null)
})
test('partial shadow refresh exactly matches a clean build with additions, removals and changed extents',()=>{
  const slab={id:'slab',center:[0,-.2,0],dimensions:[14,.4,14]}
  const roof={id:'roof',center:[0,4,.1],dimensions:[3,.1,3]}
  const map=createMap([wall,slab,roof])
  for(const direction of [[0,1,0],[.23,.26,-1],[1,.8,0],[0,1,-1]]){
    const create=()=>createSunMap({span:20},{directional:{direction}})
    const bake=create()
    const buffer=bake(map.current).data
    for(let i=0;i<24;i++){
      const changes=[{id:'w',set:{opening:{width:i%3===0?5:1+i/20,height:2+i%2}}}]
      if(i%5===1)changes.push({id:'roof',set:{center:[i/6,4,.1],solid:i%2===0}})
      if(i%3===2)changes.push({id:'slab',set:{tint:[.5,.4,.3]}})
      const next=map.edit(changes)
      const result=bake(next).data
      assert.equal(result,buffer)
      assert.ok(Buffer.from(result.buffer).equals(Buffer.from(create()(next).data.buffer)))
    }
  }
})
