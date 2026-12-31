import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
const boxes=[{min:[-30,-1,-30],max:[30,0,30]}]
const rays=[-1,0,1].map(x=>({from:[x,.9,0],to:[x,.9,-8],ignore:0}))
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
function makeWorld(poseInterpolation){
  return createWorld({boxes,poseInterpolation,comfort:{intensity:0},
    player:{scale:.01,motion:[{name:'pad',firstPart:2}],
      parts:[{id:2,spheres:[{anchor:[0,0,0],radius:30},{anchor:[0,40,0],radius:12}]}],
      poses:[{driver:'cycle',period:.32,pose:{pad:{shift:[12,0,0]}}}]},
    actors:[{
      key:'target',position:[0,0,-4],scale:.01,partFractures:true,health:15,
      motion:[{name:'slide',firstPart:7}],
      // The first sphere crosses X=0 between ticks. A ray through the
      // interpolated midpoint must still see the core at the simulation pose.
      parts:[{id:7,health:10,spheres:[{anchor:[-100,0,0],radius:8},{anchor:[-100,30,0],radius:8}]},
        {id:8,anchor:[0,0,-80],radius:15}],
      poses:[{driver:'cycle',period:2*dt,pose:{slide:{shift:[200,0,0]}}}]
    },{
      key:'observer',position:[6,0,-6],yaw:2.1,scale:.01,
      ai:{aimParts:true,reaction:.05,telegraph:.12,burst:.1,recovery:.25},
      motion:[{name:'arm',firstPart:4}],parts:[{id:4,anchor:[40,0,0],radius:17}],
      poses:[{signal:'charge',pose:{arm:{rotate:[0,100,0]}}}]
    }]})
}

function displayedCenter(a){
  const v=a.visual, part=a.parts[0]
  const [x,y,z]=v.rig.point(part.id,(part.spheres?.[0]??part).anchor)
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  return [v.position[0]+v.scale*(c*x-s*z),v.position[1]+v.scale*y,
    v.position[2]+v.scale*(s*x+c*z)]
}

test('fractional display pose moves through an opening without changing the physical trace',()=>{
  const w=makeWorld(true), a=w.actors[1], sphere=a.parts[0].spheres[0]
  w.advance(dt)
  const expected=w.trace(rays)
  assert.deepEqual(expected.map(h=>h.part),[undefined,8,7])
  assert.equal(expected[2].sphere,0)
  const physical=a.rig.matrices.slice()
  for(const alpha of [.5,1,0,.75,.5,.5]){
    w.frame(alpha)
    const displayed=displayedCenter(a)
    near(displayed[0],2*alpha-1)
    near(displayed[1],.9)
    near(displayed[2],-4)
    if(alpha===.5)near(sphere.center[0]-displayed[0],1)
    assert.deepEqual(a.rig.matrices,physical)
    assert.deepEqual(sphere.previousCenter,[-1,.9,-4])
    assert.deepEqual(sphere.center,[1,.9,-4])
    assert.deepEqual(w.trace(rays),expected)
  }
  const legacy=makeWorld(false).advance(dt).frame(.5)
  near(displayedCenter(legacy.actors[1])[0],1)
})

// Snapshot borrowed arrays while they still belong to this tick. Fracture
// age is a display clock. Start time, anchor and broken IDs are tick state.
function physicalState(w){
  return structuredClone({
    tick:w.clock.tick,events:w.events,lastHit:w.lastHit,trace:w.trace(rays),
    actors:w.actors.map(a=>({
      input:a.input,center:a.center,previous:a.previousCenter,angle:a.angle,
      health:a.health,parts:a.parts,matrices:a.rig.matrices,weights:a.poses.map(l=>l.weight),
      ammo:a.weapon.ammo,damage:a.damage,broken:a.visual.broken,death:a.death,
      impact:a.impact&&[a.impact.id,a.impact.center,a.impact.start]
    }))
  })
}

test('out-of-order and repeated display samples preserve sweeps, fractures and AI aim throughout replay',()=>{
  const control=makeWorld(false), legacy=makeWorld(false), smooth=makeWorld(true)
  const events=[]
  let aimed=false
  for(let n=1;n<=120;n++){
    for(const w of [control,legacy,smooth]){
      // At tick 2 the first shot breaks the moving part. The simultaneous
      // second shot must be traced again, hit the core and kill the body.
      const count=n===1?1:n===2?2:0
      for(let i=0;i<count;i++)w.combat.fire({owner:0,origin:[0,.9,0],direction:[0,0,-1],speed:960,damage:5})
      w.advance(dt,()=>({x:n>30?.35:0,yaw:.5*Math.sin(n*.08)}))
    }
    const expected=physicalState(control)
    events.push(...expected.events)
    const ai=expected.actors[2].input
    aimed||=ai.aimPart===2&&ai.aimSphere===0&&ai.telegraph>0
    for(const w of [legacy,smooth]){
      w.frame(.7)
      const before=displayedCenter(w.actors[2])
      w.frame(0).frame(1).frame(.25).frame(.7).frame(.7)
      assert.deepEqual(displayedCenter(w.actors[2]),before)
      assert.deepEqual(physicalState(w),expected)
    }
  }
  assert.deepEqual(events.filter(e=>e.target===1).map(e=>[e.type,e.tick,e.part,e.sphere]),[
    ['hit',1,7,0],['hit',2,7,0],['break',2,7,0],['hit',2,8,undefined],['kill',2,8,undefined]
  ])
  assert.ok(aimed)
  assert.ok(events.some(e=>e.type==='fire'&&e.owner===2))
  assert.ok(events.some(e=>e.type==='hit'&&e.target===0&&e.part===2&&e.sphere===0))
})
