// Exercise the JSON path without a renderer or a score file.
import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {solveRigidBeat} from '../../engine/core/rigid-beat.js'

const box={id:'a',size:[1,1,1],position:[0,2,0]}
const recipe={hz:240,bodies:[box]}
const beat={body:'a',hits:[{time:.7,on:null}],tries:1,refine:0}
for(const release of [0,.3,.321]){
  const scene={...recipe,bodies:[{...box,release}]}
  const original=structuredClone(scene)
  const solution=solveRigidBeat(scene,beat,1)
  assert.deepEqual(scene,original)
  assert.equal(solution.kicks[0].time,Math.ceil(release*scene.hz)/scene.hz)
  assert.equal(solution.landings[0].error,0)
  assert.equal(solution.landings[0].replay,0)
  assert.equal(solution.landings[0].spin,0)
  // The direct trajectory is independent of the random seed and search size.
  assert.deepEqual(solveRigidBeat(scene,{...beat,seed:42,tries:32},1),solution)
  const world=createGranular(solution.recipe)
  while(!world.events.length&&world.time<1)world.step()
  assert.equal(world.events[0].time,.7)
}

// The solver must apply kicks after the initial contact, as in replay.
const launch=solveRigidBeat({...recipe,bodies:[{...box,position:[0,.5,0]}]},beat,1)
assert.equal(launch.landings[0].replay,0)
assert(launch.kicks[0].velocity[1]>0)

// Hinted search, including support selection and a second contact.
const bounce={hz:120,gravity:[0,-8,0],iterations:8,bodies:[{size:[1,1,1],position:[0,1.5,0],restitution:.5,friction:0}]}
const result=solveRigidBeat(bounce,{body:0,hits:[{time:.5,on:null,push:[0,0,0,0,0,0]},{time:1,on:null}],tries:1,refine:0},1.2)
assert.equal(result.landings.length,2)
for(const hit of result.landings){
  assert.equal(hit.replay,hit.error)
  assert(Math.abs(hit.error)<=.03)
}

const bad=(opts,r=recipe)=>assert.throws(()=>solveRigidBeat(r,{...beat,...opts},1),/rigid beat:/)
for(const opts of [
  {score:1},{beam:1.5},{refine:-1},{tries:513},{window:Infinity},{reach:3},{seed:null},
  {rest:{time:2}},{rest:{time:.7}},{tilt:[45,0]},{hits:[]},{hits:[null]},
  {hits:[{time:.8,on:'a'}]},{hits:[{time:.5,on:'missing'}]},
  {hits:[{time:.5,on:null,x:[1,-1]}]},{hits:[{time:.5,on:null,free:[0]}]},
  {hits:[{time:.5,on:null,push:[0]}]},{hits:[{time:.5,on:null,unknown:1}]},
  {hits:[{time:.5,on:null},{time:.5,on:null}]},{hits:[{time:1.1,on:null}]},
])bad(opts)
bad({},{...recipe,floor:null})
bad({},{...recipe,hz:1921})
bad({},{...recipe,maxSubsteps:65})
bad({},{bodies:Array(17).fill(box)})
bad({},{bodies:[{...box,fixed:true}]})
bad({from:.1},{bodies:[{...box,release:.2}]})
bad({},{bodies:[{...box,release:.7}]})
assert.throws(()=>solveRigidBeat(recipe,beat,900),/ticks/)
console.log('Rigid search OK · deterministic floor, release, replay, two contacts, input limits')
