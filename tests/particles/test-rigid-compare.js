import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo,rigidShots} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const hammer={radius:.125,mass:2,position:[0,0,2.5],friction:0,restitution:.5}
const plate={id:'plate',size:[1,1,.25],mass:6,position:[0,0,0],velocity:[0,0,2],friction:0,restitution:.5}
const fracture={body:'plate',grid:[2,1,1],energy:100,accumulate:true,separation:0}
const spec={seconds:.3,hz:100,linearCCD:true,gravity:[0,0,0],floor:null,bodies:[hammer,plate],fracture}
const compare={body:0,axis:'z',values:[-10,-8,-14,6,-10]}
const snapshot=structuredClone({spec,compare})
const run=(opts={},changes={},context)=>rigidScene({...spec,...changes,compare:{...compare,...opts}},context)
const result=await run()
const {rows,apply}=result.report.compare
assert.equal(apply,0)
assert.deepEqual(rows.map(r=>r.peak),[81,56.25,144,0,81])
assert.equal(rigidCacheInfo().runs,4)
assert.equal(rows[3].first,null)
assert.deepEqual(rows[0],rows[4])
rows[0].first.time=9
near(rows[4].first.time,.1875)
const repeated=await run({apply:4},{eventLimit:0,motionInfo:true},{duration:2})
assert.equal(repeated.report.events.length,0)
near(repeated.report.compare.rows[0].first.time,.1875)
assert.equal(rigidCacheInfo().runs,4)
const selected=await run({apply:2})
assert.equal(rigidCacheInfo().runs,5)
assert.deepEqual(selected.report.compare.rows,repeated.report.compare.rows)
assert.deepEqual(selected.report.compare.rows.map(r=>r.breaks),[0,0,1,0,0])
const [shot]=rigidShots([{}],selected)
assert.deepEqual(shot.set.motion,selected.motion)
assert.deepEqual(shot.source,selected.source)
const revised=await run({values:[-14,6,-12,-8]})
assert.equal(rigidCacheInfo().runs,6)
near(revised.report.compare.rows[2].peak,110.25)
const isolated=await rigidScene({...spec,bodies:[{...hammer,velocity:[0,0,-14]},plate]})
assert.equal(rigidCacheInfo().runs,6)
assert.equal(isolated.report.compare,undefined)
assert.deepEqual(isolated.tracks,selected.tracks)
assert.deepEqual({spec,compare},snapshot)

// Compare the converged contact with the quantized detachment time.
for(const hz of [100,200,400]){
 const {report}=await run({apply:2},{hz})
 for(const r of report.compare.rows)assert.deepEqual([r.limitedTicks,r.skipped,r.exhausted],[0,0,0])
 const row=report.compare.rows[2]
 near(row.first.time,.140625)
 near(row.first.impulse,36)
 near(row.peak,144)
 near(row.detachedAt,Math.ceil(.140625*hz)/hz)
}
const changed=await run({},{fracture:{...fracture,energy:160}})
assert(changed.report.compare.rows.every(r=>!r.breaks))
near(changed.report.compare.rows[2].remaining,16)
const shifted=await run({},{seconds:undefined,at:1,fracture:undefined},{duration:1.15})
assert.equal(shifted.report.compare.rows[0].first,null)
const later=await run({},{seconds:undefined,at:1,fracture:undefined},{duration:1.3})
near(later.report.compare.rows[1].first.time,1.225)
assert(later.report.compare.rows.every(r=>r.peak===null&&r.remaining===null))
// A clean selected launch must not mask limits in a different row.
const ball={position:[-1,0,0],radius:.05,friction:0,restitution:1}
const wall={position:[0,0,0],size:[.1,1,1],fixed:true,friction:0,restitution:1}
const bounce={seconds:.1,hz:10,maxSubsteps:1,fracture:undefined,
 bodies:[ball,wall,{...wall,position:[-1.4,0,0]}]}
const series={axis:'x',values:[0,26,130]}
const shots=await run(series,bounce)
assert.deepEqual(shots.report.compare.rows.map(r=>r.exhausted),[0,0,1])
assert.equal(shots.report.compare.rows[1].impacts,2)
assert.equal(shots.report.diagnostics.linearCCD.exhausted,0)
const turning=await run(series,{...bounce,bodies:[ball,{...wall,fixed:false,angularVelocity:[0,0,1]}]})
assert(turning.report.compare.rows.every(r=>r.skipped===1))
const before=rigidCacheInfo()
for(const opts of [{apply:-1},{apply:.5},{apply:5},{axis:'x1'},{extra:1},{body:'unknown'},
 {values:[1]},{values:new Array(13).fill(0)},{values:[1,,3]},{values:[0,NaN]},{values:[1,1e13]}])
 await assert.rejects(run(opts),/rigid.compare/)
for(const change of [{fixed:true},{velocity:[0,1]},{velocity:[0,0,null]},{track:t=>[0,0,t]}])
 await assert.rejects(run({},{bodies:[{...hammer,...change},plate]}),/rigid.compare/)
await assert.rejects(run({},{beat:{}}),/beat/)
await assert.rejects(run({},{seconds:300}),/100000 total/)
await assert.rejects(run({body:'plate'},{bodies:[hammer,{...plate,planar:true}]}),/planar/)
assert.deepEqual(rigidCacheInfo(),before)
console.log('Rigid compare OK · cache, repeated inputs, tick convergence, reuse in shots, inherited duration and validation')
