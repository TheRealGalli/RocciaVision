import assert from 'node:assert/strict'
import {buildWorld, prepare} from '../../engine/solids/geometry.js'

const origin = [0,0,0], right = [1,0,0], up = [0,1,0], forward = [0,0,1]
const add = (a,b,f=1) => a.map((v,k) => v+f*b[k])
const unit = a => a.map(x => x/Math.hypot(...a))
const item = (shape, size, round=0) => ({shape,size,round,center:[0,0,0]})
const make = (...args) => buildWorld([item(...args)])
const near = (x,y,e=2e-8) => assert.ok(Math.abs(x-y) <= e, x+' != '+y)
const vector = (a,b,e) => a.forEach((v,k)=>near(v,b[k],e))
function expect(world,o,d,t,n,from=1e-5,to=Infinity,e=2e-8) {
  const hit = world.hit(o,d,from,to)
  assert.equal(world.occluded(o,d,from,to), t !== null)
  if (t === null) return assert.equal(hit,null)
  assert.ok(hit, JSON.stringify({o,d,t,n,from,to}))
  near(hit.t,t,e)
  vector(hit.point,add(o,d,t),e)
  vector(hit.normal,n,e)
  near(Math.hypot(...hit.normal),1)
  assert.equal(hit.index,0)
}

expect(buildWorld([]), origin,up,null)
const sphere = make('sphere',[2,4,6])
expect(sphere,origin,up,2,up)
expect(sphere,[1,0,-10],forward,10,right)
expect(sphere,[1.001,0,-10],forward,null)
expect(sphere,[0,0,-1000000],forward,999997,[0,0,-1])
expect(sphere,[-2,Math.sqrt(2),0],right,2-Math.SQRT1_2,unit([-2,1,0]))
expect(sphere,[0,0,-5],forward,null,null,2.1,7.99)
expect(sphere,[0,0,-5],forward,2,[0,0,-1],2,2)
expect(sphere,[0,0,-5],forward,8,forward,2.1,8.01)
expect(sphere,origin,origin,null)
expect(sphere,origin,right,null,null,5,4)

const cylinder = make('cylinder',[2,4,6])
expect(cylinder,[0,-3,0],up,1,[0,-1,0])
expect(cylinder,[1.1,-3,0],up,null)
expect(cylinder,[1,0,-3],forward,3,right)
expect(cylinder,origin,forward,3,forward)
expect(cylinder,[1,3,0],[0,-1,0],1,up)
expect(cylinder,[-2,0,Math.sqrt(4.5)],right,2-Math.SQRT1_2,unit([-3,0,1]))
expect(cylinder,[0,-6,0],unit([1,1,0]),null)
const capsule = make('capsule',[2,6,2])
expect(capsule,origin,up,3,up)
expect(capsule,origin,right,1,right)
expect(capsule,[-4,3,0],right,4,up)
expect(capsule,[-4,3.01,0],right,null)
expect(capsule,[0,2.6,-4],forward,3.2,[0,.6,-.8])
expect(make('capsule',[2,2,2]),[0,-4,0],up,3,[0,-1,0])
const box = make('box',[2,4,6])
expect(box,[1,-5,2],up,3,[0,-1,0])
expect(box,origin,up,2,up)
expect(make('box',[2,4,6],1e-30),origin,up,2,up)
expect(box,[1.01,0,-8],forward,null)
expect(box,[0,0,5],[0,0,-1],2,forward,2,2)
const bevel = make('box',[2,4,6],.5)
expect(bevel,[.99,1.99,-5],forward,null)
expect(bevel,[.8,0,-5],forward,2.1,[.6,0,-.8])
expect(bevel,[.8,1.8,-5],forward,2.5-Math.sqrt(.07),[.6,.6,-Math.sqrt(.28)])
expect(bevel,[0,0,-5],forward,2,[0,0,-1],2,2)
expect(bevel,[0,0,-5],forward,8,forward,2.1)
expect(bevel,[-4,2,0],right,3.5,up)
expect(make('box',[2,2,2],1), origin,unit([1,1,1]),1,unit([1,1,1]))

const ring = make('torus',[6,2,6])
expect(ring,[0,-4,0],up,null)
expect(ring,[2,-4,0],up,3,[0,-1,0])
expect(ring,[3,-4,0],up,4,right)
expect(ring,[1,-4,0],up,4,[-1,0,0])
expect(ring,[0,0,-5],forward,2,[0,0,-1])
expect(ring,[0,0,-5],forward,4,forward,2.01)
expect(ring,[0,0,-5],forward,6,[0,0,-1],4.01)
expect(ring,[0,0,-5],forward,8,forward,6.01)
expect(ring,[0,0,-5],forward,null,null,8.01)
expect(ring,[0,0,-5],forward,null,null,2.01,3.99)
expect(ring,[0,1,-5],forward,3,up)
expect(ring,[0,1,-5],forward,7,up,3.01)
expect(ring,[0,0,-1],forward,2,[0,0,-1])
expect(ring,[0,0,2],forward,1,forward)
expect(ring,[3.00001,0,-5],forward,null)
expect(ring,[0,.6,-5],forward,2.2,[0,.6,-.8])
expect(make('torus',[2,.00002,2]),origin,right,.99998,[-1,0,0])
expect(make('torus',[2,.99999,2]),origin,right,.00001,[-1,0,0],0)

// Independent X, then Y, then Z vector rotation, including nonzero origins.
const rotation = [31,-22,78], center = [1.01,-2.14,-3.04]
function turn([x,y,z]) {
  const [a,b,c] = rotation.map(d => d*Math.PI/180)
  ;[y,z] = [y*Math.cos(a)-z*Math.sin(a),z*Math.cos(a)+y*Math.sin(a)]
  ;[x,z] = [x*Math.cos(b)+z*Math.sin(b),z*Math.cos(b)-x*Math.sin(b)]
  return [x*Math.cos(c)-y*Math.sin(c),y*Math.cos(c)+x*Math.sin(c),z]
}
const shapes = [item('box',[4,6,8]),item('box',[4,6,8],.5),
  item('capsule',[4,6,4]),item('cylinder',[4,6,8]),item('sphere',[4,6,8]),item('torus',[4,1,4])]
for (const shape of shapes) {
  const world = buildWorld([{...shape,rotation,center}])
  expect(world,add(center,turn([7,0,0])),turn([-1,0,0]),5,turn(right))
}
let seed = 41
function rand() { seed = (1664525*seed + 1013904223) >>> 0; return seed/4294967296 }
const rnd = radius => [0,0,0].map(()=>radius*(rand()*2-1))
// Independent parameterization of the ring: the entire normal segment
// within the reach of the surface must hit that exact point first.
const rotated = {...shapes[5],rotation,center}
const torus = buildWorld([rotated]), bounds = prepare(rotated,0)
for (let i=0;i<320;i++) {
  const angle = 2*Math.PI*rand(), phi = 2*Math.PI*rand()
  const radial = [Math.cos(angle),0,Math.sin(angle)]
  const normal = turn(add(radial.map(x=>Math.cos(phi)*x),up,Math.sin(phi)))
  const point = add(add(center,turn(radial),1.5),normal,.5)
  point.forEach((n,j)=>assert.ok(n>=bounds.lo[j] && n<=bounds.hi[j]))
  expect(torus,add(point,normal,.4),normal.map(v=>-v),.4,normal)
  expect(torus,add(point,normal,-.2),normal,.2,normal)
}

// Independently trace signed-distance fields for oblique rays. Only compare
// first-root distances when the reference converges, including inside starts.
const positive = (v,half) => Math.max(0,Math.abs(v)-half)
for (const [object,field] of [
  [shapes[5], ([x,y,z])=>Math.hypot(Math.hypot(x,z)-1.5,y)-.5],
  [shapes[1], ([x,y,z])=>Math.hypot(positive(x,1.5),positive(y,2.5),positive(z,3.5))-.5],
  [shapes[2], ([x,y,z])=>Math.hypot(x,positive(y,1),z)-2]
]) {
  const shapeWorld = buildWorld([object])
  let checked = 0
  for (let i=0; i<360; i++) {
    const o = rnd(object.shape==='torus' ? 2 : 4), d = unit(rnd(1)), h = shapeWorld.hit(o,d)
    if (h) near(field(h.point),0)
    let t = .00001
    for (let step=0; step<100 && t<20; step++) {
      const distance = Math.abs(field(add(o,d,t)))
      if (distance < 1e-9) {
        assert.ok(h)
        near(t,h.t,1e-6)
        checked++
        break
      }
      t += distance
    }
  }
  assert.ok(checked>30)
}

// BVH must match a list of independent solvers. Include coincident objects
// in different leaves, bounded shadow rays and a parallel boundary direction.
const objects = Array.from({length:42},(_,i)=>({...shapes[i%6],center:rnd(8),rotation:rnd(180)}))
objects.push({...objects[0]})
const world = buildWorld(objects)
const isolated = objects.map(obj=>buildWorld([obj]))
for (let i=0;i<240;i++) {
  const o = rnd(13), d = i%11===0 ? forward : unit(rnd(1)), from = .05, to = rand()*30
  const hits = isolated.map((w,index)=>({index,h:w.hit(o,d,from,to)})).filter(a=>a.h).sort((a,b)=>a.h.t-b.h.t)
  const h = world.hit(o,d,from,to)
  assert.equal(world.occluded(o,d,from,to),hits.length>0)
  assert.equal(h?.index,hits[0]?.index)
  if (h) { near(h.t,hits[0].h.t); vector(h.normal,hits[0].h.normal) }
}
const equal = Array.from({length:512},()=>item('sphere',[2,2,2]))
const snapshot = buildWorld(equal)
equal[0].center[0] = 100
expect(snapshot,[-2,0,0],right,1,[-1,0,0])
console.log('solids geometry: analytic shapes, tangent roots, rotation, bounds, BVH and shadows passed')
