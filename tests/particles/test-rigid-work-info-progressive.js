import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// A strikes B, B rebounds from C and meets A again within a single tick.
// The three contacts occur at substeps 1, 4 and 10 out of 16.
const sphere=(id,x,v)=>({id,radius:.008,mass:2,position:[x,0,0],velocity:[v,0,0],friction:0,restitution:.25})
const spec={seconds:.1,hz:10,gravity:[0,0,0],floor:null,substepFrame:'relative',bodies:[
 sphere('A',-.514,.5),{id:'B',size:[1,1,1],position:[0,0,0],velocity:[-.5,0,0],mass:1,friction:0,restitution:.25},
 sphere('C',.511,-.1)]}
const fracture={body:'B',mode:'groups',accumulate:true,progressive:true,separation:.4,bonds:{radius:.01,distributed:true}}
const partial={...fracture,grid:[3,1,1],planeEnergyPerArea:[[.08,.42],[],[]]}

// In 1D, m=(2,1,2), e=1/4. The three relative approach speeds from
// conservation of momentum and restitution are 1, 13/30 and 1/9.
// Each pair loses ½ μ u² (1-e²) with the same reduced mass 2/3.
const losses=[1,13/30,1/9].map(v=>.5*(2/3)*v*v*(1-.25**2))
const total=losses.reduce((s,v)=>s+v,0)
const near=(x,y)=>assert(Math.abs(x-y)<1e-11,x+' != '+y)
const metric={metresPerUnit:.5,kilogramsPerUnit:3}
async function check(options,hits,absorbed,separation){
 const base={...spec,fracture:options}
 const initial=rigidCacheInfo()
 const plain=await rigidScene(base)
 assert.equal(plain.report.workInfo,undefined)
 assert.deepEqual(plain.report.events.map(e=>e.time),[1/160,4/160,10/160])
 assert.equal(plain.report.damage.hits,hits)
 near(plain.report.damage.absorbed,absorbed)
 const skipped=losses.slice(hits).reduce((s,v)=>s+v,0)
 for(const exchange of [undefined,metric]){
   const factor=exchange?3*.5**2:1
   const {report,tracks}=await rigidScene({...base,exchange,workInfo:true,eventLimit:0,groupInfo:true})
   assert.deepEqual(tracks,plain.tracks)
   assert.deepEqual(report.events,[])
   const info=report.workInfo
   assert.equal(info.unit,exchange?'SI':'solver')
   assert.equal(info.mode,'cumulative')
   assert.equal(info.eligible,3)
   assert.equal(info.hits,hits)
   near(info.normal,total*factor)
   near(info.limited,0)
   near(info.available,total*factor)
   near(info.skipped,skipped*factor)
   near(info.separation,separation*factor)
   near(info.absorbed,absorbed*factor)
   near(info.absorbed,report.groupInfo.absorbed)
   near(info.dissipated,(total-absorbed-separation)*factor)
   near(info.normal,info.limited+info.available)
   near(info.available,info.absorbed+info.separation+info.dissipated)
   if(exchange)near(report.exchange.breaks[0]?.separationEnergyJ??0,info.separation)
 }
 assert.deepEqual(rigidCacheInfo(),{runs:initial.runs+1,hits:initial.hits+2})
 return plain.report.breaks
}

// A partial opening uses the first blow entirely. The later blows have
// already happened in the solver, but cannot alter the new topology.
const [first]=await check(partial,1,losses[0],0)
assert(first.partial)
assert.equal(first.time,1/160)
assert.equal(first.detachedAt,.1)

// For a complete split only excess work from the triggering collision
// is eligible for separation. Later losses are part of dissipation.
const full=energy=>({...fracture,grid:[2,1,1],energy})
for(const [energy,hits] of [[.27,1],[.35,2]]){
 const excess=losses.slice(0,hits).reduce((s,v)=>s+v,0)-energy
 const [cut]=await check(full(energy),hits,energy,.4*excess)
 assert.equal(cut.on,hits===1?'A':'C')
 assert.equal(cut.time,hits===1?1/160:4/160)
 near(cut.separationEnergy,.4*excess)
}
assert.deepEqual(await check(full(.38),3,total,0),[])
console.log('Progressive work info OK · three contacts, ignored later blows, partial release and SI cache views')
