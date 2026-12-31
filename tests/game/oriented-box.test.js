import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createRig} from '../../engine/game/animation.js'
import {createOrientedBox,updateOrientedBox,orientedBoxTime,orientedBoxNormal} from '../../engine/game/oriented-box.js'

const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol,a+' != '+b)
function nearVector(v,ref,tol){
  for(let k=0;k<3;k++)close(v[k],ref[k],tol)
}
function hit(shape,position,delta,radius=0,limit=1,from=1,span=0){
  const shot={position,delta,radius,from,span}
  const t=orientedBoxTime(shot,limit,shape)
  if(t===Infinity)return null
  shot.best=t
  shot.position=position.map((x,i)=>x+t*delta[i])
  return {t,normal:orientedBoxNormal(shot,shape,[0,0,0])}
}

test('oriented box validates local dimensions, scale and composed shear',()=>{
  for(const halfSize of [undefined,1,[1,1],[1,1,1,1],[1,,,],[1,0,1],[1,-1,1],[1,'1',1],[1,Infinity,1],[1,NaN,1]])
    assert.throws(()=>createOrientedBox({halfSize},1),/halfSize/)
  for(const scale of [0,NaN,Infinity,-1,'1',Number.MAX_VALUE])
    assert.throws(()=>createOrientedBox({halfSize:[1,1,1]},scale),/halfSize/)
  assert.throws(()=>createOrientedBox({halfSize:[1,1,1],shift:1},1),/halfSize/)
  const geometry=createOrientedBox({halfSize:[1,2,3]},1)
  const rig=createRig([{name:'root',firstPart:0,scale:[2,1,1]},
    {firstPart:1,parent:'root',rotate:[0,0,45]}])
  assert.throws(()=>updateOrientedBox(geometry,rig,1,1,0),/shear/)
  updateOrientedBox(geometry,rig,2,1,0)
  nearVector(geometry.max,[1,2,3])
})

test('rig pivot holds the contact on a thin arm through 61 poses and three scales',()=>{
  const rig=createRig([{name:'arm',firstPart:2,pivot:[480,0,25]}])
  for(const scale of [.00001,.00002,.002]){
    const geometry=createOrientedBox({halfSize:[110,9,5]},scale)
    for(let i=0;i<=60;i++){
      rig.sample([{pose:{arm:{rotate:[0,0,i]}}}])
      updateOrientedBox(geometry,rig,2,1,0)
      const shape={geometry,center:rig.point(2,[370,0,30]).map(x=>x*scale)}
      const angle=Math.PI*i/180,c=Math.cos(angle),s=Math.sin(angle)
      const ray=y=>hit(shape,[(480-215*c-y*s)*scale,(-215*s+y*c)*scale,100*scale],[0,0,-200*scale])
      const front=ray(8.99)
      close(front.t,65/200)
      nearVector(front.normal,[0,0,1])
      assert.equal(ray(9.01),null)
    }
  }
})

test('nonuniform joint and actor yaw compose, preserving camera-depth units',()=>{
  const geometry=createOrientedBox({halfSize:[2,3,4]},.1)
  const rig=createRig([{firstPart:9,scale:[1,3,.5],rotate:[0,0,90]}])
  const yaw=.47,c=Math.cos(yaw),s=Math.sin(yaw)
  const shape={geometry,center:[1,2,3]}
  updateOrientedBox(geometry,rig,9,c,s)
  nearVector(geometry.max,[.2,.9,.2])
  const shot=limit=>hit(shape,[1+5*c,2,3+5*s],[-2*c,0,-2*s],0,limit)
  assert.equal(shot(2),null)
  close(shot(4).t,2.05)
  nearVector(shot(4).normal,[c,0,s])
  assert.equal(hit(shape,[1,2,3],[0,-1,0]).t,0)
})

test('swept spheres distinguish rounded edges and corners from expanded slabs',()=>{
  const shape={geometry:createOrientedBox({halfSize:[1,1,1]},1),center:[0,0,0]}
  const drop=(x,y)=>hit(shape,[x,y,3],[0,0,-4],.5)
  assert.equal(drop(1.4,1.4),null)
  const edge=drop(1.3,0)
  close(edge.t,.4)
  nearVector(edge.normal,[.6,0,.8])
  const corner=drop(1.3,1.2)
  close(corner.t,(2-Math.sqrt(.12))/4)
  nearVector(corner.normal,[.6,.4,Math.sqrt(.48)])
  const tangent=drop(1.5,0)
  close(tangent.t,.5,1e-7)
  nearVector(tangent.normal,[1,0,0],1e-6)
  assert.equal(drop(1.500001,0),null)
})

test('moving box uses the correct fractional tick for first contact and normal',()=>{
  const shape={geometry:createOrientedBox({halfSize:[1,.5,.5]},1),
    previousCenter:[-2,0,0],center:[2,0,0]}
  const query=hit(shape,[2,0,0],[-2,0,0],.25,1,.25,.5)
  close(query.t,1.75/4)
  nearVector(query.normal,[1,0,0])
  assert.equal(hit(shape,[2,0,0],[-2,0,0],.25,.4,.25,.5),null)
})

test('world trace stays read-only and agrees with real projectile on a rotated box',()=>{
  const world=createWorld({boxes:[{min:[-10,-1,-10],max:[10,0,10]}],
    actors:[{position:[0,0,-4],scale:.01,motion:[{firstPart:2,rotate:[0,0,90]}],
      parts:[{id:2,anchor:[0,0,0],box:{halfSize:[80,12,10]},multiplier:2}]}]})
  const part=world.actors[1].parts[0],before=structuredClone(part)
  const ray=x=>({from:[x,1.3,0],to:[x,1.3,-8],ignore:0,radius:.05})
  const [outside,inside]=world.trace([ray(.18),ray(.15)])
  assert.deepEqual(part,before)
  assert.equal(outside.type,'clear')
  assert.equal(inside.part,2)
  close(inside.distance,3.86)
  nearVector(inside.normal,[.6,0,.8])
  world.combat.fire({owner:0,origin:ray(.15).from,direction:[0,0,-1],radius:.05,speed:960,damage:5})
  world.advance(1/120)
  const event=world.events.find(e=>e.type==='hit')
  assert.equal(event.part,2)
  assert.equal(event.target,1)
  assert.equal(event.damage,10)
  nearVector(event.normal,inside.normal)
  nearVector(event.point,inside.point)
  close(event.time,inside.distance/960)
})
