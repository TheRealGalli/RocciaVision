import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrain,createSightBounds} from '../../engine/game/brain.js'

const {PI,cos,sin}=Math
const dt=1/120
const me={id:1,center:[0,.9,0],height:1.8,radius:.32,health:1}
const sphere=(x=0,y=.9,z=-8,radius=.1)=>({center:[x,y,z],radius})
function compound(n){
  return {...me,id:2,center:[0,.9,-8],parts:Array.from({length:n},(_,i)=>({
    id:n-i,spheres:Array.from({length:64},()=>sphere())}))}
}
function check(target,measure,ai={},boxes=[]){
  const options={aimParts:true,range:4,turnRate:24,...ai}
  const args=[dt,me,target,boxes,[],undefined,undefined,undefined]
  const plain=createBrain(options).step(...args)
  const fast=createBrain(options).step(...args,measure(target.parts))
  assert.deepEqual(fast,plain)
  return fast
}

test('tie ordering survives reversed IDs, identical coordinates and a growing or shrinking group',()=>{
  const measure=createSightBounds()
  for(const n of [6,12,5,7,256,1,6]){
    const target=compound(n)
    let reads=0
    const box={get min(){reads++;return [30,0,-6]},max:[31,5,-4]}
    const out=check(target,measure,{},[box])
    assert.equal(out.aimPart,1)
    assert.equal(out.aimSphere,0)
    // Only the first exposed sphere per ID is competitive in the plain
    // search. The indexed visit should start with the smallest ID.
    if(n===256)assert.ok(reads<n+20)
    target.parts[0].id=-5
    assert.equal(check(target,measure).aimPart,-5)
    target.parts.reverse()
    assert.equal(check(target,measure).aimPart,-5)
    target.parts[0].spheres[63].radius=.2
    assert.equal(check(target,measure).aimSphere,63)
  }
})

test('upper and lower FOV edges including wide fields agree with the scalar atan2 gate',()=>{
  const target=compound(6),measure=createSightBounds()
  for(const fov of [.001,.4,PI-1e-8,PI,PI+1e-8,PI*1.7,PI*2-1e-8]){
    for(const yaw of [-PI+.0001,-.72,0,1.3,PI])for(const sign of [-1,1]){
      for(const delta of [-1e-6,-1e-14,0,1e-14,1e-6]){
        const a=yaw+sign*(fov*.5+delta)
        for(const part of target.parts)for(const s of part.spheres){
          s.center[0]=10*sin(a)
          s.center[2]=-10*cos(a)
        }
        check(target,measure,{yaw,fov})
      }
    }
  }
  target.parts[2].spheres[17]=sphere(0,5,0)
  assert.ok(check(target,measure,{fov:.01,yaw:PI}).visible)
})

test('a reachable small part beats an apparently large part, including exact range and ID ties',()=>{
  const target=compound(9),measure=createSightBounds()
  target.parts[0]=Object.assign(sphere(.1,.9,-6,30),{id:0})
  target.parts[1].spheres[48]=sphere(0,.9,-4,.001)
  target.parts[6].spheres[18]=sphere(0,.9,-4,.001)
  let result=check(target,measure)
  assert.equal(result.aimPart,3)
  assert.equal(result.aimSphere,18)
  result=check(target,measure,{range:3.999})
  assert.equal(result.aimPart,0)
  assert.equal(result.aimSphere,undefined)
  assert.equal(check(target,measure,{sight:3.99}).visible,false)
  target.parts[0].radius=1e-190
  check(target,measure,{range:3})
  target.parts[0].radius=.25
  check(target,measure,{range:3})
})

test('moving articulated groups match the plain scan for random fields, ranges, cover and side views',()=>{
  let seed=59433
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const measure=createSightBounds(),target=compound(12)
  const boxes=[{min:[-3,-1,-3],max:[.2,1.1,-2.9]},{min:[.4,1,-6],max:[3,3,-5.7]}]
  for(let i=0;i<320;i++){
    const theta=rand()*2*PI
    for(const part of target.parts){
      const x=sin(theta)*6+rand()*2-1,z=-cos(theta)*6+rand()*2-1
      part.health=rand()<.12?0:1
      for(const s of part.spheres){
        s.center[0]=x+rand()*1.4
        s.center[1]=rand()*3
        s.center[2]=z+rand()*.5
        s.radius=.01+rand()*.25
      }
    }
    check(target,measure,{yaw:rand()*PI*2-PI,fov:.01+rand()*6.27,range:rand()*10,sight:3+rand()*6},boxes)
  }
})

test('XY combat locks onto the exposed half, resumes after a gate edit and leaves Z fixed',async()=>{
  const {createWorld}=await import('../../engine/game/world.js')
  const parts=Array.from({length:8},(_,id)=>({id,spheres:Array.from({length:64},(_,i)=>({
    anchor:[(i%8-3.5)*.045,(id-3.5)*.2+(Math.floor(i/8)-3.5)*.022,0],radius:.026}))}))
  const settings={dimension:2,elements:[
    {id:'floor',center:[0,-.1,0],dimensions:[40,.2,2]},
    {id:'panel',center:[0,.45,0],dimensions:[.1,.9,2]}],
    player:{parts,scale:1,health:1e4,position:[4,0,0]},
    actors:[{position:[-4,0,0],yaw:PI/2,motor:{maxSpeed:0},
      ai:{reaction:0,turnRate:24,telegraph:0,burst:5,aimParts:true,fov:PI/2},
      weapon:{interval:.05},shot:{speed:60,damage:1}}]}
  const w=createWorld(settings),reference=createWorld(settings)
  const plain=reference.actors[1].brain
  const step=plain.step
  plain.step=(...args)=>step(...args.slice(0,8))
  const hit=[]
  for(let i=0;i<165;i++){
    for(const world of [w,reference]){
      if(i===50)world.editElements([{id:'panel',set:{center:[0,1.35,0]}}])
      if(i===100)world.editElements([{id:'panel',set:{center:[0,1,0],dimensions:[.1,2,2]}}])
      if(i===130)world.restoreElements('undo',world.map.version)
      world.advance(dt)
    }
    const a=w.actors[1],b=reference.actors[1]
    assert.equal(a.center[2],0)
    assert.deepEqual(a.input,b.input)
    assert.deepEqual(w.events,reference.events)
    assert.equal(w.player.health,reference.player.health)
    if(i<50)assert.ok(a.input.aimPart>=4)
    else if(i<100||i>=130)assert.ok(a.input.aimPart<4)
    else assert.equal(a.input.visible,false)
    for(const e of w.events)if(e.type==='hit')hit.push({tick:i,part:e.part})
  }
  assert.ok(hit.some(v=>v.tick<50&&v.part>=4))
  assert.ok(hit.some(v=>v.tick>=130&&v.part<4))
})

test('out-of-sight groups require no cover probes and a child exactly at sight range remains visible',()=>{
  const target=compound(8),measure=createSightBounds()
  let reads=0
  const boxes=[{get min(){reads++;return [50,0,0]},max:[51,2,1]}]
  const brain=createBrain({aimParts:true,sight:4,range:4})
  const step=()=>brain.step(dt,me,target,boxes,[],undefined,undefined,undefined,measure(target.parts))
  assert.equal(step().visible,false)
  assert.equal(reads,0)
  target.parts[0].spheres[14].center[2]=-4
  const result=step()
  assert.ok(result.visible)
  assert.equal(result.aimSphere,14)
  assert.ok(reads>0)
  target.parts[0].spheres[14].center[2]=-4.000000000001
  reads=0
  const hidden=step()
  assert.equal(hidden.visible,false)
  assert.equal(hidden.fire,false)
  // The remembered destination can still produce movement probes.
  assert.equal(hidden.state,'search')
})
