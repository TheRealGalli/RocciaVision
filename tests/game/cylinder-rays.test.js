import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// Expected contacts come from nominal dimensions, without using the
// collision solver, a sampled point cloud or the actor's current matrices.
const dt=1/120
const floor={id:30,min:[-30,-1,-30],max:[30,0,30]}
const center=[0,.9,-4]
const ring=(id=7,innerRadius=470,radius=500,halfHeight=25)=>({
  id,anchor:[0,0,0],cylinder:{axis:[0,0,1],innerRadius,radius,halfHeight}
})
const body=(parts=[ring()],scale=.00002)=>({position:[0,0,-4],scale,parts})
const make=actor=>createWorld({actors:[actor],boxes:[floor]})
const ray=(from,to)=>({from,to,ignore:0,radius:0})
const axial=(x,y=.9)=>ray([x,y,0],[x,y,-8])
const add=(a,b,k)=>a.map((v,i)=>v+k*b[i])
function close(a,b,tol=1e-9){
  assert.ok(Math.abs(a-b)<=tol,a+' vs '+b)
}
function hit(h,d,n,part=7){
  assert.equal(h.type,'actor')
  assert.equal(h.target,1)
  assert.equal(h.part,part)
  assert.equal(h.sphere,undefined)
  close(h.distance,d)
  assert.deepEqual(h.point,h.position)
  n.forEach((v,i)=>close(h.normal[i],v,1e-7))
}

test('axial traces bracket both ring edges across azimuth, wall thickness and scale',()=>{
  for(const [inner,outer,half,scale] of [[470,500,25,.00002],[216,217,5,.000002],[8,23,1,.003]]){
    const w=make(body([ring(13,inner,outer,half)],scale))
    // Includes the -X side of the 9.4 mm opening. The offsets on that
    // sample are 2 micrometres, well below a 0.01 mm measurement budget.
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16
      const rays=[0,inner-.1,inner+.1,outer-.1,outer+.1].map(r=>
        axial(r*scale*Math.cos(a),.9+r*scale*Math.sin(a)))
      const results=w.trace(rays)
      assert.deepEqual(results.map(h=>h.type),['clear','clear','actor','actor','clear'])
      for(const h of results.slice(2,4))hit(h,4-half*scale,[0,0,1],13)
    }
  }
})

test('wall normals, tangent, initial overlap and oblique entry through the bore',()=>{
  const w=make(body())
  const [inside,outside,tangent,miss,overlap,slope,back,short]=w.trace([
    ray(center,[-.02,.9,-4]),ray([.02,.9,-4],center),
    ray([.01,.88,-4],[.01,.92,-4]),ray([.010001,.88,-4],[.010001,.92,-4]),
    ray([-.0097,.9,-4],center),
    ray([.0084,.9,-3.999],[.0104,.9,-4.001]),
    ray([.0096,.9,-5],[.0096,.9,-4]),ray(center,[.009399,.9,-4])
  ])
  hit(inside,.0094,[1,0,0])
  hit(outside,.01,[1,0,0])
  hit(tangent,.02,[1,0,0])
  assert.equal(miss.type,'clear')
  assert.equal(overlap.type,'actor')
  assert.equal(overlap.distance,0)
  hit(slope,Math.SQRT2*.001,[-1,0,0])
  hit(back,.9995,[0,0,-1])
  assert.equal(short.type,'clear')
})

test('tilted local cylinder axis follows actor yaw and offset anchor',()=>{
  const part=ring(9,8,12,2)
  part.anchor=[3,6,9]
  part.cylinder.axis=[2/3,-1/3,2/3]
  const w=make({...body([part],.001),yaw:Math.PI/2})
  const c=[-.009,.906,-3.997],axis=[-2/3,-1/3,2/3],radial=[0,2/Math.sqrt(5),1/Math.sqrt(5)]
  const along=r=>{
    const v=add(c,radial,r)
    return ray(add(v,axis,.05),add(v,axis,-.05))
  }
  const [empty,face,wall]=w.trace([along(.0079),along(.01),ray(c,add(c,radial,.03))])
  assert.equal(empty.type,'clear')
  hit(face,.048,axis,9)
  hit(wall,.008,radial.map(x=>-x),9)
})

test('physical cylinder turns on its off-centre hinge independently of presentation samples',()=>{
  const w=createWorld({poseInterpolation:true,boxes:[floor],actors:[{
    ...body([ring(7,8,12,2)],.001),
    motion:[{name:'hinge',firstPart:7,pivot:[30,0,0]}],
    poses:[{driver:'cycle',period:2*dt,pose:{hinge:{rotate:[0,90,0]}}}]
  }]})
  const across=y=>ray([.05,y,-3.97],[.01,y,-3.97])
  const rays=[axial(.01),across(.91),across(.9)]
  const initial=w.trace(rays)
  hit(initial[0],3.998,[0,0,1])
  assert.equal(initial[1].type,'clear')
  w.advance(dt)
  const turned=w.trace(rays)
  assert.equal(turned[0].type,'clear')
  hit(turned[1],.018,[1,0,0])
  assert.equal(turned[2].type,'clear')
  w.frame(.25)
  assert.deepEqual(w.trace(rays),turned)
  w.advance(dt)
  hit(w.trace(rays)[0],3.998,[0,0,1])
})

test('hierarchy traversal respects flush cover, lower IDs, ignore and solidsOnly',()=>{
  const wall={id:21,min:[-.02,.88,-4.1],max:[-.005,.92,-3.9995]}
  const actors=Array.from({length:14},(_,i)=>({...body([ring(9),ring(3)]),position:[i<2?0:i,0,-4]}))
  const w=createWorld({actors,boxes:[floor,wall]})
  const [blocked,first,second,clear]=w.trace([
    axial(-.0096),axial(.0096),{...axial(.0096),from:[.0096,.9,-2],ignore:1},
    {...axial(.0096),solidsOnly:true}
  ])
  assert.equal(blocked.type,'solid')
  assert.equal(blocked.box,21)
  hit(first,3.9995,[0,0,1],3)
  assert.equal(second.target,2)
  assert.equal(second.part,3)
  assert.equal(clear.type,'clear')
})

test('real shots pass through the opening, break the wall and recheck pending hits behind it',()=>{
  for(const speed of [0,960]){
    const shell={...ring(),health:10,multiplier:2}
    const core={id:11,anchor:[0,0,-5000],radius:1000}
    const w=make(body([shell,core]))
    for(const x of [0,-.0096,-.0096])w.combat.fire({
      owner:0,origin:[x,.9,0],direction:[0,0,-1],speed,range:8,damage:5,radius:0
    })
    w.advance(dt)
    const hits=w.events.filter(e=>e.type==='hit').sort((a,b)=>a.shot-b.shot)
    assert.deepEqual(hits.map(e=>[e.target,e.part,e.damage]),[[1,11,5],[1,7,10],[1,11,5]])
    assert.equal(w.actors[1].health,80)
    assert.equal(w.events.filter(e=>e.type==='break'&&e.part===7).length,1)
    close(hits[1].point[2],-3.9995)
    close(hits[1].normal[2],1)
    close(hits[1].time,speed?3.9995/speed:0)
    assert.equal(w.trace([axial(-.0096)])[0].part,11)
  }
})
