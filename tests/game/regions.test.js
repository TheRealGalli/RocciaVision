import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,checkSphereBudget} from '../../engine/game/world.js'
import {resolveHitRegions,serveGame} from '../../engine/game/host.js'
import {loadClouds} from '../../engine/game/clouds.js'
import {dispatch} from '../../engine/game/commands.js'

const floor={min:[-100,-1,-100],max:[100,0,100]}
const dt=1/120
const ring={count:4096,source:{strokes:[{part:7,ellipse:{center:[0,0,0],radii:[100,100]},width:0}]}}
const part={id:7,sphereCount:16}
const body={key:'ring',position:[0,0,-4],scale:.01,fitParts:[part],partFractures:true}
const shoot=(w,x=0,y=.9,extra={})=>w.combat.fire({origin:[x,y,0],direction:[0,0,-1],owner:0,...extra})
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
const hit=w=>w.events.find(e=>e.type==='hit')

test('host resolves native RVP only once, copy per actor, centre remains open after joint motion',async t=>{
  const moving={...body,yaw:.4,motion:[{name:'wheel',firstPart:7}],
    poses:[{driver:'cycle',period:1,pose:{wheel:{rotate:[0,0,90],shift:[35,0,0]}}}]}
  const raw={models:{ring},boxes:[floor],actors:[moving,{...moving,position:[5,0,-4]},
    {position:[0,0,-8],radius:.65}]}
  const spec=resolveHitRegions(raw,await loadClouds('.',raw.models))
  assert.equal(spec.actors[0].parts,spec.actors[1].parts)
  assert.equal(spec.actors[0].parts[0].spheres.length,16)
  assert.ok(!raw.actors[0].parts)
  const host=await serveGame('.',raw)
  t.after(host.close)
  const data=await (await fetch(host.url+'config')).json()
  assert.deepEqual(data.actors,spec.actors)
  const w=createWorld(data),a=w.actors[1],b=w.actors[2],p=a.parts[0]
  assert.notEqual(p.spheres[0].center,b.parts[0].spheres[0].center)
  assert.equal(dispatch(w,{op:'state',hits:true}).lastHit,null)
  for(let i=0;i<120;i++){
    shoot(w,p.center[0],p.center[1],{damage:0})
    w.advance(dt)
    assert.equal(hit(w).target,3)
    assert.ok(!('sphere' in hit(w)))
    for(const q of p.spheres){
      const [x,y,z]=a.rig.point(7,q.anchor)
      close(q.center[0],a.center[0]+a.scale*(Math.cos(a.angle)*x-Math.sin(a.angle)*z))
      close(q.center[1],a.center[1]+a.scale*y)
      close(q.center[2],a.center[2]+a.scale*(Math.sin(a.angle)*x+Math.cos(a.angle)*z))
    }
  }
  shoot(w,...p.spheres[5].center.slice(0,2))
  w.advance(dt).frame(1)
  const e=hit(w)
  assert.equal(e.target,1)
  assert.equal(e.part,7)
  assert.equal(e.sphere,5)
  assert.deepEqual(a.visual.partImpacts[0].center,p.spheres[5].anchor)
  const copy=dispatch(w,{op:'state',hits:true}).lastHit
  assert.deepEqual(copy,e)
  w.advance(dt)
  copy.point.fill(0)
  assert.notDeepEqual(dispatch(w,{op:'state',hits:true}).lastHit.point,copy.point)
  assert.ok(!('lastHit' in dispatch(w,{op:'state'})))
})

test('relative sweep of a translated joint hits between endpoints, interpolated from last tick',()=>{
  const w=createWorld({boxes:[floor],music:{timing:{hits:{kick:[dt]}}},actors:[{
    position:[0,0,-4],scale:.01,motion:[{name:'lever',firstPart:3}],
    parts:[{id:3,spheres:[{anchor:[-100,0,0],radius:5},{anchor:[-100,20,0],radius:5}]}],
    poses:[{signal:'kick',pose:{lever:{shift:[200,0,0]}}}]
  }]})
  const p=w.actors[1].parts[0]
  assert.deepEqual(p.anchor,[-100,10,0])
  close(p.radius,.15)
  shoot(w,0,.9,{speed:960})
  w.advance(dt)
  assert.equal(hit(w).sphere,0)
  assert.ok(Math.abs(hit(w).time/dt-.5)<.01)
  assert.equal(p.spheres[0].previousCenter[0],-1)
  assert.equal(p.spheres[0].center[0],1)
  assert.deepEqual(w.actors[1].impact.center,[-100,0,0])
})

test('overlapping spheres once per shot, shared break frees the next shot, only one broken ID',()=>{
  const q={anchor:[0,0,0],radius:1}
  const w=createWorld({boxes:[floor],actors:[{position:[0,0,-3],scale:.1,
    parts:[{id:1,health:10,multiplier:2,spheres:[q,q]},{id:2,anchor:[10,0,0],radius:1}]},
    {position:[0,0,-7]}]})
  shoot(w,0,.9,{damage:5})
  shoot(w,0,.9,{damage:5})
  w.advance(dt)
  assert.deepEqual(w.events.map(e=>[e.type,e.target,e.part,e.sphere]),[
    ['hit',1,1,0],['break',1,1,0],['hit',2,null,undefined]])
  assert.equal(w.actors[1].health,90)
  assert.equal(w.actors[2].health,95)
  assert.deepEqual(w.actors[1].visual.broken.map(v=>v.id),[1])
})

test('independent impacts expire, refresh by ID, stay bounded, and yield to final fracture',()=>{
  const parts=Array.from({length:10},(_,i)=>({id:i,anchor:[i*20,0,0],radius:4}))
  const w=createWorld({boxes:[floor],actors:[{position:[0,0,-3],key:'row',scale:.01,
    parts,partFractures:true,fracture:{duration:.2}}]})
  const a=w.actors[1],v=a.visual
  for(let i=0;i<10;i++){
    shoot(w,i*.2)
    w.advance(dt).frame()
  }
  assert.equal(v.impact,null)
  assert.deepEqual(v.partImpacts.map(q=>q.id),[2,3,4,5,6,7,8,9])
  close(v.partImpacts[0].age,8*dt)
  shoot(w,.8)
  w.advance(dt).frame()
  assert.deepEqual(v.partImpacts.map(q=>q.id),[2,3,5,6,7,8,9,4])
  close(v.partImpacts.at(-1).age,dt)
  for(let i=0;i<4;i++)w.advance(8*dt)
  w.frame()
  assert.equal(v.partImpacts.length,0)
  assert.equal(v.impact,null)
  shoot(w)
  shoot(w,.2,.9,{damage:100})
  w.advance(dt).frame()
  assert.equal(v.partImpacts.length,0)
  assert.ok(v.impact&&v.impact.radius===3000)
})

test('compound validation and preload limit run before a host serializes many aliases',async()=>{
  const q={anchor:[0,0,0],radius:1}
  for(const spheres of [[],[null],[{...q,health:5}],[{...q,radius:-1}],[{...q,anchor:[NaN,0,0]}],
      Array(65).fill(q)]){
    assert.throws(()=>createWorld({actors:[{parts:[{id:1,spheres}]}]}))
  }
  assert.throws(()=>createWorld({actors:[{parts:[part]}]}),/sphereCount/)
  assert.throws(()=>createWorld({actors:[{partFractures:1}]}),/partFractures/)
  const spec={parts:[{id:2,spheres:Array(64).fill(q)}]}
  assert.equal(checkSphereBudget({actors:Array(256).fill(spec)}),16384)
  await assert.rejects(serveGame('.',{actors:Array(257).fill(spec)}),/sphere budget/)
})

test('trace checks a live threshold and a compound opening without consuming a shot or advancing time',()=>{
  const w=createWorld({boxes:[floor],elements:[{id:'door',center:[0,1.5,-2],dimensions:[5,3,.2],
    opening:{width:.5,height:2}}],actors:[
      {position:[0,0,-4],scale:.01,parts:[{id:7,spheres:[
        {anchor:[-50,0,0],radius:10},{anchor:[50,0,0],radius:10}]}]},
      {position:[0,0,-6],radius:.4}]})
  const ray={from:[0,.9,0],to:[0,.9,-10],ignore:0}
  const rays=[ray,{...ray,radius:.32,solidsOnly:true},{...ray,from:[.5,.9,0],to:[.5,.9,-10]}]
  const request=expectedVersion=>dispatch(w,{op:'trace',rays,expectedVersion})
  assert.equal(shoot(w,.5),1)
  const narrow=request(0)
  assert.equal(narrow.rays[0].target,2)
  assert.equal(narrow.rays[1].elementId,'door')
  close(narrow.rays[1].distance,1.9-Math.sqrt(.32**2-.25**2))
  close(narrow.rays[1].point[2],-1.9)
  assert.equal(narrow.rays[2].type,'solid')
  assert.throws(()=>w.editElements([{id:'door',set:{opening:{width:-1}}}],0))
  assert.deepEqual(request(0),narrow)
  w.editElements([{id:'door',set:{opening:{width:1.6}}}],0)
  assert.throws(()=>request(0),/stale/)
  const open=request(1)
  assert.equal(open.rays[1].type,'clear')
  const edge=open.rays[2]
  assert.equal(edge.type,'actor')
  assert.equal(edge.part,7)
  assert.equal(edge.sphere,1)
  close(edge.distance,3.9)
  assert.equal(w.actors[1].health,100)
  assert.equal(w.combat.count,1)
  assert.equal(w.clock.tick,0)
  assert.equal(w.lastHit,undefined)
  assert.deepEqual(w.events,[])
  for(const bad of [null,[],Array(65).fill(ray),[ray,{...ray,radius:-1}],[{...ray,to:ray.from}],
    [{...ray,from:[Infinity,1,1]}],[{...ray,ignore:'0'}]]){
    assert.throws(()=>w.trace(bad))
  }
  assert.deepEqual(request(1),open)
  w.advance(dt)
  assert.equal(hit(w).shot,1)
  assert.equal(hit(w).sphere,edge.sphere)
  assert.equal(hit(w).target,edge.target)
  hit(w).point.forEach((v,k)=>close(v,edge.point[k]))
  assert.deepEqual(hit(w).normal,edge.normal)
  assert.equal(shoot(w),2)
})
