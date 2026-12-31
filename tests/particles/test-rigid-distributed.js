import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const pad={id:'pad',mass:4,size:[1,1,1],position:[0,.535,0],velocity:[0,-1,0],friction:0,restitution:.25}
const recipe={hz:100,gravity:[0,0,0],iterations:32,bodies:[pad]}
const bonds={radius:.1,detail:true,distributed:true}
const fracture={body:'pad',cuts:[[.2,.8],[],[]],energyPerArea:1.5,bonds}
const spec={...recipe,seconds:.04,fracture}
const regular=await rigidScene({...spec,fracture:{...fracture,bonds:{radius:.1,detail:true}}})
const off=await rigidScene({...spec,fracture:{...fracture,bonds:{...bonds,distributed:false}}})
assert.deepEqual(regular,off)
assert.equal(off.report.damage.bonds.distribution,undefined)
assert.equal(off.report.damage.bonds.exhausted,1)
const runs=rigidCacheInfo().runs
const on=await rigidScene(spec)
assert.equal(rigidCacheInfo().runs,runs+1)
assert.deepEqual(on.tracks,off.tracks)
assert.deepEqual(on.report.events,off.report.events)
const work=.5*pad.mass*(1-pad.restitution**2)
const four={hits:1,points:4,multiPointHits:1,maxPoints:4,fallbackHits:0}
const d=on.report.damage
assert.deepEqual(d.bonds.distribution,four)
assert.equal(d.bonds.exhausted,0)
near(d.absorbed,work)
near(d.peak,work)
for(const face of d.bonds.faces)near(face.absorbed,work/2)
d.bonds.distribution.points=0
const short=await rigidScene({...spec,fracture:{...fracture,bonds:{...bonds,detail:false}}})
assert.equal(rigidCacheInfo().runs,runs+1)
assert.equal(short.report.damage.bonds.faces,undefined)
assert.deepEqual(short.report.damage.bonds.distribution,four)
const w=createBreakWorld(recipe,fracture)
w.damage.bonds.distribution.points=123
assert.equal(w.damage.bonds.distribution.points,0)
for(const distributed of [0,null,'false',{},[]])
 assert.throws(()=>createBreakWorld(recipe,{...fracture,bonds:{...bonds,distributed}}),/distributed/)

// The cube reaches the floor flat while still rotating. Its two sides
// approach at unequal speeds. Angular impulse fixes the difference in
// normal impulses without assuming equal force at every corner.
for(const z of [.6,-.6]){
 const body={...pad,position:[0,.5099,0],angularVelocity:[0,0,z],
   rotation:[0,0,-Math.sin(.005*z),Math.cos(.005*z)]}
 const {report}=await rigidScene({...spec,bodies:[body]})
 const e=pad.restitution,inertia=pad.mass/6
 const side=sign=>.5*(1-e**2)*(pad.mass/2+sign*inertia*z)*(1+sign*z/2)
 const left=side(1),right=side(-1)
 const ratio=(.8**2+bonds.radius**2)/(.8**2+.2**2+2*bonds.radius**2)
 const {faces,distribution}=report.damage.bonds
 assert.deepEqual(distribution,four)
 near(faces[0].absorbed,left*ratio+right*(1-ratio))
 near(faces[1].absorbed,right*ratio+left*(1-ratio))
 near(report.damage.absorbed,.5*(pad.mass+inertia*z*z)*(1-e**2))
}

// A stronger second hit replaces the first in peak mode. A weaker
// second hit must not add another patch to an already intact panel.
for(const accumulate of [false,true])for(const speed of [.5,1.5]){
 const kicks=[{time:.08,velocity:[0,-speed-pad.restitution,0]}]
 const {report}=await rigidScene({...spec,bodies:[{...pad,kicks}],seconds:.13,
   fracture:{...fracture,energyPerArea:20,accumulate}})
 const {damage}=report
 const total=work*(accumulate?1+speed**2:Math.max(1,speed**2))
 assert.equal(damage.hits,2)
 assert.equal(damage.bonds.distribution.points,8)
 near(damage.absorbed,total)
 near(damage.peak,work*Math.max(1,speed**2))
 for(const face of damage.bonds.faces)near(face.absorbed,total/2)
}

// Two opposed hammers, each with a four-point contact. The two
// contributors share one energy balance and one detachment.
const hammers=[-1,1].map(s=>({size:[.5,.5,.5],position:[s*.769,0,0],
 velocity:[-s,0,0],mass:1,friction:0,restitution:.25}))
const {report}=await rigidScene({...spec,seconds:.02,floor:null,
 bodies:[{...pad,position:[0,0,0],velocity:[0,0,0]},...hammers],
 fracture:{...fracture,mode:'groups',accumulate:true,progressive:true,energyPerArea:.45}})
const loss=1-.25**2
assert.equal(report.breaks.length,1)
assert.equal(report.damage.hits,2)
assert.equal(report.damage.bonds.distribution.points,8)
const [cut]=report.breaks
assert.equal(cut.contributors.length,2)
for(const c of cut.contributors)near(c.energy,loss/2)
near(cut.energy,loss)
near(cut.separationEnergy,.25*(loss-.9))
near(report.damage.peak,loss/2)

// A distant fast grain forces many substeps. Persistent low-speed
// pushes merged into one report must not grow its sample list forever.
const dense={...recipe,hz:10,gravity:[0,-10,0],minImpactSpeed:0,
 bodies:[{...pad,position:[0,.5001,0],velocity:[0,-2,0],restitution:0},
  {radius:.1,position:[20,20,20],velocity:[10,0,0]}]}
function bounce(distributed){
 const world=createBreakWorld(dense,{...fracture,energyPerArea:20,bonds:{...bonds,distributed}})
 world.step()
 return world.damage
}
const fallback=bounce(true),base=bounce(false)
assert.deepEqual(fallback.bonds.distribution,{hits:1,points:1,multiPointHits:0,maxPoints:1,fallbackHits:1})
delete fallback.bonds.distribution
assert.deepEqual(fallback,base)
console.log('Distributed work OK · face balance, cache, strongest vs cumulative, shared cap and fallback')
