import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// Analytic oracle, independent of the runtime's pose matrices, collision
// routines and RVP reader. Local units are mm. A moving probe can follow
// the joint translation, leaving a pure rotation in the relative frame.
const {sin,cos,asin,hypot,PI}=Math
const rad=PI/180,turn=160*rad,alpha=77.345*rad,L=24,pivot=[3,-5,2]
const polar=(r,a,z=0)=>[r*cos(a),r*sin(a),z]
const add=(v,u,f=1)=>v.map((x,k)=>x+u[k]*f)
const world=p=>add([0,.9,-4],add(p,pivot),.001)
const anchor=add(pivot,[L,0,0])
const blade={id:7,anchor,box:{halfSize:[2,.1,.4]}}
const ring={id:7,anchor,cylinder:{innerRadius:1.5,radius:2,halfHeight:.5}}
const probe=(p,r=0,shift=[0,0,0])=>({from:world(p),to:world(add(p,shift)),radius:r*.001,ignore:0})
const close=(v,w,eps)=>assert.ok(Math.abs(v-w)<=eps,v+' vs '+w+' ± '+eps)
const vector=(v,w,eps)=>w.forEach((x,i)=>close(v[i],x,eps))

function scene(part,{hz=120,shift=[0,0,0],extras=0,continuous=true,poseInterpolation=false}={}){
  const actor={continuous,scale:.001,position:[0,0,-4],parts:[part],
    motion:[{name:'pin',firstPart:7,pivot}],
    poses:[{driver:'cycle',period:2/hz,pose:{pin:{rotate:[0,0,160],shift}}}]}
  return createWorld({clock:{hz},poseInterpolation,boxes:[{min:[-32,-1,-32],max:[32,0,32]}],
    actors:[actor,...Array.from({length:extras},(_,k)=>({position:[k+1,0,-6]}))]})
}

function contact(h,q,theta,hz,normal,local){
  const u=theta/turn
  assert.deepEqual([h.type,h.target,h.part],['actor',1,7])
  close(h.fraction,u,1e-5)
  close(h.time,u/hz,1e-5/hz)
  const d=add(q.to,q.from,-1),position=add(q.from,d,u)
  close(h.distance,hypot(...d)*u,1e-6)
  vector(h.position,position,1e-6)
  vector(h.normal,normal,.0005)
  vector(h.point,add(position,normal,-q.radius),1e-6)
  vector(h.local,local,.001)
}

test('eccentric thin blade hits off the chord between two clear poses at 30 through 240 Hz',()=>{
  for(const hz of [30,60,120,240]){
    const w=scene(blade,{hz,extras:14,poseInterpolation:hz===60})
    const p=polar(L,alpha)
    // The true arc reaches y=24. Its endpoints and their enclosing
    // spheres stay below y=11. This also probes the hierarchical cull.
    const axis={from:world(add(p,[0,0,1])),to:world(add(p,[0,0,-1])),ignore:0}
    assert.equal(w.trace([axis])[0].type,'clear')
    w.advance(1/hz)
    assert.equal(w.trace([axis])[0].type,'clear')
    for(const r of [0,.15]){
      const q=probe(p,r),delta=asin((.1+r)/L),theta=alpha-delta
      const h=w.sweep([q])[0]
      contact(h,q,theta,hz,[-sin(theta),cos(theta),0],add(pivot,[L*cos(delta),.1,0]))
      w.frame(.87).frame(.13)
      assert.deepEqual(w.sweep([q])[0],h)
    }
    const back=w.advance(1/hz).sweep([probe(p)])[0]
    close(back.fraction,(turn-alpha-asin(.1/L))/turn,1e-5)
  }
})

test('eccentric bore has two walls and an open middle, with simultaneous XYZ translation',()=>{
  const shift=[6,-4,2],hz=90,w=scene(ring,{hz,shift}).advance(1/hz)
  for(const r of [0,.25]){
    const p=polar(L,alpha),q=probe(p,r,shift)
    // First exterior contact when the chord between centres has length R+r.
    const delta=2*asin((2+r)/(2*L)),theta=alpha-delta
    const n=polar(1,alpha-delta/2+PI/2)
    contact(w.sweep([q])[0],q,theta,hz,n,add(anchor,polar(2,delta/2+PI/2)))
    // Starting at the initial bore centre leaves the probe inside the
    // void until the same chord reaches the inner radius minus r.
    const inside=probe([L,0,0],r,shift),entry=2*asin((1.5-r)/(2*L))
    contact(w.sweep([inside])[0],inside,entry,hz,polar(1,entry/2+PI/2),
      add(anchor,polar(1.5,-entry/2-PI/2)))
  }
})

test('neither the chord between poses nor a swept bounding sphere is a solid',()=>{
  for(const part of [blade,ring]){
    const w=scene(part).advance(1/120)
    const chord=polar(L*cos(turn/2),turn/2)
    const results=w.sweep([probe(chord,.2),probe(polar(L,alpha,.702),.2),probe([0,0,0])])
    assert.deepEqual(results.map(h=>h.type),['clear','clear','clear'])
  }
})

test('isolated tangency at a non-grid angle, plus and minus two micrometres',()=>{
  const w=scene(ring).advance(1/120)
  for(const r of [0,.2]){
    const d=L+2+r
    const [touch,miss,hit]=w.sweep([0,.002,-.002].map(gap=>probe(polar(d+gap,alpha),r)))
    assert.equal(touch.type,'actor')
    close(touch.fraction,alpha/turn,.0001)
    assert.equal(miss.type,'clear')
    assert.equal(hit.type,'actor')
    const rho=d-.002
    const delta=Math.acos((rho*rho+L*L-(2+r)**2)/(2*rho*L))
    close(hit.fraction,(alpha-delta)/turn,1e-5)
  }
})

test('a finite flight reaches the blade during a delayed subinterval, unlike the endpoint-only model',()=>{
  const hz=120,dt=1/hz,r=.05,delay=dt*.25,p=polar(L,alpha,-.15)
  const theta=alpha-asin((.1+r)/L)
  for(const continuous of [false,true]){
    const w=scene(blade,{hz,continuous})
    w.combat.fire({owner:0,origin:world(p),direction:[0,0,1],speed:.0006*hz,range:.002,
      delay,radius:r*.001,damage:13})
    w.advance(dt)
    const hit=w.events.find(e=>e.type==='hit')
    if(!continuous){assert.equal(hit,undefined);continue}
    assert.deepEqual([hit.target,hit.part,hit.damage],[1,7,13])
    close(hit.time,dt*theta/turn,1e-5*dt)
    close(hit.point[2],world(p)[2]+.0006*(theta/turn-.25),1e-6)
    vector(hit.normal,[-sin(theta),cos(theta),0],.0005)
  }
})
