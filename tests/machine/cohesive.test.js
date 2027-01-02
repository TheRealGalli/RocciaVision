import test from 'node:test'
import assert from 'node:assert/strict'
import {cohesive} from '../../engine/machine/cohesive.js'

const origin=[0,0,0]
const move=x=>[origin,[x,0,0]]
const sample={nodes:[origin,[.1,0,0]],bonds:[[0,1]],area:.0001,young:1e9,strength:1e6,toughness:1000}
const run=(...dx)=>cohesive({...sample,frames:dx.map(move)})
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-11, x+' vs '+y)

test('bilinear traction, exact integral at onset, halfway and final separation',()=>{
 const {frames:[a,b,c]}=run(.0001,.00095,.00095)
 near(a.openings[0],.0001)
 near(a.forces[0],100)
 near(a.damage[0],0)
 near(a.dissipated,0)
 near(a.elastic,.005)
 near(b.forces[0],50)
 near(b.damage[0],1-50/1050)
 near(b.dissipated,.05)
 near(b.work,.005+.00095*75)
 near(c.forces[0],0)
 near(c.elastic,0)
 near(c.work,.1)
 near(c.damage[0],1)
 assert.deepEqual(c.newlyBroken,[0])
 assert.deepEqual(c.groups,[[0],[1]])
})

test('unloading and reloading follow same secant, closure preserves damage and split',()=>{
 const {frames:[a,b,c,d,e,f,g]}=run(.00105,-.000525,.000525,-.00125,.0022,-.0022,.0023)
 near(b.forces[0],25)
 near(b.elastic,a.elastic*.25)
 near(c.work,a.work)
 near(d.forces[0],-200)
 near(d.elastic,.02)
 for(const point of [b,c,d]){
  near(point.damage[0],a.damage[0])
  near(point.dissipated,a.dissipated)
 }
 near(f.forces[0],-200)
 near(g.forces[0],0)
 for(const point of [e,f,g]){
  near(point.damage[0],1)
  near(point.dissipated,.1)
  assert.deepEqual(point.groups,[[0],[1]])
 }
 assert.deepEqual(f.newlyBroken,[])
 assert.deepEqual(a.broken,[])
})

test('integrals independent of step subdivision and rupture overshoot',()=>{
 for(const delta of [.00017,.00105,.002,.003]){
  const fine=run(...Array(100).fill(delta/100))
  const coarse=run(delta)
  const end=fine.frames.at(-1)
  near(end.work,coarse.frames[0].work)
  near(end.dissipated,coarse.dissipated)
  near(end.forces[0],coarse.frames[0].forces[0])
  assert.deepEqual(fine.broken,coarse.broken)
 }
})

test('3D rigid rotation, islands, area scaling and no mutation',()=>{
 const recipe={...sample,nodes:[origin,[.1,0,0],[.2,0,0]],bonds:[[0,1],[1,2]],area:.0002,
  frames:[[origin,[-.1,0,.1],[-.2,0,.2]],[origin,origin,[0,0,.003]]]}
 const original=structuredClone(recipe)
 const r=cohesive(recipe)
 assert.deepEqual(original,recipe)
 assert.deepEqual(cohesive(original),r)
 near(r.frames[0].work,0)
 near(r.dissipated,.2)
 assert.deepEqual(r.groups,[[0,1],[2]])
 assert.deepEqual(r.frames[0].groups,[[0,1,2]])
 assert.deepEqual(r.broken,[1])
 near(r.frames[1].nodes[2][2],.203)
 assert.deepEqual(run().groups,[[0,1]])
})

test('invalid input, impossible envelope, limits and finite output checks',()=>{
 for(const patch of [{toughness:50},{toughness:0},{strength:1e10},{young:Infinity},{area:'1'},
  {extra:42},{nodes:[origin,origin]},{bonds:[[1,0],[0,1]]},{bonds:[[0,0]]},{bonds:[[0,2]]},
  {frames:Array(4097).fill(move(0))},{frames:Array(4000).fill([]),nodes:Array(350).fill(origin)},
  {frames:[move(NaN)]},{frames:[move(1e308),move(1e308)]},{frames:[Array(2)]}]){
  assert.throws(()=>cohesive({...sample,frames:[],...patch}))
 }
 assert.throws(()=>cohesive({...sample,get frames(){assert.fail()}}),/JSON/)
})

test('tiny elastic opening and widely separated branch scales give finite damage',()=>{
 const r=cohesive({...sample, area:1, young:1e290, strength:1, toughness:1e20,
  frames:[move(0),move(1e-292)]})
 assert.deepEqual(r.frames.map(f=>f.damage[0]),[0,0])
 near(r.frames[1].forces[0],.1)
})
