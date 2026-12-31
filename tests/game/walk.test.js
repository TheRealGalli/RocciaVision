import test from 'node:test'
import assert from 'node:assert/strict'
import {createMotor} from '../../engine/game/movement.js'
import {createMap} from '../../engine/game/map.js'
import {walkRoute} from '../../engine/game/walk.js'

const floor={id:1,min:[-100,-1,-100],max:[100,0,100]}
const path={id:'pass',points:[[0,0,2],[0,0,-2]]}
function doorway(width=.64,height=1.8,axis='x'){
  return [floor,...createMap([{id:'door',center:[0,1.5,0],
    dimensions:axis==='x'?[6,3,.2]:[.2,3,6],opening:{width,height,axis}}]).current.boxes]
}
function passed(result,point){
  assert.ok(result.pass,JSON.stringify(result))
  assert.equal(result.reason,'ok')
  assert.ok(result.position.every((x,k)=>Math.abs(x-point[k])<=1e-6))
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result)
}

test('exact size is walkable on either axis and in both directions',()=>{
  for(const axis of ['x','z'])for(const sign of [-1,1])for(const hz of [30,60,120,240]){
    const points=path.points.map(([x,y,z])=>axis==='x'?[x,y,z*sign]:[z*sign,y,x])
    const route={...path,points},options={dt:1/hz}
    passed(walkRoute(route,doorway(.64,1.8,axis),options),points[1])
    for(const boxes of [doorway(.639,1.8,axis),doorway(.64,1.799,axis)]){
      const report=walkRoute(route,boxes,options)
      assert.equal(report.reason,'blocked')
      assert.equal(report.elementId,'door')
      assert.ok(boxes.some(b=>b.id===report.box))
    }
  }
})

test('crouch at entry, start clearance and a custom actor profile',()=>{
  const boxes=doorway(.65,1.05)
  passed(walkRoute({...path,crouch:true},boxes),path.points[1])
  const inside={...path,points:[[0,0,0],path.points[1]]}
  const bad=walkRoute(inside,boxes)
  assert.equal(bad.reason,'start-blocked')
  assert.equal(bad.ticks,0)
  assert.deepEqual(bad.position,inside.points[0])
  assert.equal(bad.elementId,'door')
  passed(walkRoute({...inside,crouch:true},boxes),path.points[1])
  assert.equal(walkRoute({...path,crouch:true},doorway(1,1.049)).reason,'blocked')
  const live=createMotor({height:1,radius:.325,position:[0,0,4]})
  live.step(1/120,{dash:true,z:1},boxes)
  const before=JSON.stringify(live)
  assert.ok(Object.isFrozen(live.profile))
  passed(walkRoute(path,boxes,{motor:live.profile}),path.points[1])
  assert.equal(JSON.stringify(live),before)
})

test('XY ascent and descent honour step height, endpoint height and headroom',()=>{
  const stair={id:2,min:[1,0],max:[4,.35]}
  const route={id:'stairs',points:[[0,0,8],[2,.35,8],[5,0,8]]}
  const opt={dimension:2}
  passed(walkRoute(route,[floor,stair],opt),route.points[2])
  assert.equal(walkRoute(route,[floor,stair],{...opt,motor:{stepHeight:.349}}).reason,'blocked')
  assert.equal(walkRoute(route,[floor,stair,{min:[0,2],max:[3,3]}],opt).reason,'blocked')
  const wrong=walkRoute({...route,points:[...route.points.slice(0,2),[5,.001,8]]},[floor,stair],opt)
  assert.equal(wrong.reason,'height')
  assert.equal(wrong.segment,1)
  assert.equal(walkRoute(route,[floor],opt).reason,'height')
})

test('a corner cannot be bypassed by sliding, but an explicit detour works',()=>{
  const obstacle={id:9,elementId:'wall',min:[-.1,0,-.8],max:[.1,3,.8]}
  const points=[[-2,0,-2],[2,0,2]]
  const r=walkRoute({id:'cut',points},[floor,obstacle])
  assert.equal(r.reason,'blocked')
  assert.equal(r.box,9)
  assert.equal(r.elementId,'wall')
  assert.ok(r.position[0]<0)
  passed(walkRoute({id:'turn',points:[points[0],[-2,0,2],points[1],[-2,0,2],points[0]]},
    [floor,obstacle]),points[0])
})

test('gaps, loss of ground between ticks, and explicit tick budget',()=>{
  const route={id:'gap',points:[[-2,0,0],[2,0,0]]}
  const tiles=half=>[{min:[-10,-1,-5],max:[-half,0,5]},{min:[half,-1,-5],max:[10,0,5]}]
  assert.equal(walkRoute(route,[]).reason,'unsupported')
  for(const dt of [1/30,1/120]){
    const gap=walkRoute(route,tiles(.3201),{dt})
    assert.equal(gap.reason,'unsupported')
    assert.ok(gap.position[0]>.0001,'the tick itself ended on solid ground')
    passed(walkRoute(route,tiles(.3199),{dt}),route.points[1])
  }
  const exact=walkRoute(route,[floor])
  assert.deepEqual(walkRoute(route,[floor],{maxTicks:exact.ticks}),exact)
  const short=walkRoute(route,[floor],{maxTicks:exact.ticks-1})
  assert.equal(short.reason,'timeout')
  assert.equal(short.ticks,exact.ticks-1)
  assert.equal(walkRoute(route,[floor],{motor:{maxSpeed:0}}).reason,'stalled')
})

test('bad inputs fail before walking and route checks are repeatable',()=>{
  const boxes=doorway(),copy=structuredClone({path,boxes})
  const first=walkRoute(path,boxes)
  assert.deepEqual(first,walkRoute(path,boxes))
  assert.deepEqual({path,boxes},copy)
  for(const args of [
    [{...path,id:''},boxes],[{...path,crouch:'yes'},boxes],
    [{...path,points:[[0,0,0]]},boxes],[{...path,points:Array(33).fill([0,0,0])},boxes],
    [{...path,points:[[0,0,0],[1,NaN,0]]},boxes],[path,boxes,{dimension:2}],
    [path,[{min:[3,0,0],max:[0,0,0]}]],[path,boxes,{dt:0}],[path,boxes,{maxTicks:1.5}]
  ])assert.throws(()=>walkRoute(...args))
})

test('1,000 adjacent tiles match a single floor and preserve the original obstacle index',()=>{
  const tiles=Array.from({length:1000},(_,i)=>({min:[i/10,-1,-1],max:[(i+1)/10,0,1]}))
  const route={id:'hall',points:[[1,0,0],[99,0,0]]}
  const sill={min:[98.5,0,-1],max:[98.51,.351,1],elementId:'sill'}
  for(const dimension of [2,3]){
    const options={dimension}
    const clear=walkRoute(route,tiles,options)
    passed(clear,route.points[1])
    assert.deepEqual(clear,walkRoute(route,[floor],options))
    const blocked=walkRoute(route,[...tiles,sill,{...sill,id:9,elementId:'second'}],options)
    assert.equal(blocked.reason,'blocked')
    assert.equal(blocked.box,1000)
    assert.equal(blocked.elementId,'sill')
    assert.deepEqual(blocked,walkRoute(route,[floor,{...sill,id:1000}],options))
    assert.ok(tiles.every(t=>!Object.hasOwn(t,'id')))
  }
})

test('broad phase covers long ticks, between-tick voids and a change of heading',()=>{
  const unused=Array.from({length:32},(_,i)=>({min:[200+i,-1,0],max:[201+i,0,3]}))
  const route={id:'turn',points:[[0,0,0],[20,0,0],[20,0,-20],[0,0,0]]}
  const options={dt:1/30,motor:{maxSpeed:600,acceleration:40000}}
  const wall={id:77,min:[18,0,-14.02],max:[21,3,-14]}
  const gap=[{min:[-10,-1,-30],max:[12,0,1]},{min:[12.641,-1,-30],max:[24,0,1]}]
  for(const [boxes,reason] of [[[floor],'ok'],[[floor,wall],'blocked'],[gap,'unsupported']]){
    const full=walkRoute(route,boxes,options)
    assert.equal(full.reason,reason)
    assert.deepEqual(walkRoute(route,[...unused,...boxes],options),full)
  }
})
