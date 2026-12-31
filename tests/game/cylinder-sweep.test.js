import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// Coordinates and expected distances in mm. Keep the centre at world zero
// and use native units for the solid, metres for the traced sphere.
function ring(axis=[0,0,1]){
  return createWorld({actors:[{position:[0,-.9,0],scale:.00002,parts:[
    {id:17,anchor:[0,0,0],cylinder:{axis,innerRadius:470,radius:500,halfHeight:25}}
  ]}]})
}
const metres=v=>v.map(x=>x*.001)
const sweep=(w,from,to,r=.25)=>w.trace([{from:metres(from),to:metres(to),radius:r*.001,ignore:0}])[0]
const near=(x,y,tol=.0001)=>assert.ok(Math.abs(x-y)<tol,`${x} expected ${y} ± ${tol}`)
function contact(hit,distance,point,normal,r=.25){
  assert.deepEqual([hit.type,hit.target,hit.part],['actor',1,17])
  near(hit.distance*1000,distance)
  for(let i=0;i<3;i++){
    near(hit.point[i]*1000,point[i])
    near(hit.position[i]*1000,point[i]+r*normal[i])
    near(hit.normal[i],normal[i],.0005)
  }
}

test('sphere through annulus distinguishes an open bore, inner and outer rims and flat caps',()=>{
  const w=ring()
  for(const z of [-1,1]){
    const cast=x=>sweep(w,[x,0,5*z],[x,0,-5*z])
    for(const x of [0,9.149,10.251])assert.equal(cast(x).type,'clear')
    // Radial separation .15 and axial separation .20 give a .25 radius.
    // Treating the inflated cylinder as a square-edged slab hits too early.
    contact(cast(9.25),4.3,[9.4,0,.5*z],[-.6,0,.8*z])
    contact(cast(10.15),4.3,[10,0,.5*z],[.6,0,.8*z])
    contact(cast(9.7),4.25,[9.7,0,.5*z],[0,0,z])
    contact(cast(9.15),4.5,[9.4,0,.5*z],[-1,0,0])
    contact(cast(10.25),4.5,[10,0,.5*z],[1,0,0])
  }
})

test('sphere starts in bore or outside wall, including tangency and finite segment endpoints',()=>{
  const w=ring()
  contact(sweep(w,[0,0,0],[-12,0,0]),9.15,[-9.4,0,0],[1,0,0])
  contact(sweep(w,[-15,0,0],[0,0,0]),4.75,[-10,0,0],[-1,0,0])
  contact(sweep(w,[0,0,0],[9.15,0,0]),9.15,[9.4,0,0],[-1,0,0])
  assert.equal(sweep(w,[0,0,0],[9.149,0,0]).type,'clear')
  contact(sweep(w,[10.25,-3,0],[10.25,4,0]),3,[10,0,0],[1,0,0])
  assert.equal(sweep(w,[10.251,-3,0],[10.251,4,0]).type,'clear')
})

test('isolated tangent on either rounded rim and parallel paths one micron apart',()=>{
  const w=ring()
  for(const sign of [-1,1]){
    const edge=sign<0?9.4:10
    // Offset from the rim by n=(±.6,0,.8), then move along its tangent.
    // The path touches at a single instant, without crossing the surface.
    const p=(s,gap)=>[edge+sign*(.6*(.25+gap)+.8*s),0,.5+.8*(.25+gap)-.6*s]
    const cast=gap=>sweep(w,p(-.31,gap),p(.18,gap))
    assert.equal(cast(.001).type,'clear')
    contact(cast(0),.31,[edge,0,.5],[sign*.6,0,.8])
    const inside=cast(-.001)
    assert.equal(inside.type,'actor')
    near(inside.distance*1000,.31-Math.sqrt(.25**2-.249**2))
  }
})

test('a sphere larger than the bore meets the circular edge before its centre reaches the cap',()=>{
  const w=ring()
  const cast=r=>sweep(w,[0,0,30],[0,0,-30],r)
  assert.equal(cast(9.399).type,'clear')
  const hit=cast(11.75)
  assert.deepEqual([hit.type,hit.target,hit.part],['actor',1,17])
  // Rotational symmetry leaves the azimuth of the contact underdetermined.
  near(hit.distance*1000,30-.5-Math.sqrt(11.75**2-9.4**2))
  near(Math.hypot(hit.point[0],hit.point[1])*1000,9.4)
  near(hit.point[2]*1000,.5)
  near(hit.normal[2],.6)
})

test('skew sweep first reaches the outside rim of a tilted cylinder at its supporting plane',()=>{
  const axis=[0,.6,.8],radial=[.8,.48,-.36],tangent=[-.6,.64,-.48]
  const w=ring(axis)
  const point=radial.map((x,i)=>10*x+.5*axis[i])
  const normal=radial.map((x,i)=>.6*x+.8*axis[i])
  const p=t=>point.map((x,i)=>x+.25*normal[i]+t*(2*normal[i]+4*tangent[i]))
  contact(sweep(w,p(1),p(-1)),Math.sqrt(20),point,normal)
  assert.equal(sweep(w,p(1),p(.001)).type,'clear')
})
