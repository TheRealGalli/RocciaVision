import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createCoverProbe,createCombat} from '../../engine/game/combat.js'
import {createMetricIndex} from '../../engine/game/spatial.js'
import {dispatch} from '../../engine/game/commands.js'
const dt=1/120
const boxes=[{id:100,min:[-50,-.2,-50],max:[50,0,50]}]
const parts=[{id:0,anchor:[75,0,-30],radius:7}]
const player={scale:.01,parts,weapon:{interval:dt,magazine:5},shot:{muzzle:{part:0}}}
const read=w=>dispatch(w,{op:'state',muzzles:true})
const fire=()=>({fire:true})
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y)

test('invalid mounts fail before starting a simulation, including IDs not in the physical rig',()=>{
  for(const muzzle of [null,false,1,{},[],{part:1},{part:'0'},{part:0,typo:1},
    {part:0,anchor:null},{part:0,anchor:[1,2]},{part:0,anchor:[,2,3]},
    {part:0,anchor:['1',0,0]},{part:0,anchor:[Infinity,1,1]},
    {part:0,zero:NaN},{part:0,zero:0},{part:0,zero:-1}]){
    assert.throws(()=>createWorld({player:{...player,shot:{muzzle}}}),/shot.muzzle/)
  }
  assert.throws(()=>createWorld({actors:[{...player,shot:{muzzle:{part:0,zero:1}}}]}),/shot.muzzle/)
})

test('camera zero in metres makes a laterally mounted sight converge on the intended point',()=>{
  const target={position:[0,0,-9],radius:.025,motor:{height:3.168}}
  for(const zero of [undefined,9]){
    const w=createWorld({boxes,actors:[target],player:{...player,shot:{damage:15,muzzle:{part:0,zero}}}})
    w.advance(dt,fire)
    const s=read(w)
    assert.equal(s.actors[0].muzzle,null)
    assert.equal(s.actors[0].health,zero?85:100)
    assert.deepEqual(s.muzzle.last.origin,[.75,.9,-.3])
    const [dx,dy,dz]=s.muzzle.last.direction
    if(zero){
      near(dx*(-8.7/dz),-.75)
      near(.9+dy*(-8.7/dz),1.584)
    }else assert.deepEqual([dx,dy,dz],[0,0,-1])
  }
})

test('a muzzle past the zero distance cannot shoot back through the owner',()=>{
  const w=createWorld({boxes,player:{...player,shot:{muzzle:{part:0,zero:.2}}}})
  w.advance(dt,fire)
  assert.equal(read(w).muzzle.last.status,'behind')
  assert.equal(w.player.weapon.ammo,5)
  assert.deepEqual(w.events,[])
})

test('read-only diagnostics keep launch pose distinct from new recoil and preserve the sampled revision',()=>{
  const anchor=[75,0,-30]
  const w=createWorld({boxes,poseInterpolation:true,player:{...player,shot:{muzzle:{part:0,anchor}},
    motion:[{name:'tip',firstPart:0}],poses:[{driver:'shot',duration:.1,pose:{tip:{shift:[0,0,15]}}}]}})
  anchor[0]=200
  assert.ok(!('muzzle' in dispatch(w,{op:'state'})))
  const start=read(w)
  assert.equal(start.muzzle.last,null)
  assert.deepEqual(start.muzzle.origin,[.75,.9,-.3])
  w.advance(dt,fire)
  const snapshot=read(w).muzzle
  assert.equal(snapshot.last.status,'fired')
  assert.equal(snapshot.last.shot,1)
  assert.deepEqual(snapshot.origin,[.75,.9,-.15])
  assert.deepEqual(snapshot.last.origin,start.muzzle.origin)
  w.frame(.3).frame(.8).frame(0)
  assert.deepEqual(read(w).muzzle,snapshot)
  snapshot.anchor[0]=snapshot.origin[0]=snapshot.last.origin[0]=snapshot.last.direction[0]=42
  assert.equal(read(w).muzzle.anchor[0],75)
  assert.deepEqual(read(w).muzzle.last.origin,start.muzzle.origin)
  assert.deepEqual(read(w).muzzle.last.direction,[0,0,-1])
  w.editElements([{id:'strip',add:{center:[.48,1.15,-.1],dimensions:[.08,.3,.2]}}])
  assert.equal(read(w).muzzle.last.version,0)
  w.advance(dt,fire)
  const failure=read(w).muzzle.last
  assert.equal(failure.version,1)
  assert.equal(failure.status,'covered')
  assert.equal(failure.elementId,'strip')
  assert.equal(failure.shot,null)
  assert.equal(failure.direction,null)
  assert.equal(w.player.weapon.ammo,4)
  assert.equal(w.clock.tick,2)
  w.player.parts[0].health=0
  w.advance(dt,fire)
  const broken=read(w).muzzle
  assert.equal(broken.active,false)
  assert.equal(broken.origin,null)
  assert.equal(broken.last.origin,null)
  assert.equal(broken.last.status,'broken')
})

test('capacity veto keeps the pre-existing projectile and does not create recoil or consume ammunition',()=>{
  const w=createWorld({boxes,combat:{capacity:1},player:{...player,shot:{speed:1,muzzle:{part:0}}}})
  w.advance(dt,fire)
  w.advance(dt,fire)
  assert.equal(read(w).muzzle.last.status,'capacity')
  assert.equal(w.combat.count,1)
  assert.equal(w.player.weapon.ammo,4)
  assert.deepEqual(w.events,[])
})

test('a clear eye ray cannot authorize shooting through an obstacle on the converging path',()=>{
  const w=createWorld({boxes,player:{position:[0,0,-8]},actors:[{...player,motor:{maxSpeed:0},
    ai:{reaction:0,telegraph:0,turnRate:24}}],elements:[{id:'pillar',center:[.48,.9,-3],dimensions:[.2,1.8,.4]}]})
  w.advance(dt)
  const a=w.actors[1]
  assert.ok(a.input.visible&&a.input.fire)
  assert.equal(read(w).actors[0].muzzle.last.status,'screened')
  assert.equal(a.weapon.ammo,5)
  assert.equal(w.player.health,100)
  w.editElements([{id:'pillar',remove:true}])
  w.advance(dt)
  assert.equal(a.weapon.ammo,4)
  assert.equal(w.player.health,99)
})

test('barrel sweep matches 1024 exact combat traces over mixed legacy and indexed boxes',()=>{
  let seed=8123
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const point=()=>[rand()*12-6,rand()*8-4,rand()*12-6]
  const solids=Array.from({length:140},(_,id)=>{
    const min=point(),max=min.map(x=>x+.05+rand())
    return {id,min,max}
  })
  const tree=createMetricIndex(solids,4).rebuild(),probe=createCoverProbe(),combat=createCombat()
  for(let n=0;n<16;n++){
    const rays=Array.from({length:64},(_,i)=>({from:point(),to:point(),radius:i%4?rand()*.6:0}))
    const hits=combat.trace(rays,[],solids)
    for(let i=0;i<64;i++){
      const {from,to,radius}=rays[i]
      assert.equal(probe(from,to,radius,solids,tree)?.id,hits[i].box)
      assert.equal(probe(from,to,radius,solids)?.id,hits[i].box)
    }
  }
})

test('the ally guard sees a joint swing into the converging path in the current physical tick',()=>{
  for(const first of [true,false])for(const poseInterpolation of [true,false]){
    const ally={position:[2,0,-4],radius:.12,scale:1,parts:[{id:2,anchor:[0,0,0],radius:.09}],
      motion:[{name:'fin',firstPart:2}],poses:[{driver:'cycle',period:2*dt,pose:{fin:{shift:[-1.5,0,0]}}}]}
    const gun={position:[0,0,0],scale:1,parts:[{id:0,anchor:[1,0,0],radius:.1}],
      motor:{maxSpeed:0},weapon:{magazine:5,interval:dt},shot:{muzzle:{part:0}},
      ai:{reaction:0,telegraph:0,burst:5,turnRate:24}}
    const w=createWorld({boxes,player:{position:[0,0,-8]},poseInterpolation,actors:first?[gun,ally]:[ally,gun]})
    const shooter=w.actors[first?1:2],friend=w.actors[first?2:1]
    for(let i=1;i<=8;i++){
      w.advance(dt).frame(.75).frame(0).frame(.2)
      const blocked=i%2===1
      near(friend.parts[0].center[0],blocked?.5:2)
      assert.equal(shooter.muzzle.read(shooter).last.status,blocked?'ally':'fired')
      assert.equal(shooter.fired,blocked?0:1)
      assert.equal(friend.health,100)
      assert.equal(w.player.health,100-Math.floor(i/2))
      assert.equal(shooter.weapon.ammo,5-Math.floor(i/2))
    }
  }
})

test('AI intercept respects the actual delay of two launches and the shot stays on its sampled path',()=>{
  const shooter={position:[0,0,0],scale:1,parts:[{id:0,anchor:[.85,0,-.1],radius:.1}],
    motor:{maxSpeed:0},weapon:{magazine:4,interval:dt*.5},shot:{speed:30,muzzle:{part:0}},
    ai:{reaction:0,telegraph:0,burst:3,turnRate:100}}
  const w=createWorld({boxes,player:{position:[0,0,-8],motor:{maxSpeed:4},radius:.012},actors:[shooter]})
  w.player.motor.velocity[0]=4
  w.advance(dt,()=>({x:1}))
  const shots=w.events.filter(e=>e.type==='fire')
  assert.deepEqual(shots.map(e=>e.delay),[0,dt/2])
  assert.ok(shots[1].direction[0]>shots[0].direction[0])
  for(const e of shots){
    const t=(-8-e.origin[2])/(30*e.direction[2])
    near(e.origin[0]+30*t*e.direction[0],4*(t+e.delay))
  }
  for(let i=0;i<38;i++)w.advance(dt,()=>({x:1}))
  assert.equal(w.player.health,96)
})
