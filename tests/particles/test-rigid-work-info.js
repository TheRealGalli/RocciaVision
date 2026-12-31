import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const pad={id:'pad',mass:4,size:[1,1,1],position:[0,.535,0],velocity:[0,-1,0],
 friction:0,restitution:.25,kicks:[{time:.08,velocity:[0,-.75,0]}]}
const fracture={body:'pad',grid:[2,1,1],energy:5,separation:.4}
const spec={seconds:.13,hz:100,gravity:[0,0,0],iterations:32,bodies:[pad],fracture}
const input=structuredClone(spec)
const first=.5*4*(1-.25**2),second=first*.5**2,total=first+second
const costs=['normal','limited','available','absorbed','separation','dissipated','skipped']
function verify(w,mode,absorbed,separation,scale=1){
 assert.equal(w.unit,scale===1?'solver':'SI')
 assert.equal(w.mode,mode)
 assert.equal(w.eligible,2)
 assert.equal(w.hits,2)
 near(w.normal,total*scale)
 near(w.available,total*scale)
 near(w.limited,0)
 near(w.skipped,0)
 near(w.absorbed,absorbed*scale)
 near(w.separation,separation*scale)
 near(w.dissipated,(total-absorbed-separation)*scale)
 near(w.normal,w.limited+w.available)
 near(w.available,w.absorbed+w.separation+w.dissipated)
}

// The second hit is weaker. Three modes must keep different amounts of
// the same work, even though no cut occurs and the trajectory is shared.
for(const [options,mode,kept,returned] of [
 [{},'peak',first,0],
 [{mode:'groups',bonds:{radius:.1}},'last',second,0],
 [{accumulate:true},'cumulative',total,0],
 [{accumulate:true,energy:2},'cumulative',2,(total-2)*.4]
]){
 const args={...spec,fracture:{...fracture,...options}}
 const plain=await rigidScene(args)
 const before=rigidCacheInfo().runs
 assert(!('workInfo' in plain.report))
 const run=exchange=>rigidScene({...args,exchange,workInfo:true,eventLimit:0})
 const solver=await run()
 assert.deepEqual(solver.tracks,plain.tracks)
 assert.deepEqual(solver.report.damage,plain.report.damage)
 assert.equal(solver.report.events.length,0)
 verify(solver.report.workInfo,mode,kept,returned)
 solver.report.workInfo.absorbed=987
 verify((await run({metresPerUnit:.5})).report.workInfo,mode,kept,returned)
 const metric=await run({metresPerUnit:.5,kilogramsPerUnit:3})
 verify(metric.report.workInfo,mode,kept,returned,.75)
 assert.deepEqual(await rigidScene({...args,workInfo:false}),plain)
 assert.equal(rigidCacheInfo().runs,before)
}
assert.deepEqual(spec,input)

// Elastic contact is eligible but contributes no work. Filtering by
// approach speed instead removes it before the estimate is attempted.
for(const minImpactSpeed of [0,2]){
 const {report}=await rigidScene({...spec,seconds:.04,minImpactSpeed,
   bodies:[{...pad,restitution:1}],workInfo:true})
 assert.equal(report.workInfo.eligible,minImpactSpeed?0:1)
 assert.equal(report.workInfo.hits,0)
 for(const key of costs)assert.equal(report.workInfo[key],0)
}

// A view change needs neither a new launch nor new scalar probes.
const compare={body:'pad',axis:'y',values:[-1,-1.5,-.5],apply:1}
const selected=await rigidScene({...spec,compare,seconds:.04})
const before=rigidCacheInfo().runs
const revised=await rigidScene({...spec,compare,seconds:.04,workInfo:true})
assert.deepEqual(revised.report.compare,selected.report.compare)
assert.deepEqual(revised.tracks,selected.tracks)
assert.equal(rigidCacheInfo().runs,before)
near(revised.report.workInfo.available,first*1.5**2)
for(const workInfo of [0,null,'true',[],{}])
 await assert.rejects(rigidScene({...spec,workInfo}),/workInfo/)
await assert.rejects(rigidScene({...spec,fracture:undefined,workInfo:true}),/workInfo/)
console.log('Work view OK · peak, last, cumulative, scaling, filtering, comparison and cache')
