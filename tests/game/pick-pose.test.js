import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createDrawPlan,packDrawInstances} from '../../engine/game/draw.js'
import {createPickFrames} from '../../engine/game/pick.js'

const dt=1/120
const assets=new Map([['target',{id:1,count:200,radius:180}]])
const boxes=[{min:[-20,-1,-20],max:[20,0,20]}]
const target={key:'target',position:[0,0,-6],scale:.01,
  motion:[
    {name:'mount',firstPart:2,pivot:[10,0,0]},
    {name:'arm',parent:'mount',firstPart:7,pivot:[20,0,-20]}
  ],
  poses:[{driver:'cycle',period:2*dt,pose:{mount:{rotate:[0,0,120]},arm:{scale:1.5}}}],
  parts:[{id:7,spheres:[{anchor:[-50,0,-20],radius:7},{anchor:[100,0,-20],radius:8}]}]}
const near=(x,y)=>assert.ok(Math.abs(x-y)<2e-6,x+' vs '+y)

// Use the packed shader inputs as the reference. Joint transforms use rows,
// the instance basis uses columns. The fixtures have uniform joint scales.
function project(frame,data,bones,i,part,{anchor,radius}){
  let local=anchor
  for(let j=0;j<data[i+18];j++){
    const b=16*(data[i+17]+j)
    if(part<bones[b+12]||part>bones[b+13])continue
    local=[b,b+4,b+8].map(k=>bones[k]*anchor[0]+bones[k+1]*anchor[1]+bones[k+2]*anchor[2]+bones[k+3])
    radius*=Math.hypot(bones[b],bones[b+1],bones[b+2])
    break
  }
  const scale=data[i+16],center=[0,1,2].map(k=>
    data[i+3+4*k]+scale*(local[0]*data[i+k]+local[1]*data[i+4+k]+local[2]*data[i+8+k]))
  // Both test cameras face -Z. A ray through the projected centre has
  // a known entry point even when the object is well off the screen axis.
  const ortho=frame[14]===1,delta=center.map((v,k)=>v-frame[3+4*k])
  const w=ortho?1:-delta[2]
  const uv=[.5+.5*delta[0]*frame[12]/w,.5-.5*delta[1]*frame[13]/w]
  const normal=ortho?[0,0,1]:delta.map(v=>-v/Math.hypot(...delta))
  const point=center.map((v,k)=>v+normal[k]*radius*scale)
  return {uv,point,normal,depth:frame[11]-point[2]}
}

function session(options){
  const w=createWorld({boxes,comfort:{intensity:0},poseInterpolation:true,...options})
  const views=createPickFrames(w.actors),plan=createDrawPlan()
  const data=new Float32Array(64),bones=new Float32Array(32)
  function draw(alpha){
    w.frame(alpha)
    const {frame,items,stats}=plan(assets,800,600,w.camera,w.instances)
    packDrawInstances(items,data,bones,stats)
    return {frame,items}
  }
  function submit(alpha){
    const tick=w.clock.tick,ticket=views.begin(w.map,tick,alpha,800,600)
    const {frame,items}=draw(alpha)
    ticket.capture(frame,items)
    const probes=[]
    for(let i=0;i<items.length;i++){
      const a=w.actors.find(a=>a.visual===items[i].instance)
      for(const p of a.spec.parts){
        const volumes=p.spheres??[p]
        for(const [sphere,q] of volumes.entries())probes.push({actor:a.id,part:p.id,sphere,
          ...project(frame,data,bones,32*i,p.id,q)})
      }
    }
    assert.equal(probes.length,2)
    return {ticket,probes,tick,alpha}
  }
  function read({probes,tick,alpha}){
    const r=views.read(w.map,{op:'pick',expectedVersion:0,actors:true,points:probes.map(p=>p.uv),layers:8})
    assert.deepEqual([r.view.tick,r.view.alpha],[tick,alpha])
    for(const [i,p] of probes.entries()){
      const hits=r.picks[i].hits
      assert.equal(hits.length,1)
      const [h]=hits
      assert.deepEqual([h.type,h.actor,h.part,h.sphere],['actor',p.actor,p.part,p.sphere])
      near(h.depth,p.depth)
      for(let k=0;k<3;k++){
        near(h.point[k],p.point[k])
        near(h.normal[k],p.normal[k])
      }
    }
    return r
  }
  return {w,draw,submit,read,complete:s=>views.complete(s.ticket)}
}

function moving(poseInterpolation=true){
  const s=session({actors:[target],poseInterpolation})
  const a=s.w.actors[1]
  a.yaw=2*Math.PI/3
  a.motor.velocity[0]=6
  s.w.advance(dt)
  return s
}

test('pick follows the packed hierarchy, joint scale, body translation and yaw at the submitted alpha',()=>{
  for(const interpolate of [true,false]){
    const {w,submit,complete,read}=moving(interpolate)
    const a=w.actors[1],physical=structuredClone(a.parts)
    for(const alpha of [.5,1,0,.25,.75,.5]){
      const s=submit(alpha)
      complete(s)
      read(s)
      assert.deepEqual(a.parts,physical)
      assert.equal(w.clock.tick,1)
    }
  }
})

test('a shrinking joint uses its displayed radius even when the collision sweep retains a larger one',()=>{
  const {w,submit,complete,read}=moving()
  const a=w.actors[1]
  a.yaw=0
  w.advance(dt)
  // The second tick scales the joint from 1.5 to 1. The previous radius
  // is deliberately retained for continuous collision detection.
  near(a.parts[0].spheres[1].radius,.12)
  for(const alpha of [1,.75,.5,.25,0]){
    const s=submit(alpha)
    complete(s)
    read(s)
  }
  near(a.parts[0].spheres[1].radius,.12)
})

test('two pending picks retain separate poses after the rig, camera and draw buffers are reused',()=>{
  const {w,draw,submit,complete,read}=moving()
  const first=submit(.5)
  complete(first)
  const a=submit(.25),b=submit(.75)
  w.actors[1].yaw=-.8
  w.advance(3*dt,()=>({x:1,yaw:.3}))
  draw(.9)
  w.frame(0)
  read(first)
  complete(a)
  const result=read(a)
  result.picks[0].hits[0].point.fill(50)
  result.picks[1].hits[0].normal.fill(-10)
  read(a)
  w.advance(dt).frame(.4)
  complete(b)
  read(b)
})

test('XY selects the displayed player and a static unrigged actor sharing its asset',()=>{
  const {w,submit,complete,read}=session({dimension:2,camera:{orthoHeight:6},
    player:{key:'target',position:[1,0,3],scale:.01,parts:[{id:3,anchor:[20,30,0],radius:9}]},
    actors:[{key:'target',position:[-1,0,3],scale:.02,parts:[{id:3,anchor:[-15,12,0],radius:8}]}]})
  w.advance(dt,()=>({x:1,yaw:Math.PI/2}))
  const s=submit(.35)
  complete(s)
  const result=read(s)
  assert.equal(result.view.projection,'orthographic')
  assert.deepEqual(result.picks.map(p=>p.hits[0].actor).sort(),[0,1])
})
