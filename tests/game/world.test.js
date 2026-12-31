import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld} from '../../engine/game/world.js'
const boxes=[{min:[-100,-1,-100],max:[100,0,100]}]
const base={boxes,comfort:{intensity:0}}
const tick=1/120
test('same replay on 30, 60 and 144 Hz displays, 2D and 3D',()=>{
  for(const dimension of [2,3]){
    const results=[30,60,144].map(rate=>{
      const w=createWorld({...base,dimension,actors:[{position:[8,0,0],ai:{style:'orbit'},shot:{speed:18}}]})
      const events=[]
      for(let i=0;i<rate*4;i++){
        w.advance(1/rate,(_,n)=>({x:.25,z:.3,dash:n===105,jump:n===41,fire:n%12===1,yaw:Math.PI/2}))
        w.frame()
        events.push(...w.events)
      }
      assert.equal(w.clock.tick,480)
      assert.ok(events.some(e=>e.type==='fire'&&e.owner===1))
      return [w.actors.map(a=>[a.center,a.health]),events]
    })
    assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2])
  }
})
test('actual score gates weapon, head camera to local impact, death lifetime',()=>{
  const w=createWorld({...base,player:{fireOn:'kick',shot:{damage:10}},
    music:{timing:{hits:{kick:[.05]}}},actors:[{position:[0,0,-6],radius:.8,health:10,key:'target'}]})
  w.advance(5*tick,()=>({fire:true}));assert.deepEqual(w.events,[])
  w.advance(tick,()=>({fire:true})).frame(1)
  assert.deepEqual(w.events.map(e=>e.type),['fire','hit','kill'])
  assert.equal(w.instances[0].key,'target')
  assert.ok(w.instances[0].impact.age>0)
  for(let i=0;i<10;i++)w.advance(8*tick)
  assert.equal(w.frame().instances.length,0)
})
test('point rig, interpolated instance and collision anchors share a transform',()=>{
  const w=createWorld({...base,dimension:2,actors:[{key:'body',position:[4,0,0],scale:.01,
    motion:[{name:'tip',firstPart:7,lastPart:7}],
    parts:[{id:7,anchor:[0,0,0],radius:12}],
    poses:[{signal:'kick',pose:{tip:{shift:[0,100,0]}}}]
  }],music:{timing:{hits:{kick:[tick]}}}})
  w.advance(tick).frame(1)
  const p=w.actors[1].parts[0],v=w.instances[0]
  assert.equal(v.rig.point(7,p.anchor)[1],100)
  assert.ok(Math.abs(v.position[1]+1-p.center[1])<1e-6)
  assert.equal(w.camera.orthoHeight,12)
  assert.equal(p.radius,.12)
})
test('short presses survive multiple steps, cover blocks hits, input at tick rate',()=>{
  const w=createWorld({...base,boxes:[...boxes,{min:[-2,0,-2.01],max:[2,3,-2]}],
    actors:[{position:[0,0,-4],radius:1}]})
  w.advance(1/30,(_,n)=>({fire:n===1}))
  assert.deepEqual(w.events.map(e=>e.type),['fire','block'])
  assert.equal(w.actors[1].health,100)
  assert.throws(()=>createWorld({dimension:2,actors:[{position:[0,0,1]}]}))
})
test('AI commits to score after reaction, cancels on lost sight, waits for next safe beat',()=>{
  const config={...base,music:{timing:{hits:{kick:[.5,1.1]}}},
    actors:[{position:[0,0,-8],yaw:Math.PI,motor:{maxSpeed:0},
      ai:{reaction:.05,telegraph:.2,burst:.05,recovery:.1,sync:{channel:'kick',window:1}}}]}
  const w=createWorld(config),shots=[]
  for(let n=1;n<=140;n++){
    if(n===44)w.boxes.push({id:9,min:[-5,0,-3],max:[5,4,-2]})
    if(n===55)w.boxes.pop()
    w.advance(tick)
    if(n===36)assert.ok(Math.abs(w.actors[1].input.telegraph)<1e-6)
    if(n===41)assert.ok(w.actors[1].input.telegraph>.1)
    if(n===44)assert.equal(w.actors[1].input.telegraph,0)
    if(w.events.some(e=>e.type==='fire'))shots.push(n)
  }
  assert.deepEqual(shots,[132])
})
test('scaled part sweeps the larger endpoint, shots remove the hit part only',()=>{
  const w=createWorld({...base,dimension:2,player:{shot:{damage:10}},actors:[{
    position:[3,0,0],scale:.01,motion:[{name:'a',firstPart:2,scale:[2,1,1]}],
    parts:[{id:2,anchor:[0,0,0],radius:10,health:10},{id:3,anchor:[50,0,0],radius:10}]
  }]})
  w.advance(tick,()=>({fire:true,yaw:Math.PI/2}))
  const a=w.actors[1]
  assert.equal(a.parts[0].radius,.2)
  assert.equal(a.parts[1].radius,.1)
  assert.deepEqual(a.visual.broken.map(b=>b.id),[2])
  assert.equal(a.health,90)
})
test('SI fracture preserves physical speed, gravity and floor across different RVP scales',()=>{
  const fractureMetres={groundY:-.1,radius:.4,impulse:3,gravity:9.81,cell:.05,duration:.6,burn:0}
  for(const scale of [1/900,.1,.005]){
    const w=createWorld({...base,actors:[{position:[0,0,-3],scale,radius:.9,fractureMetres}]})
    w.advance(tick,()=>({fire:true}))
    const a=w.actors[1]
    for(const k of ['radius','impulse','gravity','cell'])assert.ok(Math.abs(a.impact[k]*scale-fractureMetres[k])<1e-8)
    assert.ok(Math.abs(a.center[1]+a.impact.floor*scale+.1)<1e-8)
    assert.equal(a.impact.duration,.6)
    assert.equal(a.impact.burn,0)
  }
  assert.throws(()=>createWorld({actors:[{fractureMetres,fracture:{}}]}))
  assert.throws(()=>createWorld({actors:[{fractureMetres:{impulse:-1}}]}))
})
