import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const hammer={id:'hammer',radius:.125,mass:2,position:[0,0,2.5],friction:0,restitution:.5}
const slab={id:'slab',size:[1,1,.25],mass:6,position:[0,0,0],velocity:[0,0,2],friction:0,restitution:.5}
const fracture={body:'slab',grid:[2,1,1],energy:100,separation:.25}
const spec={seconds:.3,hz:100,linearCCD:true,gravity:[0,0,0],floor:null,bodies:[hammer,slab],fracture}
const compare={body:'hammer',axis:'z',values:[-10,-8,-14,6,-14],apply:3}
const initial=structuredClone({spec,compare})
const run=(options={},extra={})=>rigidScene({...spec,...extra,compare:{...compare,...options}})
const plain=await run()
assert(plain.report.compare.rows.every(r=>!('workInfo' in r)))
const count=rigidCacheInfo().runs
assert.equal(count,4)
function verify(report,scale){
 const rows=report.compare.rows
 for(const row of rows){
   const {value,workInfo:w}=row
   const speed=Math.max(0,2-value)
   const loss=.5*(2*6/(2+6))*(1-.5**2)*speed**2
   const absorbed=Math.min(100,loss)
   const excess=loss-absorbed
   assert.equal(w.unit,scale===1?'solver':'SI')
   assert.equal(w.mode,'peak')
   assert.equal(w.hits,Number(speed>0))
   assert.equal(w.eligible,w.hits)
   near(w.normal,loss*scale)
   near(w.limited,0)
   near(w.available,loss*scale)
   near(w.absorbed,absorbed*scale)
   near(w.separation,.25*excess*scale)
   near(w.dissipated,.75*excess*scale)
   near(row.peak,loss)
   near(row.remaining,100-absorbed)
 }
 if(report.workInfo)assert.deepEqual(rows[report.compare.apply].workInfo,report.workInfo)
}
// Only change the projection, including the SI energy scale. Duplicate
// values must remain separate mutable outputs but require no new work.
for(const exchange of [undefined,{metresPerUnit:.25},{metresPerUnit:.5,kilogramsPerUnit:3},
 {metresPerUnit:2,kilogramsPerUnit:4}]){
 const scene=await run({workInfo:true},{eventLimit:0,exchange})
 const {report}=scene
 assert.deepEqual(scene.tracks,plain.tracks)
 assert(!('workInfo' in report))
 assert.equal(report.events.length,0)
 verify(report,exchange?.kilogramsPerUnit?exchange.kilogramsPerUnit*exchange.metresPerUnit**2:1)
 const rows=report.compare.rows
 assert.deepEqual(rows[2],rows[4])
 rows[2].workInfo.absorbed=-42
 assert(rows[4].workInfo.absorbed>0)
 assert.equal(rigidCacheInfo().runs,count)
}
assert.deepEqual(await run({workInfo:false}),plain)
const selected=await run({apply:2,workInfo:true},{workInfo:true})
verify(selected.report,1)
assert.equal(rigidCacheInfo().runs,count+1)
assert.deepEqual(selected.report.compare.rows[2].workInfo,selected.report.workInfo)
selected.report.compare.rows[2].workInfo.absorbed=-1
near(selected.report.workInfo.absorbed,100)
const next=await run({apply:0,values:[-14,6,-8,-12],workInfo:true})
verify(next.report,1)
assert.equal(rigidCacheInfo().runs,count+2)
assert.deepEqual({spec,compare},initial)

// An invalid view or overflowing energy in an unselected trial must
// not be ignored merely because a previous request warmed the cache.
for(const workInfo of [0,null,'true',{},[]])
 await assert.rejects(run({workInfo}),/compare.*workInfo/)
await assert.rejects(run({workInfo:true},{fracture:undefined}),/compare.*fracture/)
await assert.rejects(run({workInfo:true},{exchange:{metresPerUnit:1,kilogramsPerUnit:1e307}}),/workInfo.*range/)
verify((await run({workInfo:true})).report,1)
console.log('Launch work OK · raw scalar reuse, SI projections, distinct outputs and strict validation')
