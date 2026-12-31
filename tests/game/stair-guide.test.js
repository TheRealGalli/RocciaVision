import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {walkRoute,walkBatches} from '../../engine/game/walk.js'
import {dispatch} from '../../engine/game/commands.js'

const ai={style:'pressure',spacing:.7,sight:180}
const dt=1/120
const state=w=>dispatch(w,{op:'state',navigation:true})
function scene(length=3.84,count=12,rise=2.4){
  return {
    elements:[
      {id:'flight',center:[length/2,rise/2,0],dimensions:[length,rise,3],stairs:{count}},
      {id:'floor',center:[-3,-.1,0],dimensions:[6,.2,3]},
      {id:'top',center:[length+3,rise-.1,0],dimensions:[6,.2,3]}
    ],
    player:{position:[length+1,rise,0],health:1e6},
    actors:[{position:[-1,0,0],ai}]
  }
}

test('cached checks are shared by equal motors, invalidated on a real revision and exposed only for the last tick',()=>{
  const config=scene()
  config.actors.push({position:[-1,0,1],ai},{position:[-1,0,-1],ai,motor:{radius:.4}})
  const w=createWorld(config)
  assert.equal(state(w).navigation,null)
  w.advance(dt)
  const first=state(w)
  assert.equal(first.navigation.profiles,2)
  assert.equal(first.navigation.checks,1)
  assert.equal(first.navigation.following,2)
  assert.equal(first.navigation.pending,1)
  assert.equal(first.navigation.blocked,0)
  assert.deepEqual(first.actors.map(o=>o.stairs),['flight','flight',null])
  first.navigation.checks=400
  w.advance(dt)
  assert.equal(state(w).navigation.checks,2)
  assert.equal(state(w).navigation.following,3)
  const changes=[{id:'flight',set:{stairs:{count:6}}}]
  w.previewElements(changes,0)
  assert.throws(()=>w.editElements(changes,0,[{id:'up',stairs:'flight'}]),/blocked/)
  w.advance(dt)
  assert.equal(w.navigation.checks,2)
  w.editElements(changes,0)
  assert.equal(state(w).navigation,null)
  w.advance(dt)
  assert.equal(w.navigation.blocked,3)
  assert.equal(w.navigation.following,0)
  w.restoreElements('undo',1)
  w.advance(2*dt)
  assert.equal(w.navigation.checks,4)
  assert.equal(w.navigation.following,3)
  w.editElements([{id:'flight',remove:true}],2)
  w.advance(dt)
  assert.equal(w.navigation.flights,0)
  assert.ok(state(w).actors.every(a=>a.stairs===null))
})

test('in-place legacy edits and temporary public box additions invalidate cached clearance',()=>{
  const gate={id:75,min:[1.5,0,8],max:[1.6,1.76,9]}
  const w=createWorld({...scene(),boxes:[gate]})
  function check(following){
    w.advance(dt)
    assert.equal(w.navigation.following,following)
    assert.equal(w.actors[1].input.visible,true)
  }
  check(1)
  gate.min[2]=-1
  check(0)
  gate.min[2]=8
  check(1)
  w.boxes.push({id:82,min:[1.5,0,-1],max:[1.6,1.76,1]})
  check(0)
  w.boxes.pop()
  check(1)
  assert.equal(w.navigation.checks,5)
})

test('only one audit slice runs per tick and an edit cancels a stale result even across undo',()=>{
  const config=scene(120,64,12.8)
  const w=createWorld(config)
  w.advance(dt)
  assert.equal(w.navigation.pending,1)
  assert.equal(w.navigation.slices,1)
  const changes=[{id:'fence',add:{center:[60,3.55,0],dimensions:[.1,7.1,3]}}]
  assert.equal(w.previewElements(changes,0,[{id:'up',stairs:'flight'}]).pass,false)
  w.editElements(changes,0)
  let previous=w.navigation.slices
  for(let i=0;i<80;i++){
    w.advance(dt)
    assert.ok(w.navigation.slices-previous<=1)
    previous=w.navigation.slices
    assert.equal(w.navigation.following,0)
    assert.equal(w.actors[1].motor.position[0],-1)
  }
  assert.equal(w.navigation.checks,2)
  assert.equal(w.navigation.blocked,1)
  w.restoreElements('undo',1)
  for(let i=0;i<80&&!w.navigation.following;i++)w.advance(dt)
  assert.equal(w.navigation.checks,3)
  assert.equal(w.navigation.following,1)
  assert.ok(w.actors[1].motor.position[0]>-1)
})

test('a moving target on the treads can stop and resume pursuit across the landing seam',()=>{
  for(const dimension of [2,3])for(const dir of [1,-1]){
    const config=scene()
    config.player.position=[1.46,1.2,0]
    config.actors[0].position=dir<0?[5,2.4,0]:[-.48,0,0]
    const w=createWorld({...config,dimension,bodyContacts:true}),a=w.actors[1]
    for(let i=0;i<360;i++){
      w.advance(dt,()=>({x:i>=180&&i<235?dir:0}))
      assert.ok(a.motor.grounded&&!a.motor.jumped&&!a.motor.stuck)
      if(i===0)assert.equal(a.input.stairs,'flight')
      if(i===179){
        assert.equal(a.input.stairs,'flight')
        assert.ok(Math.abs((w.player.center[0]-a.center[0])*dir-.7)<.005)
      }
    }
    assert.ok(dir>0?a.center[0]>3.84:a.center[0]<-.32)
    assert.ok(Math.abs(a.center[1]-w.player.center[1])<1e-8)
  }
})

test('two side-by-side pursuers merge on the approach and clear the landing in either ID order',()=>{
  for(const dir of [1,-1]){
    const config=scene()
    config.player.position=[8,2.4,0]
    config.actors=[dir,-dir].map(d=>({ai,position:[-5,0,.6*d]}))
    const w=createWorld({...config,bodyContacts:true}),[a,b]=w.actors.slice(1)
    for(let i=0;i<360;i++){
      w.advance(dt)
      assert.ok(a.motor.grounded&&b.motor.grounded)
      assert.ok([0,2].some(k=>Math.abs(a.center[k]-b.center[k])>=.64-1e-8)||
                Math.abs(a.center[1]-b.center[1])>=1.8-1e-8)
      if(a.center[0]>4.2&&b.center[0]>4.2)break
    }
    assert.ok(a.center[0]>4.2&&b.center[0]>4.2)
    assert.equal(w.navigation.checks,1)
    assert.equal(w.contacts.limited,0)
  }
})

test('resumable walks agree with synchronous probes on eight rapid climbs, upper obstructions and drops',()=>{
  const route={id:'cross',points:[[-1,0,0],[3,2.4,0]]}
  const floor={min:[-3,-.1,-1],max:[0,0,1]}
  const steps=Array.from({length:8},(_,i)=>({min:[i*.25,0,-1],max:[(i+1)*.25,(i+1)*.3,1]}))
  const landing={min:[2,2,-1],max:[6,2.4,1]}
  const extras=Array.from({length:80},(_,i)=>({min:[-3,6+i,-1],max:[8,6.1+i,1]}))
  for(const ceiling of [[],[{min:[1.7,4.1,-1],max:[1.8,5,1]}]])for(const top of [[landing],[]]){
    const boxes=[floor,...steps,...top,...ceiling]
    for(const points of [route.points,route.points.slice().reverse()]){
      const spec={...route,points}
      const options={motor:{stepHeight:.3,maxSpeed:40,acceleration:10000},dt:1/30}
      const reference=walkRoute(spec,boxes,options)
      const it=walkBatches(spec,[...boxes,...extras],options,1)
      let result=it.next()
      while(!result.done)result=it.next()
      assert.deepEqual(result.value,reference)
    }
  }
})
