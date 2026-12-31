import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createPickFrames,validatePick} from '../../engine/game/pick.js'
import {loadProbe} from '../../engine/game/probe.js'
import {METRIC_KEY} from '../../engine/game/map.js'

const assets=new Map([['instrument',{id:1,count:16384,radius:960}],
  [METRIC_KEY,{id:2,count:1728,radius:780,pairs:true}]])
const center=[.5,.5]
const checkPoint=(a,b)=>a.forEach((v,k)=>assert.ok(Math.abs(v-b[k])<1e-8,v+' != '+b[k]))
function session(config){
  const w=createWorld(config,{deferRigs:true})
  const frames=createPickFrames(w.actors),plan=createDrawPlan()
  function begin(alpha=1,omit=false){
    w.frame(alpha)
    const result=plan(assets,800,450,w.camera,w.instances)
    const slot=frames.begin(w.map,w.clock.tick,alpha,800,450)
    slot.capture(result.frame,omit?[]:result.items)
    return {slot,f:result.frame.slice()}
  }
  function submit(...args){
    const {slot,f}=begin(...args)
    frames.complete(slot)
    return f
  }
  const read=(op,fields)=>frames.read(w.map,{op,actors:true,expectedVersion:w.map.version,...fields})
  return {w,begin,submit,finish:frames.complete,
    locate:(targets,extra)=>read('locate',{targets,...extra}).locations,
    pick:(points,extra)=>read('pick',{points,layers:8,...extra}).picks}
}

test('probe hub is in the open doorway, visible through the opening and covered by lowering its lintel',async()=>{
  const {w,submit,locate,pick}=session((await loadProbe()).config)
  submit()
  assert.equal(pick([center],{actors:false})[0].hits.length,0)
  const hub=pick([center])[0].hits[0]
  assert.deepEqual([hub.type,hub.actor,hub.part],['actor',1,0])
  const aim=[{actor:1,part:0,sphere:hub.sphere}]
  const ray={from:w.camera.position.slice(),to:[0,w.camera.position[1],-15],ignore:0}
  const [ref]=w.trace([ray])
  assert.equal(ref.sphere,hub.sphere)
  checkPoint(ref.point,hub.point)
  const initial=locate(aim)[0]
  assert.equal(initial.front.actor,1)
  assert.equal(initial.front.part,0)
  assert.deepEqual(pick([initial.uv])[0].hits[0],initial.front)
  w.editElements([{id:'threshold',set:{opening:{height:1.15}}}])
  assert.throws(()=>locate(aim),/completed/)
  submit()
  const back=locate(aim)[0]
  assert.equal(back.status,'covered')
  assert.equal(back.front.elementId,'crown')
  assert.equal(back.front.parent,'threshold')
  assert.equal(back.front.solid,false)
  const wall=pick([initial.uv])[0].hits.find(h=>h.solid)
  assert.equal(wall.elementId,'threshold')
  assert.equal(wall.component,2)
  assert.equal(w.trace([ray])[0].elementId,'threshold')
  assert.equal(pick([center])[0].hits.at(-1).part,0)
  w.restoreElements('undo',1)
  submit()
  assert.deepEqual(locate(aim)[0],initial)
  assert.equal(w.clock.tick,0)
  assert.deepEqual(w.events,[])
})

test('old pose, new part loss, absent bodies and reused draw slots stay distinct',async()=>{
  const {config}=await loadProbe()
  config.player.yaw=.096
  config.player.pitch=.0064
  const {w,begin,finish,submit,locate}=session(config)
  const target={actor:1,part:1,sphere:3}
  submit()
  const original=locate([target])[0]
  assert.equal(original.status,'clear')
  const old=begin().slot
  w.advance(1/120,()=>({yaw:.096,pitch:.0064,fire:true}))
  assert.equal(w.events.find(e=>e.type==='break').part,1)
  const lost=begin().slot
  finish(old)
  assert.deepEqual(locate([target])[0],original)
  finish(lost)
  const targets=[target,{actor:1,part:1,sphere:63},{actor:1,part:97},{actor:0},{actor:99}]
  assert.deepEqual(locate(targets).map(x=>x.status),['inactive','missing','missing','notSubmitted','missing'])
  submit(.5,true)
  assert.equal(locate([target])[0].status,'notSubmitted')
  submit(.75)
  assert.equal(locate([target])[0].status,'inactive')
})

test('mixed target selectors are explicit and unknown actors stay missing in a geometry-only view',()=>{
  const req={op:'locate',actors:true,expectedVersion:0,targets:[{actor:0}]}
  for(const entry of [{id:'room',actor:1},{actor:-1},{actor:1,component:0},{actor:1,sphere:64},
    {actor:1,sphere:'1'},{actor:2,part:.5},{actor:null},{actor:'1'},{actor:0,face:'top'}]){
    assert.throws(()=>validatePick({...req,targets:[entry]}),/pick/)
  }
  for(const extra of [{actors:false},{actors:1},{points:[center]},{actors:undefined}]){
    assert.throws(()=>validatePick({...req,...extra}),/pick/)
  }
  const m=createWorld().map,frames=createPickFrames(),v=frames.begin(m,0,0,800,450)
  v.capture(createDrawPlan()(assets,800,450,{},[]).frame,[])
  frames.complete(v)
  const r=frames.read(m,req)
  assert.equal(r.view.actors,0)
  assert.equal(r.locations[0].status,'missing')
})

test('body without parts resolves by null or omitted part, and can hide a metric sample',()=>{
  const {submit,locate}=session({actors:[{key:'instrument',position:[0,0,-3],radius:1}],
    elements:[{id:'rear',center:[0,.9,-6],dimensions:[2,2,.2]}]})
  submit()
  const targets=[{actor:1},{actor:1,part:null,sphere:0},{id:'rear'}]
  const [a,b,rear]=locate(targets)
  assert.deepEqual(a,b)
  assert.equal(a.status,'clear')
  assert.equal(a.front.part,null)
  assert.equal(rear.status,'covered')
  assert.equal(rear.front.actor,1)
  assert.equal(locate([{id:'rear'}],{actors:false})[0].status,'clear')
})

// Test the lazy broad phase against every transformed sphere. A tiny
// authored parent cannot prune a child. Parent/child non-uniform scales
// and rotations introduce shear, and a different frame is sampled each time.
for(const dimension of [2,3])test('group bounds match 1024 brute force rays in '+dimension+'D',()=>{
  const spheres=Array.from({length:64},(_,i)=>({
    anchor:[(i%8-3.5)*75,((i>>3)-3.5)*90,((i*7)%11-5)*22],radius:10+(i*19)%46}))
  const actor={key:'instrument',scale:.002,position:[1,0,dimension===2?0:-6],
    parts:[{id:7,anchor:[0,0,0],radius:.01,spheres}],
    motion:[{name:'root',firstPart:0,scale:[1.7,.58,1.3],rotate:[10,23,17]},
      {name:'wing',parent:'root',firstPart:7,rotate:[11,18,6],scale:[.85,1.1,.92]}],
    poses:[{driver:'cycle',period:.37,pose:{wing:{shift:[35,17,5],rotate:[0,65,41]}}}]}
  const {w,submit,pick,locate}=session({dimension,actors:[actor],poseInterpolation:true,
    boxes:[{min:[-10,-1,-10],max:[10,0,10]}]})
  for(let turn=0;turn<64;turn++){
    w.advance(1/120)
    const f=submit(turn%9/8)
    const v=w.actors[1].visual,r=v.rig.stretch(7)*v.scale
    const ref=spheres.map(s=>{
      const pos=v.rig.point(7,s.anchor)
      return {p:pos.map((x,k)=>v.position[k]+v.scale*x),r:r*s.radius}
    })
    const targets=Array.from({length:16},(_,i)=>({actor:1,part:7,sphere:(turn*11+i)%64}))
    const projected=locate(targets)
    const hits=pick(projected.map(e=>e.uv))
    for(const [i,l] of projected.entries()){
      checkPoint(l.point,ref[targets[i].sphere].p)
      const x=(l.uv[0]*2-1)/f[12],y=(1-l.uv[1]*2)/f[13]
      const o=[f[3]+(f[14]?x:0),f[7]+(f[14]?y:0),f[11]]
      const d=f[14]?[0,0,-1]:[x,y,-1],a=d.reduce((s,n)=>s+n*n,0)
      let best=Infinity,index
      for(const [j,{p,r}] of ref.entries()){
        const delta=p.map((n,k)=>n-o[k])
        const t=delta.reduce((s,n,k)=>s+n*d[k],0)/a
        const squared=delta.reduce((s,n,k)=>s+(n-t*d[k])**2,0)
        if(squared>r*r)continue
        const entry=t-Math.sqrt((r*r-squared)/a)
        if(entry<best){best=entry;index=j}
      }
      const hit=hits[i].hits[0]
      assert.equal(hit.sphere,index)
      assert.ok(Math.abs(hit.depth-best)<1e-8)
      assert.deepEqual(hit,l.front)
      assert.equal(l.status,l.sphere===index?'clear':'covered')
    }
  }
})

test('a native kick moves the sampled RVP rib once without advancing the score on repeated reads',async()=>{
  const {config}=await loadProbe(),dt=1/120
  config.music={timing:{hits:{kick:[2*dt]}}}
  config.actors[0].poses=[{signal:'kick',pose:{rib1:{shift:[0,100,0]}}}]
  const {w,locate,submit}=session(config)
  const target=[{actor:1,part:1,sphere:7}]
  w.advance(dt)
  submit(1)
  const base=locate(target)[0].point
  w.advance(dt)
  const emitted=w.events.slice()
  assert.equal(w.score.hits.kick,1)
  for(const alpha of [0,.5,1,.25,.75]){
    submit(alpha)
    const result=locate(target)
    checkPoint(result[0].point,[base[0],base[1]+100*w.actors[1].scale*alpha,base[2]])
    for(let i=0;i<30;i++)assert.deepEqual(locate(target),result)
    assert.equal(w.score.hits.kick,1)
    assert.equal(w.clock.tick,2)
    assert.deepEqual(w.events,emitted)
  }
  w.advance(dt)
  assert.equal(w.score.hits.kick,0)
})
