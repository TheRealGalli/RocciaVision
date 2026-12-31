import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
const base={boxes:[{min:[-20,-1,-20],max:[20,0,20]}],comfort:{intensity:0}}
const fire=()=>({fire:true})
function vector(actual,expected){
  assert.equal(actual?.length,3)
  for(let k=0;k<3;k++)assert.ok(Math.abs(actual[k]-expected[k])<1e-7,actual+' vs '+expected)
}

// At 12 m/s a new flight must already be 10 cm beyond its launch point.
function launch(w,tick,origin,direction){
  const events=w.events.filter(e=>e.type==='fire')
  assert.equal(events.length,1)
  const [e]=events
  assert.deepEqual([e.owner,e.part,e.tick,e.delay],[0,7,tick,0])
  vector(e.origin,origin)
  vector(e.direction,direction)
  let found=false
  w.combat.forEachShot((id,p,d)=>{
    if(id!==e.shot)return
    found=true
    vector(d,direction)
    vector(p,origin.map((v,k)=>v+.1*direction[k]))
  })
  assert.ok(found,'missing flight for shot '+e.shot)
  return e
}

test('a custom RVP tip follows both local pivots, joint scale, actor scale and the current yaw',()=>{
  for(const poseInterpolation of [false,true]){
    const w=createWorld({...base,poseInterpolation,player:{
      position:[2,0,-3],scale:.01,parts:[{id:7,anchor:[20,0,-10],radius:3}],
      motion:[
        {name:'mount',firstPart:2,pivot:[10,0,0],shift:[1,2,-3]},
        {name:'barrel',parent:'mount',firstPart:7,pivot:[20,0,-10],rotate:[0,90,0],scale:[2,1,1]}
      ],
      poses:[{driver:'cycle',period:2*dt,pose:{mount:{rotate:[0,0,90]}}}],
      shot:{speed:12,muzzle:{part:7,anchor:[30,0,-10]}}
    }})
    w.advance(dt,()=>({fire:true,yaw:Math.PI/2,pitch:Math.PI/6})).frame(0)
    // The child maps the tip to [20,0,-30], the parent to [11,12,-33].
    // Body yaw maps (x,z) to (-z,x). Pitch changes aim only.
    vector(w.player.parts[0].center,[2.13,1.02,-2.89])
    launch(w,1,[2.33,1.02,-2.89],[Math.sqrt(3)/2,.5,0])
  }
})

test('XY projects the posed part anchor onto the original plane as the shooter moves',()=>{
  const w=createWorld({...base,dimension:2,poseInterpolation:true,player:{
    position:[1,0,3.25],scale:.01,parts:[{id:7,anchor:[10,20,40],radius:3}],
    motion:[{name:'barrel',firstPart:7,shift:[1,5,50]}],
    shot:{speed:12,muzzle:{part:7}}
  }})
  w.advance(dt,()=>({x:1,fire:true,yaw:-Math.PI/2,pitch:Math.PI/6})).frame(0)
  const [x]=w.player.center
  assert.ok(x>1)
  launch(w,1,[x+.11,1.15,3.25],[-Math.sqrt(3)/2,.5,0])
})

test('gated shots sample the current cycle and residual recoil before restarting the shot envelope',()=>{
  for(const poseInterpolation of [false,true]){
    const anchor=[0,0,-20]
    const w=createWorld({...base,poseInterpolation,music:{timing:{hits:{kick:[2*dt,4*dt]}}},
      player:{scale:.01,parts:[{id:7,anchor,radius:3}],fireOn:'kick',weapon:{interval:dt},
        motion:[{name:'barrel',firstPart:7}],
        poses:[
          {driver:'cycle',period:4*dt,pose:{barrel:{shift:[10,0,0]}}},
          {driver:'shot',duration:4*dt,additive:true,pose:{barrel:{shift:[0,0,6]}}}
        ],
        shot:{speed:12,muzzle:{part:7}}
      }})
    const a=w.player
    w.advance(dt,fire).frame(.75).frame(0)
    assert.deepEqual(w.events,[])
    vector(a.parts[0].center,[.05,.9,-.2])
    w.advance(dt,fire).frame(.25)
    const first=launch(w,2,[.1,.9,-.2],[0,0,-1])
    vector(a.parts[0].center,[.1,.9,-.14])
    // Interpolate directly from tick 1 to tick 2, skipping the temporary
    // pre-fire pose. This catches accidental double writes to the pose history.
    vector(a.visual.rig.point(7,anchor),poseInterpolation?[6.25,0,-18.5]:[10,0,-14])
    w.advance(dt,fire).frame(1).frame(.1).frame(0)
    assert.deepEqual(w.events,[])
    vector(a.parts[0].center,[.05,.9,-.149375])
    w.advance(dt,()=>({fire:true,yaw:Math.PI/2})).frame(0)
    // Halfway through the previous recoil, 3 of 6 RVP units remain.
    const second=launch(w,4,[.17,.9,0],[1,0,0])
    assert.notEqual(first.shot,second.shot)
    vector(first.origin,[.1,.9,-.2])
    vector(first.direction,[0,0,-1])
    vector(a.parts[0].center,[.14,.9,0])
    vector(a.visual.rig.point(7,anchor),poseInterpolation?[5,0,-14.9375]:[0,0,-14])
  }
})

test('two emissions in a tick share the pre-recoil pose but travel for different durations',()=>{
  const w=createWorld({...base,poseInterpolation:true,player:{
    scale:.01,parts:[{id:7,anchor:[0,0,-40],radius:3}],weapon:{interval:dt/2},
    motion:[{name:'barrel',firstPart:7}],
    poses:[{driver:'shot',duration:.1,pose:{barrel:{shift:[0,0,10]}}}],
    shot:{speed:12,muzzle:{part:7}}
  }})
  w.advance(dt,fire).frame(.5)
  const events=w.events.filter(e=>e.type==='fire')
  assert.deepEqual(events.map(e=>e.delay),[0,dt/2])
  const flights=new Map()
  w.combat.forEachShot((id,p)=>flights.set(id,p.slice()))
  assert.equal(flights.size,2)
  for(const e of events)vector(e.origin,[0,.9,-.4])
  vector(flights.get(events[0].shot),[0,.9,-.5])
  vector(flights.get(events[1].shot),[0,.9,-.45])
  vector(w.player.parts[0].center,[0,.9,-.3])
  vector(w.player.visual.rig.point(7,[0,0,-40]),[0,0,-35])
})
