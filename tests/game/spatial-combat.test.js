import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
const grid=Array.from({length:144},(_,i)=>({
  id:'tile'+i,center:[(i%2?1:-1)*(6+(i>>1)%9*.51),.6,-Math.floor(i/18)*.51],
  dimensions:[.5,1.2,.5]
}))
const closeGate=[{id:'gate',set:{opening:{offset:.8}}}]
const removeGate=[{id:'gate',remove:true}]
function scene(){
  return createWorld({
    boxes:[
      {id:41,min:[2.5,0,-5.2],max:[3.5,2,-5]},
      {id:-90000,min:[-3.5,0,-5.2],max:[-2.5,2,-5]}
    ],
    elements:[
      {id:'floor',center:[0,-.1,-4],dimensions:[40,.2,40]},
      {id:'gate',center:[0,1,-4],dimensions:[4,2,.2],opening:{width:1,height:1.75}},
      {id:'near',center:[3,1,-5.1],dimensions:[1,2,.2]},
      {id:'copy',center:[3,1,-5.1],dimensions:[1,2,.2]},
      {id:'left',center:[-3,1,-5.1],dimensions:[1,2,.2]},
      ...grid
    ],
    actors:[
      {position:[0,0,-8],scale:.01,parts:[
        {id:7,health:3,spheres:[{anchor:[0,0,50],radius:15},{anchor:[60,0,0],radius:15}]},
        {id:8,anchor:[0,0,0],radius:25}
      ]},
      {position:[3,0,-6],radius:1}
    ]
  },{deferRigs:true})
}
const ray=(x,radius=0)=>({from:[x,.9,0],to:[x,.9,-12],ignore:0,radius})
function compare(w,rays){
  // Use the ordinary box array as the reference, with identical actor poses.
  const expected=w.combat.trace(rays,w.actors,w.boxes)
  const actual=w.trace(rays)
  assert.deepEqual(actual,expected)
  return actual
}
test('metric and legacy contact priorities, compound targets, exact jamb tangencies and rounded misses',()=>{
  const w=scene()
  const probes=[ray(0),ray(0,.5),ray(0,.499),ray(3),ray(-3),ray(.6),
    {...ray(0),solidsOnly:true},{...ray(0),ignore:undefined},
    {from:[.48,1.73,0],to:[.48,1.73,-5],radius:.05},
    {from:[2.09,2.09,0],to:[2.09,2.09,-5],radius:.1},
    {from:[2.06,2.06,0],to:[2.06,2.06,-5],radius:.1}]
  const [core,tangent,gap,tie,legacy,jamb,clear,self,corner,miss,hit]=compare(w,probes)
  assert.equal(core.sphere,0)
  assert.equal(tangent.elementId,'gate')
  assert.equal(gap.target,1)
  assert.equal(tie.elementId,'copy')
  assert.equal(legacy.box,-90000)
  assert.equal(jamb.elementId,'gate')
  assert.equal(clear.type,'clear')
  assert.equal(self.target,0)
  assert.equal(corner.elementId,'gate')
  assert.equal(miss.type,'clear')
  assert.equal(hit.elementId,'gate')
  // Mutable prefix edits are live even with a cached metric suffix.
  w.boxes[0].max[2]=-3.5
  assert.equal(compare(w,probes)[3].box,41)
  w.boxes[0].max[2]=-5
  assert.deepEqual(compare(w,probes)[3],tie)
})

test('seeded sweeps through closely spaced solids retain full contact data as the tree shrinks and grows',()=>{
  const w=scene()
  let seed=431
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const batches=Array.from({length:6},()=>Array.from({length:64},(_,i)=>{
    const x=(i%2?1:-1)*(4+8*rnd()),y=rnd()*2,z=2-rnd()*8
    return {from:[x,y,z],to:[i%3?x:0,i%5?2*rnd():y,i%3?-z-4:z],
      radius:[0,.004,.005,.05,.3][i%5],solidsOnly:i%2===0}
  }))
  const sample=()=>batches.flatMap(rays=>compare(w,rays))
  const initial=sample()
  assert.ok(initial.filter(e=>e.elementId?.startsWith('tile')).length>80)
  w.editElements(grid.slice(0,70).map(({id})=>({id,remove:true})))
  const reduced=sample()
  assert.notDeepEqual(reduced,initial)
  w.editElements(grid.slice(70).map(({id})=>({id,remove:true})))
  assert.ok(w.map.boxes.length<32)
  assert.ok(sample().every(e=>!e.elementId?.startsWith('tile')))
  w.restoreElements('undo',w.map.version)
  assert.deepEqual(sample(),reduced)
  w.restoreElements('redo',w.map.version)
  assert.ok(sample().every(e=>!e.elementId?.startsWith('tile')))
})

test('trace follows the published revision between frames without a simulation tick',()=>{
  const w=scene()
  const probes=[ray(0),ray(.6),ray(.6,.4)]
  const before=compare(w.frame(.2),probes)
  assert.equal(before[0].part,7)
  assert.equal(before[1].type,'solid')
  w.editElements(closeGate)
  assert.throws(()=>w.trace(probes,0),/stale/)
  const closed=compare(w.frame(.8),probes)
  assert.equal(closed[0].type,'solid')
  assert.equal(closed[1].sphere,1)
  assert.equal(closed[2].type,'solid')
  w.editElements(removeGate)
  const removed=compare(w,probes)
  assert.equal(removed[0].part,7)
  assert.equal(removed[2].type,'actor')
  w.restoreElements('undo',w.map.version)
  assert.deepEqual(compare(w,probes),closed)
  w.restoreElements('redo',w.map.version)
  assert.deepEqual(compare(w,probes),removed)
  assert.equal(w.clock.tick,0)
})

test('in-flight shots across edits agree with the live array fallback, including blocks and part breaks',()=>{
  const indexed=scene(),fallback=scene(), events=[]
  const shot={owner:0,origin:[0,.9,0],direction:[0,0,-1],speed:72,damage:3,radius:.08}
  for(let tick=1;tick<=50;tick++){
    for(const w of [indexed,fallback]){
      if(tick===4)w.editElements(closeGate)
      if(tick===9||tick===33)w.restoreElements('undo',w.map.version)
      if(tick===17)w.restoreElements('redo',w.map.version)
      if(tick===25)w.editElements(removeGate)
      // Publishing replaces the suffix. Break identity again each tick
      // while retaining all numeric bounds, IDs and collider order.
      if(w===fallback)w.boxes[w.boxes.length-1]={...w.map.boxes.at(-1)}
      if(tick%8===1&&tick<=33)w.combat.fire(shot)
      w.advance(dt)
    }
    assert.deepEqual(indexed.events,fallback.events)
    assert.equal(indexed.combat.count,fallback.combat.count)
    assert.deepEqual(indexed.actors[1].parts,fallback.actors[1].parts)
    assert.equal(indexed.actors[1].health,fallback.actors[1].health)
    events.push(...indexed.events)
  }
  assert.deepEqual(events.filter(e=>e.type==='block').map(e=>e.shot),[1,3,5])
  assert.deepEqual(events.filter(e=>e.type==='hit').map(e=>[e.shot,e.part]),[[2,7],[4,8]])
  assert.equal(events.filter(e=>e.type==='break').length,1)
})

test('replacing one public suffix box invalidates acceleration until the original slot returns',()=>{
  const w=scene(), probes=[ray(0),ray(0,.1)]
  const before=compare(w,probes)
  assert.equal(before[0].part,7)
  const slot=w.boxes.length-1, original=w.boxes[slot]
  w.boxes[slot]={...original,min:[-.3,.5,-2.2],max:[.3,1.3,-2]}
  for(const contact of compare(w,probes))assert.equal(contact.box,original.id)
  w.combat.fire({owner:0,origin:probes[0].from,direction:[0,0,-1]})
  w.advance(dt)
  assert.equal(w.events[0].box,original.id)
  w.boxes[slot]=original
  assert.deepEqual(compare(w,probes),before)
})
