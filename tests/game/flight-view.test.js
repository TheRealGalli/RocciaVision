import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createCombat} from '../../engine/game/combat.js'

const dt=1/120
const projectile={key:'pulse',scale:.002}
const shot={owner:0,origin:[0,.9,0],direction:[0,0,-1],speed:480}
const positions=(w,t)=>w.frame(t).instances.filter(x=>x.key==='pulse').map(x=>x.position.slice())
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)

test('a delayed projectile appears at the muzzle, moves on its active subinterval and stops at cover',()=>{
  const wall={min:[-1,0,-5.1],max:[1,3,-5]}
  const w=createWorld({poseInterpolation:true,projectile,boxes:[wall]})
  w.combat.fire({...shot,delay:1.25*dt})
  w.advance(dt)
  for(const a of [0,.5,1])assert.deepEqual(positions(w,a),[])
  w.advance(dt)
  assert.deepEqual(positions(w,.1),[])
  for(const t of [.5,1,.75,.25]){
    const [p]=positions(w,t)
    near(p[2],-4*(t-.25))
  }
  w.advance(dt)
  assert.equal(w.events[0].type,'block')
  near(w.events[0].time,.5*dt)
  assert.equal(w.combat.count,0)
  assert.deepEqual(positions(w,1),[])
  assert.deepEqual(positions(w,.51),[])
  near(positions(w,.49)[0][2],-4.96)
  near(positions(w,0)[0][2],-3)
  w.advance(dt)
  assert.deepEqual(positions(w,0),[])
})

test('fracture starts at the actual hit and the last moving segment remains sampleable after pool reuse',()=>{
  const w=createWorld({poseInterpolation:true,projectile,combat:{capacity:1},
    boxes:[{min:[-8,-1,-8],max:[8,0,8]}],
    actors:[{key:'target',position:[0,0,-2.5],health:1,radius:.5,fracture:{duration:.025}}]})
  w.combat.fire(shot)
  w.advance(dt)
  assert.equal(w.events.at(-1).type,'kill')
  near(w.events[0].time,.5*dt)
  const a=w.actors[1]
  assert.equal(w.combat.fire({...shot,origin:[4,.9,0]}),2)
  near(positions(w,.25)[0][2],-1)
  assert.equal(a.visual.impact.age,0)
  assert.deepEqual(positions(w,.75),[])
  near(a.visual.impact.age,.25*dt)
  assert.equal(a.impact.age,0)
  near(positions(w,.25)[0][2],-1)
  w.advance(dt)
  assert.equal(positions(w,.5)[0][0],4)
  w.combat.reset()
  assert.deepEqual(positions(w,.5),[])
  w.advance(2*dt)
  assert.equal(w.frame(1).instances.length,0)
  assert.equal(w.frame(0).instances.length,1)
  assert.equal(w.frame(1).instances.length,0)
})

test('a reswept shot reaches a second part after the first shot breaks its cover',()=>{
  const w=createWorld({poseInterpolation:true,projectile,
    boxes:[{min:[-8,-1,-8],max:[8,0,8]}],
    actors:[{key:'target',position:[0,0,-1.5],scale:.01,partFractures:true,
      parts:[{id:1,anchor:[0,0,0],radius:50,health:1},{id:2,anchor:[0,0,-200],radius:50}]}]})
  w.combat.fire(shot);w.combat.fire(shot)
  w.advance(dt)
  assert.deepEqual(w.events.map(e=>e.type),['hit','break','hit'])
  near(w.events[0].time,dt*.25)
  near(w.events[2].time,dt*.75)
  const v=w.actors[1].visual
  assert.equal(positions(w,.1).length,2)
  assert.equal(positions(w,.5).length,1)
  near(v.partImpacts[0].age,dt*.25)
  assert.equal(v.partImpacts[1].age,0)
  assert.equal(positions(w,.8).length,0)
  near(v.partImpacts[1].age,dt*.05)
  assert.equal(positions(w,.1).length,2)
  assert.ok(v.partImpacts.every(e=>e.age===0))
})

test('only moving shots are recorded and the old endpoint view is unchanged by default',()=>{
  const c=createCombat({capacity:130},true)
  for(let i=0;i<129;i++)c.fire({...shot,range:3})
  c.fire({...shot,speed:0})
  assert.equal(c.step(dt).length,130)
  let count=0
  c.forEachFlight(.5,(id,x,y,z)=>{assert.equal(id,++count);near(z,-2)})
  assert.equal(count,129)
  for(const t of [.75,1])c.forEachFlight(t,()=>assert.fail())
  assert.throws(()=>c.forEachFlight(NaN,()=>{}),/alpha/)
  const w=createWorld({projectile})
  w.combat.fire(shot)
  w.advance(dt)
  for(const t of [0,.5,1])assert.deepEqual(positions(w,t),[[0,.9,-4]])
})
