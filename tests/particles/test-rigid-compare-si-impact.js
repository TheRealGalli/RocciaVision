import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
const common={friction:0,restitution:.25}
const spec={seconds:.2,hz:10,linearCCD:true,maxSubsteps:1,floor:null,gravity:[0,0,0],
 units:100,origin:[3,7,-4],eventLimit:0,bodies:[
  {...common,id:'striker',radius:.25,mass:2,position:[0,0,2.25],velocity:[1,-2,0]},
  {...common,id:'target',radius:.5,mass:6,position:[0,0,0],velocity:[1,-2,2]}
 ]}
const compare={body:'striker',axis:'z',values:[-6,4,-10,-6],apply:2}
const run=(exchange,si=true,eventLimit=0)=>rigidScene({...spec,exchange,eventLimit,compare:{...compare,si}})

// Reconstruct the outgoing striker speed from SI momentum and restitution.
// Common XY motion cancels. Scene display units and origin play no role.
function verify(row,length,mass){
 const {value,first,si}=row
 near(si.valueMps,value*length)
 assert.equal(si.peakJ,null)
 assert.equal(si.remainingJ,null)
 assert.ok(!('workInfo' in row))
 if(value===4){
  assert.equal(row.impacts,0)
  assert.equal(first,null)
  assert.equal(si.firstSpeedMps,null)
  assert.equal(si.firstImpulseNs,null)
  return
 }
 const m=2*mass,M=6*mass,u=value*length,v=2*length
 const outgoing=(m*u+M*v+M*.25*(v-u))/(m+M)
 assert.equal(row.impacts,1)
 near(first.time,1.5/(2-value))
 near(first.speed,2-value)
 near(first.impulse,value===-10?22.5:15)
 near(si.firstSpeedMps,v-u)
 near(si.firstImpulseNs,m*(outgoing-u))
}

// The initial table knows neither metric scale. Even the selected hit
// must remain available when the event preview is empty.
const start=rigidCacheInfo().runs
const plain=await rigidScene({...spec,compare})
const runs=rigidCacheInfo().runs
assert.equal(runs-start,3)
const raw=plain.report.compare.rows
assert.ok(raw.every(r=>!('si' in r)))
assert.deepEqual(plain.report.events,[])
for(const [length,mass] of [[.25,3],[.25,2],[.02,.5]]){
 const exchange={metresPerUnit:length,kilogramsPerUnit:mass}
 const {report,tracks}=await run(exchange)
 assert.equal(rigidCacheInfo().runs,runs)
 assert.deepEqual(tracks,plain.tracks)
 assert.deepEqual(report.events,[])
 assert.deepEqual(report.exchange.events,[])
 assert.equal(report.exchange.truncated,true)
 assert.equal(report.diagnostics.impacts,1)
 const {rows}=report.compare
 assert.deepEqual(rows.map(r=>r.value),compare.values)
 assert.deepEqual(rows[0],rows[3])
 assert.notEqual(rows[0].si,rows[3].si)
 for(const [i,row] of rows.entries()){
  const {si,...unchanged}=row
  assert.deepEqual(unchanged,raw[i])
  verify(row,length,mass)
 }
}

// Reopen the event preview, then drop the SI projection again.
const scale={metresPerUnit:.02,kilogramsPerUnit:.5}
const {report}=await run(scale,true,1)
const [event]=report.exchange.events
const selected=report.compare.rows[compare.apply].si
near(selected.firstSpeedMps,event.speedMps)
near(selected.firstImpulseNs,event.impulseNs)
assert.deepEqual((await run(scale,false)).report.compare.rows,raw)
assert.equal(rigidCacheInfo().runs,runs)
