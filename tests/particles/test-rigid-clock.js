import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'

// A near-threshold collision can change outcome if a common drift changes
// the number of substeps. The relative clock should see the same approach.
const cube={id:'target',size:[1,1,1],position:[0,0,0],mass:4,friction:0,
 kicks:[{time:.01,velocity:[.2,0,0],angularVelocity:[.07,-.19,.25]}]}
const ball={id:'striker',position:[.612,.22,-.13],radius:.1,velocity:[-.5,0,0],friction:0,
 kicks:[{time:.01,velocity:[-1.1,0,0],angularVelocity:[0,.2,-.8]}]}
const fracture={body:'target',grid:[1,2,1],energy:1.09,firstPart:10}
const base={hz:100,gravity:[0,0,0],floor:null,substepFrame:'relative',bodies:[cube,ball]}
const drift=(vel,reverse=false)=>{
 const bodies=base.bodies.map(b=>({...b,velocity:vel.map((v,k)=>v+(b.velocity?.[k]??0))}))
 return {...base,bodies:reverse?bodies.reverse():bodies}
}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const compare=(recipe)=>{
 const w=createBreakWorld(recipe,fracture)
 w.step()
 w.step()
 assert.equal(w.stats.limited,false)
 assert.equal(w.stats.substeps,1)
 assert.equal(w.breaks.length,1)
 near(w.breaks[0].energy,1.0902944716824248)
 near(w.breaks[0].time,.02)
}
compare(base)
compare(drift([0,4,0]))
compare(drift([3,4,-2],true))
const fast=drift([20,30,10])
compare(fast)
const scene=await rigidScene({...fast,seconds:.02,fracture})
assert.equal(scene.report.diagnostics.maxSubsteps,1)
assert.equal(scene.report.breaks.length,1)
const legacy={...fast,substepFrame:'world'}
const defaultClock=createGranular({...fast,substepFrame:undefined}).prime()
const lab=createGranular(legacy).prime()
defaultClock.step();lab.step()
assert.deepEqual(defaultClock.stats,lab.stats)
assert.ok(lab.stats.substeps>1)
for(const patch of [{floor:0},{substepFrame:'unknown'},...[{release:.1},{fixed:true},{planar:true},
 {track:[[0,0,0,0],[1,1,0,0]]}].map(p=>({bodies:[{...cube,...p},ball]}))])
 assert.throws(()=>createGranular({...base,...patch}),/relative/)
for(const boost of [0,12]){
 const fast=drift([0,boost,0])
 fast.bodies[1].velocity[0]=-24
 const w=createGranular(fast).prime()
 w.step()
 assert.equal(w.stats.substeps,3)
 assert.ok(w.events.length>0)
}

// A free, rotating box keeps one set of material vectors per cell. Taking
// a snapshot must be explicit, and the snapshot may not affect the solver.
const moving={...cube,kicks:[],velocity:[1,.5,-1],angularVelocity:[.2,.1,.4]}
const w=createBreakWorld({...base,bodies:[moving]},{...fracture,grid:[16,1,1],
 mode:'groups',bonds:{radius:.2},progressive:true,accumulate:true})
const vectors=w=>w.bodies.flatMap(b=>[b.position,b.rotation,b.velocity,b.angularVelocity])
const live=vectors(w),snapshot=structuredClone(live)
assert.equal(new Set(live).size,64)
for(let step=0;step<64;step++){
 w.step()
 vectors(w).forEach((v,i)=>assert.equal(v,live[i]))
}
assert.notDeepEqual(snapshot[0],live[0])
assert.equal(w.damage.hits,0)
assert.equal(w.breaks.length,0)
console.log('Relative substep clock OK · kick, spin, drift, fast approach and legacy default')
