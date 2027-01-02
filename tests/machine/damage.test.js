import test from 'node:test'
import assert from 'node:assert/strict'
import {damage} from '../../engine/machine/damage.js'

const z=[0,0,0]
const base={nodes:[z,[.1,0,0],[.2,0,0]],bonds:[[0,1],[1,2]],area:.0001,young:1e9,
 strength:1e6,toughness:1000,masses:[1,1,1],velocities:[z,z,[1,0,0]],hz:4000,steps:100,every:2}
function near(x,y,tol=1e-11){assert.ok(Math.abs(x-y)<tol,x+' vs '+y)}

test('free tensile split, fixed dissipation, outgoing group in ballistic flight',()=>{
 const input=structuredClone(base)
 const {frames,final,groups,broken,dissipated,substeps}=damage(input)
 assert.deepEqual(input,base)
 assert.equal(frames.length,51)
 assert.ok(substeps>100)
 assert.deepEqual(groups,[[0,1],[2]])
 assert.deepEqual(broken,[1])
 near(dissipated,.1)
 near(final.time,.025)
 const first=frames.find(f=>f.broken.length)
 for(const f of frames){
  near(f.momentum[0],1)
  near(f.nodes.reduce((sum,p)=>sum+p[0],0),.3+f.time)
  assert.ok(Math.abs(f.residual)<1e-4)
  if(f.time>=first.time){
   near(f.velocities[2][0],first.velocities[2][0])
   near(f.nodes[2][0],first.nodes[2][0]+first.velocities[2][0]*(f.time-first.time))
   assert.deepEqual(f.groups,groups)
  }
 }
 assert.deepEqual(frames[0].groups,[[0,1,2]])
 assert.deepEqual(damage({...base,every:1000}).final,final)
})

test('elastic mode agrees with two-mass solution and energy converges at second order',()=>{
 const run=hz=>damage({...base,nodes:[z,[.1,0,0]],bonds:[[0,1]],masses:[1,1],velocities:[z,[.01,0,0]],
  hz,steps:hz/1000,every:10}).final
 const a=run(50000),b=run(100000)
 const exact=.1+.01*Math.sin(Math.sqrt(2))/Math.sqrt(2e6)
 near(b.nodes[1][0]-b.nodes[0][0],exact,3e-10)
 assert.ok(Math.abs(b.residual)<Math.abs(a.residual)*.26)
 assert.deepEqual(b.broken,[])
 near(b.dissipated,0)
})

test('3D internal forces conserve linear and angular momentum for unequal masses',()=>{
 const masses=[2,3,4]
 const config={...base,nodes:[z,[.1,.02,0],[.18,.05,.01]],masses,
  velocities:[[.2,-.4,.1],[.5,-.4,.2],[1,0,.2]],steps:24,every:3}
 const angular=f=>[0,1,2].map(k=>{
  const x=(k+1)%3,y=(k+2)%3
  return f.nodes.reduce((sum,p,i)=>sum+masses[i]*(p[x]*f.velocities[i][y]-p[y]*f.velocities[i][x]),0)
 })
 const {frames}=damage(config)
 for(const f of frames)for(let k=0;k<3;k++){
  near(f.momentum[k],frames[0].momentum[k])
  near(angular(f)[k],angular(frames[0])[k])
 }
})

test('empty sequence, rigid translation, missing links and off-cadence endpoint',()=>{
 const velocity=[1,-1,.3]
 const config={...base,velocities:[velocity,velocity,velocity],steps:5,every:3}
 const {frames}=damage(config)
 assert.deepEqual(frames.map(f=>f.tick),[0,3,5])
 for(const f of frames)near(f.elastic+f.dissipated,0)
 assert.equal(damage({...base,steps:0}).frames.length,1)
 const free=damage({...base,bonds:[]})
 assert.deepEqual(free.groups,[[0],[1],[2]])
 near(free.final.nodes[2][0],.225)
})

test('rejects malformed or singular inputs and bounded work overflow',()=>{
 for(const patch of [{extra:1},{hz:0},{steps:2.5},{every:0},{steps:100001},{masses:[1,0,1]},{velocities:[z,z]},
  {velocities:[z,z,[Infinity,0,0]]},{nodes:[z,z,z]},{bonds:[[0,1],[1,0]]},{toughness:20},
  {masses:[1e-20,1,1]},{velocities:[z,z,[-1e6,0,0]]},{steps:5000,every:1}])
  assert.throws(()=>damage({...base,...patch}), JSON.stringify(patch))
 assert.throws(()=>damage({...base,get hz(){assert.fail()}}),/JSON/)
})

test('energy at rupture converges under step refinement',()=>{
 const run=hz=>damage({...base,hz,steps:hz/200,every:hz/200})
 const a=run(100000),b=run(400000)
 assert.deepEqual(a.broken,[1])
 assert.deepEqual(b.broken,[1])
 assert.ok(Math.abs(b.final.residual)<Math.abs(a.final.residual),a.final.residual+' vs '+b.final.residual)
 near(b.dissipated,.1)
})
