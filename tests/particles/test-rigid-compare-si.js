import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// Rigid launch example from the guide, in solver units. The first
// collision is between moving bodies, not against a stationary wall.
const spec={seconds:.3,hz:100,gravity:[0,0,0],floor:null,linearCCD:true,
 bodies:[
  {id:'sfera',radius:.125,mass:2,position:[0,0,2.5],friction:0,restitution:.5},
  {id:'lastra',size:[1,1,.25],mass:6,position:[0,0,0],velocity:[0,0,2],friction:0,restitution:.5}
 ],fracture:{body:'lastra',grid:[2,1,1],energy:100,accumulate:true,separation:0}}
const compare={body:'sfera',axis:'z',values:[-10,-8,-14,6,-14],apply:2}
const run=(options={},extra={})=>rigidScene({...spec,...extra,compare:{...compare,...options}})
const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' vs '+y)
const original=await run()
const count=rigidCacheInfo().runs
assert.equal(count,4)
assert.deepEqual(await run({si:false}),original)
const exchange={metresPerUnit:.5,kilogramsPerUnit:3,origin:[2,3,4]}
const before=structuredClone(exchange)
const projected=await run({si:true,workInfo:true},{exchange})
assert.deepEqual(exchange,before)
assert.deepEqual(projected.tracks,original.tracks)
const {rows}=projected.report.compare
for(const [i,row] of rows.entries()){
 const {si,workInfo,...raw}=row
 assert.deepEqual(raw,original.report.compare.rows[i])
 assert.equal(workInfo.unit,'SI')
 near(si.valueMps,raw.value/2)
 const speed=Math.max(0,2-raw.value)/2
 // The physical reduced mass is 4.5 kg, restitution 1/2.
 const loss=.5*4.5*.75*speed**2
 if(speed){
  near(si.firstSpeedMps,speed)
  near(si.firstImpulseNs,4.5*1.5*speed)
 }else assert.deepEqual([si.firstSpeedMps,si.firstImpulseNs],[null,null])
 near(si.peakJ,loss)
 near(workInfo.available,loss)
 near(si.remainingJ,Math.max(0,75-loss))
}
const event=projected.report.exchange.events[0]
assert.equal(rows[2].si.firstSpeedMps,event.speedMps)
assert.equal(rows[2].si.firstImpulseNs,event.impulseNs)
assert.deepEqual(rows[2].si,rows[4].si)
rows[2].si.peakJ=-1
near(rows[4].si.peakJ,108)
const revised=await run({si:true},{exchange:{metresPerUnit:2,kilogramsPerUnit:3},eventLimit:0})
const r=revised.report.compare.rows[2]
assert(!('workInfo' in r))
near(r.si.peakJ,1728)
near(r.si.firstImpulseNs,216)
assert.deepEqual(revised.report.exchange.events,[])
assert.equal(rigidCacheInfo().runs,count)

for(const si of [null,1,{},'true',[]])await assert.rejects(run({si},{exchange}),/compare.*si/)
for(const invalid of [undefined,{},null,{metresPerUnit:1},{kilogramsPerUnit:1}])
 await assert.rejects(run({si:true},{exchange:invalid}),/compare.*si.*exchange/)
// The selected launch misses. Conversion of the hidden impact on a
// different row must still fail rather than serializing Infinity as null.
await assert.rejects(run({si:true,apply:3},{exchange:{metresPerUnit:1,kilogramsPerUnit:1e307}}),
 /compare.*si.*range/)
// A tiny signed launch becomes zero if the scale underflows.
await assert.rejects(run({si:true,values:[6,Number.MIN_VALUE],apply:0},{exchange}),/compare.*si.*range/)
assert.deepEqual(await run(),original)
console.log('SI launch rows OK · energy, impulse, no hit, duplicate isolation, warm cache, range checks')
