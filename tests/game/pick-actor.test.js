import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {METRIC_KEY} from '../../engine/game/map.js'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createPickFrames} from '../../engine/game/pick.js'

// CPU draw metadata only. Reverse asset sort order relative to actor IDs.
const assets=new Map([
  [METRIC_KEY,{id:1,count:384,radius:780,pairs:true}],
  ['body',{id:3,count:512,radius:220}],
  ['second',{id:2,count:512,radius:220}]
])
const centre=[.5,.5],dt=1/120
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-6,a+' vs '+b)
const body=(z,other={})=>({key:'body',position:[0,0,z],motor:{height:2},radius:.5,scale:.01,...other})
function setup(actors,config={}){
  // The lens origin and each target centre have world Y=1. The square
  // 90-degree projection maps an X/Z slope of .25 to u=.625.
  const w=createWorld({actors,player:{motor:{height:1/.88}},
    camera:{fov:Math.PI/2,far:64},comfort:{intensity:0},
    boxes:[{min:[-32,-1,-32],max:[32,0,32]}],...config})
  const frames=createPickFrames(w.actors),plan=createDrawPlan()
  function begin(alpha=1,pointBudget=10000){
    w.frame(alpha)
    const v=frames.begin(w.map,w.clock.tick,alpha,512,512)
    const {frame,items}=plan(assets,512,512,w.camera,w.instances,{pointBudget})
    v.capture(frame,items)
    return v
  }
  function submit(alpha,pointBudget){frames.complete(begin(alpha,pointBudget))}
  function read(points=[centre],options={}){
    return frames.read(w.map,{op:'pick',expectedVersion:0,actors:true,points,layers:8,...options}).picks
  }
  return {w,begin,complete:frames.complete,submit,read}
}
const ring=()=>body(-4,{parts:[{id:7,anchor:[0,0,0],radius:200,spheres:[
  {anchor:[125,0,-100],radius:20},{anchor:[100,0,0],radius:25},
  {anchor:[100,0,0],radius:25},{anchor:[-100,0,0],radius:25}
]}]})

test('compound openings, nearest child, duplicate sphere and mixed metric depths',()=>{
  const {w,submit,read}=setup([ring(),body(-7)],{elements:[
    {id:'veil',center:[0,1,-1],dimensions:[2,2,.1],solid:false},
    {id:'wall',center:[0,1,-2],dimensions:[.4,2,.2]}
  ]})
  submit()
  const points=[centre,[.625,.5],[.375,.5]]
  const [middle,right,left]=read(points).map(p=>p.hits)
  assert.deepEqual(middle.map(h=>h.elementId??h.actor),['veil','wall',2])
  assert.equal(middle[2].type,'actor')
  assert.equal(middle[2].part,null)
  near(middle[2].depth,6.5)
  assert.deepEqual(right.map(h=>h.elementId??h.actor),['veil',1])
  assert.equal(right[1].part,7)
  assert.equal(right[1].sphere,1)
  assert.equal(left[1].sphere,3)
  const [ref]=w.trace([{from:[0,1,0],to:[4,1,-16],ignore:0}])
  assert.equal(right[1].actor,ref.target)
  near(right[1].depth,-ref.point[2])
  for(const field of ['point','normal'])ref[field].forEach((v,k)=>near(right[1][field][k],v))
  assert.deepEqual(read(points,{layers:1}).map(p=>p.hits[0].elementId),['veil','veil','veil'])
  assert.deepEqual(read(points,{actors:false}).map(p=>p.hits.map(h=>h.elementId)),
    [['veil','wall'],['veil'],['veil']])
  assert.throws(()=>read(points,{solidsOnly:true}),/pick/)
  assert.throws(()=>read(points,{actors:1}),/pick/)
})

test('exact ties use actor and part declaration order independently of draw batching',()=>{
  const parts=[9,2,6].map(id=>({id,anchor:[0,0,0],radius:50}))
  const {read,submit}=setup([body(-4,{parts}),body(-4,{key:'second'})])
  submit()
  const order=layers=>read([centre],{layers})[0].hits.map(h=>[h.actor,h.part])
  assert.deepEqual(order(8),[[1,9],[1,2],[1,6],[2,null]])
  assert.deepEqual(order(2),[[1,9],[1,2]])
})

test('only submitted actors can be picked, even if a closer unrendered body blocks a trace',()=>{
  const {w,submit,read}=setup([body(-5),body(-3,{key:'second'}),body(-1,{key:undefined})])
  submit()
  const ids=()=>read()[0].hits.map(h=>h.actor)
  assert.deepEqual(ids(),[2,1])
  assert.equal(w.trace([{from:[0,1,0],to:[0,1,-8],ignore:0}])[0].target,3)
  submit(1,1)
  assert.deepEqual(ids(),[2])
  submit()
  assert.deepEqual(ids(),[2,1])
})

test('the completed frame keeps its interpolated joint rather than a later physical or pending pose',()=>{
  const {w,begin,complete,submit,read}=setup([body(-4,{
    motion:[{name:'tip',firstPart:7}],
    parts:[{id:7,spheres:[{anchor:[-100,0,0],radius:20}]}],
    poses:[{driver:'cycle',period:2*dt,pose:{tip:{shift:[200,0,0]}}}]
  })],{poseInterpolation:true})
  w.advance(dt)
  submit(.5)
  const points=[centre,[.625,.5],[.375,.5]]
  const expected=read(points)
  assert.deepEqual(expected.map(p=>p.hits.length),[1,0,0])
  near(expected[0].hits[0].depth,3.8)
  assert.equal(w.trace([{from:[0,1,0],to:[0,1,-8],ignore:0}])[0].type,'clear')
  const previous=begin(0),next=begin(1)
  w.advance(dt).frame(1)
  const detached=read(points)
  detached[0].hits[0].point.fill(99)
  detached[0].hits[0].normal.fill(-8)
  assert.deepEqual(read(points),expected)
  complete(next)
  complete(previous)
  assert.deepEqual(read(points).map(p=>p.hits.length),[0,1,0])
})

test('a destroyed compound part disappears on new capture, not retroactively',()=>{
  const {w,submit,begin,complete,read}=setup([body(-4,{parts:[
    {id:7,health:5,spheres:[{anchor:[0,0,50],radius:15}]},
    {id:8,anchor:[0,0,0],radius:20}
  ]})])
  submit()
  const parts=()=>read()[0].hits.map(h=>h.part)
  assert.deepEqual(parts(),[7,8])
  w.combat.fire({owner:0,origin:[0,1,0],direction:[0,0,-1],damage:5})
  w.advance(dt)
  assert.equal(w.events.find(e=>e.type==='break').part,7)
  // Allow the short detachment effect to finish before the next capture.
  for(let i=0;i<5;i++)w.advance(8*dt)
  const next=begin()
  assert.deepEqual(parts(),[7,8])
  complete(next)
  assert.deepEqual(parts(),[8])
})

test('orthographic selection includes a submitted XY player and translates rays parallel to Z',()=>{
  const {submit,read}=setup([body(0,{position:[1,0,0],radius:.25})],{
    dimension:2,player:body(0,{key:'second',radius:.25}),camera:{orthoHeight:4,distance:10}
  })
  submit()
  const [player,target,empty]=read([centre,[.75,.5],[.625,.5]])
  assert.equal(player.hits[0].actor,0)
  assert.equal(target.hits[0].actor,1)
  near(target.hits[0].depth,9.75)
  near(target.hits[0].point[0],1)
  assert.deepEqual(empty.hits,[])
})

test('perspective point, normal and camera depth agree with 384 end-pose physical rays',()=>{
  const actors=Array.from({length:12},(_,i)=>{
    const depth=4+3*Math.floor(i/4)
    const position=[(i%4-1.5)*1.25,0,-depth]
    const yaw=.17*i
    if(i%3===0)return body(-depth,{position,yaw})
    return body(-depth,{position,yaw,parts:[
      {id:8,anchor:[-22,15,0],radius:28},
      {id:3,spheres:[{anchor:[19,42,20],radius:25},{anchor:[23,-2,-5],radius:23}]}
    ]})
  })
  const {w,read,submit}=setup(actors)
  w.advance(dt)
  submit()
  let seed=71,contacts=0,misses=0
  const uniform=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)+.5)/4294967296
  for(let n=0;n<24;n++){
    // The undeclared physical floor stays below every ray.
    const points=Array.from({length:16},()=>[.2+.6*uniform(),.5-.11*uniform()])
    const picks=read(points,{layers:1})
    const rays=points.map(([u,v])=>({from:[0,1,0],to:[64*(2*u-1),1+64*(1-2*v),-64],ignore:0}))
    const traces=w.trace(rays)
    for(const [i,ref] of traces.entries()){
      const [hit]=picks[i].hits
      if(ref.type==='clear'){
        assert.equal(hit,undefined)
        misses++
        continue
      }
      contacts++
      assert.equal(hit.type,'actor')
      assert.equal(hit.actor,ref.target)
      assert.equal(hit.part,ref.part)
      assert.equal(hit.sphere,ref.sphere??0)
      near(hit.depth,-ref.point[2])
      for(const field of ['point','normal'])ref[field].forEach((v,k)=>near(hit[field][k],v))
    }
  }
  assert.ok(contacts>50&&misses>50)
})
