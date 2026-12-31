// Memory-only integration checks. Presentation cadence is independent of
// physics. Input and map changes below land at shared half-second boundaries.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {loadProbe} from '../../engine/game/probe.js'
import {createDrawPlan,packDrawInstances} from '../../engine/game/draw.js'
import {createPickFrames} from '../../engine/game/pick.js'
import {METRIC_KEY} from '../../engine/game/map.js'

const assets=new Map([['instrument',{id:1,count:16384,radius:960}],
  [METRIC_KEY,{id:2,count:1728,radius:780,pairs:true}]])
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y)
const rates=[30,60,120,144]

test('a live preview, guarded refusal, narrowing, undo, walk and hit agree at four display rates',async()=>{
  const {config}=await loadProbe()
  const routes=[{id:'gate',points:[[0,0,0],[0,0,-7]]}]
  function run(rate){
    const w=createWorld(config),frames=createPickFrames(w.actors),plan=createDrawPlan()
    const command=(op,fields)=>dispatch(w,{op,expectedVersion:w.map.version,...fields})
    function pick(){
      w.frame()
      const {frame,items}=plan(assets,800,450,w.camera,w.instances)
      const view=frames.begin(w.map,w.clock.tick,w.clock.alpha,800,450)
      view.capture(frame,items)
      frames.complete(view)
      return frames.read(w.map,{op:'pick',actors:true,expectedVersion:w.map.version,points:[[.5,.5]]}).picks[0].hits[0]
    }
    const original=w.map,stem=pick()
    assert.equal(stem.actor,1)
    const changes=[{id:'threshold',set:{opening:{width:.5}}}]
    const check=command('preview',{changes,routes})
    assert.equal(check.before[0].pass,true)
    assert.equal(check.pass,false)
    assert.throws(()=>command('edit',{changes,routes}),/blocked/)
    assert.equal(w.map,original)
    const narrow=command('edit',{changes})
    assert.ok(narrow.changed.some(x=>x.id==='r-seal'))
    assert.ok(!narrow.changed.some(x=>x.id==='floor'))
    const saved=w.map
    assert.throws(()=>command('edit',{changes:[{id:'threshold',set:{opening:{width:-1}}}]}),/opening/)
    assert.throws(()=>command('edit',{changes,expectedVersion:0}),/stale/)
    assert.equal(w.map,saved)
    assert.deepEqual(pick(),stem) // Sight still clears a slot narrower than the body.
    const positions=[],events=[]
    function play(halfSeconds,input){
      for(let f=0;f<rate*halfSeconds/2;f++){
        w.advance(1/rate,input).frame()
        for(const e of w.events)events.push([e.type,e.tick,e.shot,e.part,e.sphere])
      }
      positions.push(w.player.motor.position.slice())
    }
    const forward=()=>({z:1})
    play(3,forward)
    assert.deepEqual(positions[0],check.routes[0].position)
    assert.equal(command('undo',{routes}).pass,true)
    assert.deepEqual(w.map.elements,original.elements)
    play(1,forward)
    play(1)
    assert.ok(positions[2][2]<-6)
    const aim=pick()
    assert.equal(aim.actor,1)
    assert.equal(aim.part,0)
    play(1,(_,tick)=>({fire:tick===301}))
    const final=command('state',{hits:true})
    assert.equal(final.tick,360)
    assert.equal(final.dropped,0)
    assert.equal(final.lastHit.part,aim.part)
    assert.equal(final.lastHit.target,aim.actor)
    assert.equal(final.ammo,7)
    assert.equal(final.actors[0].health,75)
    assert.equal(w.actors[1].visual.partImpacts.length,1)
    return {events,positions,aim,pose:[...w.actors[1].visual.rig.matrices]}
  }
  const reference=run(120)
  for(const rate of rates)if(rate!==120)assert.deepEqual(run(rate),reference)
})

test('interpolated rapid fire keeps a packed fracture through refresh and fatal handoff',async()=>{
  const {config}=await loadProbe()
  const plan=createDrawPlan(),data=new Float32Array(32),joints=new Float32Array(16*16)
  const trigger=()=>({fire:true})
  function packed(w,alpha){
    const v=w.frame(alpha).instances.find(x=>x.key==='instrument')
    assert.ok(v)
    const {items,stats}=plan(assets,800,450,w.camera,[v])
    packDrawInstances(items,data,joints,stats)
    assert.equal(stats.partImpacts+(data[24]>0?1:0),1,'tick '+w.clock.tick+' alpha '+alpha)
    return data[24]>0?data[24]:joints[data[25]*16+4]
  }
  for(const rate of rates){
    const w=createWorld(config),hits=[]
    for(let i=0;i<rate;i++){
      w.advance(1/rate,trigger)
      for(const e of w.events)if(e.type==='hit')hits.push(e.tick)
      if(w.clock.tick>1)assert.ok(packed(w,w.clock.alpha)>0)
    }
    assert.deepEqual(hits,[1,29,58,87])
    assert.equal(w.clock.dropped,0)
  }
  const w=createWorld(config)
  for(let i=0;i<29;i++)w.advance(1/120,trigger)
  for(const alpha of [.9,.5,.9])near(packed(w,alpha),alpha===.5?.2375:.1/120)
  for(let i=29;i<87;i++)w.advance(1/120,trigger)
  for(const alpha of [.9,.1,.9]){
    near(packed(w,alpha),alpha===.1?.2375:.5/120)
    assert.equal(data[24]>0,alpha===.9)
  }
  assert.equal(w.actors[1].health,0)
})

test('multiple replacements in one step preserve the past without retaining it into the next step',()=>{
  const dt=1/120
  for(const partFractures of [false,true]){
    const w=createWorld({poseInterpolation:true,actors:[{key:'target',partFractures,scale:.01,
      position:[0,0,-2],parts:[{id:7,anchor:[0,0,0],radius:50}]}]})
    function shoot(delay){
      w.combat.fire({owner:0,origin:[0,.9,0],direction:[0,0,-1],delay:delay*dt})
    }
    shoot(0)
    w.advance(dt)
    for(const t of [.2,.45,.8])shoot(t)
    w.advance(dt)
    const v=w.actors[1].visual
    for(const [alpha,age] of [[.9,.1],[.3,.1],[.1,1.1],[.75,.3],[.99,.19]]){
      w.frame(alpha)
      near((partFractures?v.partImpacts[0]:v.impact).age,age*dt)
    }
    w.advance(dt).frame(0)
    near((partFractures?v.partImpacts[0]:v.impact).age,.2*dt)
  }
})
