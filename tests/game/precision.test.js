import test from 'node:test'
import assert from 'node:assert/strict'
import {fitParts} from '../../engine/game/clouds.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {prepareVision} from '../../engine/game/vision.js'
import {createCylinder,cylinderTime} from '../../engine/game/cylinder.js'

const cylinder={radius:500,innerRadius:470,halfHeight:25}
const ring={id:7,anchor:[0,0,0],cylinder}
const boxes=[{min:[-10,-1,-10],max:[10,0,10]}]
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const dt=1/120
test('nominal parts need explicit positive dimensions and an unambiguous collision mode',()=>{
  const bind=(p,motion)=>createWorld({actors:[{scale:.001,parts:[p],motion}]})
  for(const spec of [null,{},[],{radius:0},{innerRadius:-1},{innerRadius:500},{innerRadius:Infinity},
    {halfHeight:0},{axis:[0,0,0]},{axis:[1,NaN,0]},{axis:[1,0]},{outer:8}])
    assert.throws(()=>bind({...ring,cylinder:spec===null||Array.isArray(spec)||!Object.keys(spec).length?spec:{...cylinder,...spec}}))
  for(const fields of [{geometry:{}},{box:{}},{anchor:undefined},{spheres:[]},{radius:55},{sphereCount:2}])
    assert.throws(()=>bind({...ring,...fields}))
  assert.throws(()=>bind(ring,[{firstPart:7,scale:[1,2,1]}]),/circular/)
  const w=bind(ring,[{firstPart:7,scale:[2,2,3]}])
  const h=w.trace([{from:[.95,.9,1],to:[.95,.9,-1],ignore:0}])[0]
  close(h.distance,.925)
  const solid=bind({...ring,cylinder:{radius:100,halfHeight:400}})
  close(solid.trace([{from:[0,.9,1],to:[0,.9,-1],ignore:0}])[0].distance,.6)
})

test('fitParts verifies IDs on sparse RVP prefixes, preserves explicit solids and still fits other parts',()=>{
  const rows=new Float32Array(24)
  rows[11]=7;rows[23]=8
  const specs=[ring,{id:8}]
  const [a,b]=fitParts(rows,specs)
  assert.deepEqual(a,ring)
  assert.ok(b.radius>0)
  assert.throws(()=>fitParts(rows.subarray(0,12),specs),/missing part 8/)
  for(const fields of [{sphereCount:1},{radius:3},{spheres:[]},{anchor:undefined}])
    assert.throws(()=>fitParts(rows,[{...ring,...fields}]))
  assert.throws(()=>fitParts(rows,[ring,ring]),/duplicate/)
})

test('future noncircular motion is rejected when loading a cinematic shot',()=>{
  const prepare=scale=>prepareVision({models:{model:{shot:{source:'assets/test.rvp',
    set:{motion:[{firstPart:7,scale}]}},metresPerUnit:.001,duration:1}},
    actors:[{key:'model',fitParts:[ring]}]})
  assert.throws(()=>prepare(['1+p',1,1]),/circular/)
  assert.ok(prepare(['1+p','1+p',1]).motionTracks)
})

test('aimParts aims at material, damage and fracture keep the local contact and state reads are isolated',()=>{
  const w=createWorld({boxes,player:{scale:.001,parts:[ring],partFractures:true},
    actors:[{position:[0,0,4],ai:{aimParts:true,reaction:0,telegraph:0,turnRate:900}}]})
  w.advance(dt)
  const h=w.lastHit
  assert.deepEqual([h.target,h.part,h.damage],[0,7,1])
  assert.equal(w.actors[1].input.aimPart,7)
  assert.equal(h.sphere,undefined)
  const r=Math.hypot(h.local[0],h.local[1])
  assert.ok(r>=470&&r<=500)
  close(h.local[2],25)
  assert.deepEqual(w.actors[0].impact.center,h.local)
  const copy=dispatch(w,{op:'state',hits:true}).lastHit
  copy.local.fill(-1)
  w.events.find(e=>e.type==='hit').local.fill(-2)
  close(h.local[2],25)
  close(w.actors[0].impact.center[2],25)
})

test('local contact inverts actor yaw, a joint pivot, translation, rotation and nonuniform box scale',()=>{
  const yaw=.4,c=Math.cos(yaw),s=Math.sin(yaw)
  const w=createWorld({boxes,actors:[{scale:.001,position:[0,0,-3],yaw,
    parts:[{id:2,anchor:[40,30,0],box:{halfSize:[20,10,5]}}],
    motion:[{firstPart:2,pivot:[5,6,7],rotate:[0,0,45],shift:[8,9,10],scale:[2,3,4]}]}]})
  const a=w.actors[1],p=a.rig.point(2,[47,26,5])
  const origin=[.001*(c*p[0]-s*p[2])-s,.9+.001*p[1],-3+.001*(s*p[0]+c*p[2])+c]
  w.combat.fire({owner:0,origin,direction:[s,0,-c]})
  w.advance(dt)
  w.lastHit.local.forEach((v,i)=>close(v,[47,26,5][i],1e-5))
})

test('moving cylinder sweeps in the relative frame for a delayed projectile',()=>{
  const shape={center:[2,0,0],previousCenter:[0,0,0],geometry:createCylinder(cylinder,.001)}
  const shot={from:.25,span:.5,position:[1.4,0,0],delta:[.1,0,0],radius:.05}
  close(cylinderTime(shot,1,shape),.35/.9)
  assert.equal(cylinderTime(shot,.38,shape),Infinity)
})
