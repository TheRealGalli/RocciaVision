import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createRig} from '../../engine/game/animation.js'
import {createOrientedBox,updateOrientedBox} from '../../engine/game/oriented-box.js'
import {prepareVision} from '../../engine/game/vision.js'

const {sin,cos,hypot,PI}=Math
const axes=[[2/3,-1/3,2/3],[2/3,2/3,-1/3],[-1/3,2/3,2/3]]
const halfSize=[80,13,4]
const anchor=[-110,58,27],pivot=[31,7,9],shift=[-18,23,71]
const add=(a,b,t=1)=>a.map((v,k)=>v+b[k]*t)
const yaw=([x,y,z],a)=>[x*cos(a)-z*sin(a),y,x*sin(a)+z*cos(a)]
const roll=([x,y,z],a)=>[x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),z]
function close(v,target,tol=1e-10){
  assert.ok(Math.abs(v-target)<=tol,v+' vs '+target)
}
function near(v,target,tol){
  assert.equal(v.length,target.length)
  v.forEach((x,k)=>close(x,target[k],tol))
}

test('recognised frame must be orthonormal, finite, right-handed and complete',()=>{
  const [a,b,c]=axes
  for(const rows of [null,[],[a,b],[a,b,c,c],[,b,c],[a,a,c],[a,b,a],[a,c,b],[[0,0,0],b,c],
    [[1,2],b,c],[[1,0,0,0],b,c],[['1',0,0],b,c],[[NaN,0,0],b,c],[[1,,0],b,c],
    [[1,0,0],[.00001,1,0],[0,0,1]],[[1,0,0],[0,1,0],[0,0,1.001]]])
    assert.throws(()=>createOrientedBox({halfSize,axes:rows},1),/axes/)
  const noisy=axes.map(v=>v.map(Math.fround))
  const g=createOrientedBox({halfSize,axes:noisy},.001)
  noisy[0].fill(0)
  near(g.axes,axes.flat())
  near(g.halfSize,[.08,.013,.004])
  for(const angle of [1,-.28,0]){
    updateOrientedBox(g,null,2,cos(angle),sin(angle))
    near(g.axes,axes.flatMap(v=>yaw(v,angle)))
  }
})

test('all six faces retain position, depth and normals through arbitrary rest axes, hinge and yaw',()=>{
  const angle=.83
  for(const scale of [.00002,.002])for(const degrees of [null,-56,90,137]){
    const a=degrees*PI/180,stretch=degrees===null?1:1.75
    const basis=axes.map(v=>yaw(roll(v,a),angle))
    const local=degrees===null?anchor:add(add(pivot,shift),roll(add(anchor,pivot,-1),a),stretch)
    const center=add([0,.9,-3],yaw(local,angle),scale)
    const motion=degrees===null?undefined:[{firstPart:2,pivot,shift,rotate:[0,0,degrees],scale:stretch}]
    const world=createWorld({actors:[{position:[0,0,-3],yaw:angle,scale,motion,
      parts:[{id:2,anchor,box:{halfSize,axes}}]}]})
    for(let i=0;i<3;i++)for(const sign of [-1,1]){
      const normal=basis[i].map(x=>x*sign)
      const point=add(center,normal,halfSize[i]*stretch*scale)
      const cast=(r,offset)=>world.trace([{ignore:0,radius:r,
        from:add(offset,normal,.4),to:add(offset,normal,-.1)}])[0]
      const r=scale*.5,h=cast(r,point)
      assert.deepEqual([h.target,h.part],[1,2])
      close(h.distance,.4-r,scale*.00003)
      near(h.point,point,scale*.00003)
      near(h.normal,normal,1e-6)
      const k=(i+1)%3
      const edge=add(point,basis[k],halfSize[k]*stretch*scale)
      assert.equal(cast(0,add(edge,basis[k],-.001*scale)).part,2)
      assert.equal(cast(0,add(edge,basis[k],.001*scale)).type,'clear')
    }
  }
})

test('orthogonality is checked on recognised axes after the entire joint chain',()=>{
  const basis=[[0,1,0],[0,0,1],[1,0,0]]
  const scale=[2,3,4],m=createRig([{firstPart:1,scale}])
  const p=createOrientedBox({halfSize,axes:basis},1)
  updateOrientedBox(p,m,1,1,0)
  near(p.halfSize,[240,52,8])
  near(p.axes,basis.flat())
  const g=createOrientedBox({halfSize,axes},1),before=structuredClone(g)
  assert.throws(()=>updateOrientedBox(g,m,1,1,0),/shear/)
  assert.deepEqual(g,before)
  const chain=createRig([{name:'root',firstPart:0,scale},
    {firstPart:1,parent:'root',rotate:[0,0,45]}])
  const correction=[[1,0,0],[0,1,0],[0,0,1]].map(v=>roll(v,-PI/4))
  const aligned=createOrientedBox({halfSize,axes:correction},1)
  updateOrientedBox(aligned,chain,1,1,0)
  near(aligned.halfSize,[160,39,16],1e-5)
  near(aligned.axes,[1,0,0,0,1,0,0,0,1],1e-6)
})

test('shot preflight checks differently oriented boxes bound to one joint',()=>{
  const models={sample:{shot:{source:'assets/test.rvp',set:{
    motion:[{firstPart:2,lastPart:3,scale:['1+p',1,1]}]}},metresPerUnit:.001,duration:1}}
  const parts=[{id:2,anchor,box:{halfSize}},{id:3,anchor,box:{halfSize,axes}}]
  assert.throws(()=>prepareVision({models,actors:[{key:'sample',parts}]}),/shear/)
})

test('projectile keeps native impact coordinates on a rotated rest frame',()=>{
  const scale=.001,angle=.41,normal=yaw(axes[2],angle)
  const world=createWorld({boxes:[{min:[-10,-1,-10],max:[10,0,10]}],
    actors:[{position:[0,0,-3],scale,yaw:angle,
      parts:[{id:6,anchor,box:{halfSize,axes}}]}]})
  const local=add(add(anchor,axes[0],14),axes[2],4)
  const point=add([0,.9,-3],yaw(local,angle),scale)
  world.combat.fire({owner:0,origin:add(point,normal,.5),direction:normal.map(v=>-v),speed:100,radius:.003})
  world.advance(1/120)
  const hit=world.lastHit
  assert.deepEqual([hit.target,hit.part],[1,6])
  close(hit.time,.497/100)
  near(hit.point,point)
  near(hit.normal,normal)
  near(hit.local,local)
  close(hypot(...hit.normal),1)
})
