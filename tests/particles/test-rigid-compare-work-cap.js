import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const common={mass:1,friction:0,restitution:0}
const ball=(id,sign,vy)=>({...common,id,radius:.125,
 position:[sign/Math.sqrt(3),1.15625,0],velocity:[0,vy,0]})
const block={...common,id:'block',size:[2,2,2],position:[0,0,0]}
const bodies=vy=>[block,ball('left',-1,vy),ball('right',1,-1)]
const spec={seconds:1/32,hz:32,iterations:1,maxSubsteps:1,floor:null,gravity:[0,0,0],
 bodies:bodies(0),fracture:{body:'block',grid:[2,1,1],mode:'groups',progressive:true,
 accumulate:true,bonds:{radius:.1},energy:.39,separation:.25}}
const compare={body:'left',axis:'y',values:[-1.125,-1.25,-1,-1.25],apply:0}
const exchange={metresPerUnit:2,kilogramsPerUnit:3}

// One discrete pass resolves both contacts in the same tick, faster
// striker first. The moment arm squared is 1/3 and cube Izz is 2/3.
// The normal responses at the same and opposite points are 2.5 and .5.
function reference(v){
 const a=v/2.5,b=(1-.5*a)/2.5
 const normal=.5*(v*a+b)
 const before=.5*(v*v+1)
 const translation=.5*((v-a)**2+(1-b)**2+(a+b)**2)
 const spin=(a-b)**2/4
 const available=before-translation-spin
 const absorbed=Math.min(available,.39),excess=available-absorbed
 return {normal,limited:normal-available,available,skipped:0,absorbed,
  separation:.25*excess,dissipated:.75*excess}
}

// The first launch would break without the kinetic limit.
const first=reference(1.125)
assert.ok(first.normal>.39&&first.available<.39)
const start=rigidCacheInfo().runs
const plain=await rigidScene({...spec,compare})
const runs=rigidCacheInfo().runs
assert.equal(runs-start,3)
const measured={...compare,workInfo:true}
const rowsOnly=await rigidScene({...spec,compare:measured})
const selected=await rigidScene({...spec,compare,workInfo:true})
const metric=await rigidScene({...spec,compare:measured,workInfo:true,exchange})
assert.equal(rigidCacheInfo().runs,runs)
assert.deepEqual(rowsOnly.tracks,plain.tracks)
assert.ok(!('workInfo' in rowsOnly.report))
assert.deepEqual(selected.report.compare,plain.report.compare)
assert.ok(plain.report.compare.rows.every(row=>!('workInfo' in row)))
const {rows}=rowsOnly.report.compare
assert.deepEqual(rows.map(row=>row.value),compare.values)
assert.deepEqual(rows.map(row=>row.breaks),[0,1,0,1])
assert.deepEqual(selected.report.workInfo,rows[0].workInfo)
assert.deepEqual(metric.report.workInfo,metric.report.compare.rows[0].workInfo)
assert.deepEqual(rows[1],rows[3])
assert.notEqual(rows[1].workInfo,rows[3].workInfo)

for(const [i,row] of rows.entries()){
 const expected=reference(-row.value)
 const {workInfo,...baseline}=row
 assert.deepEqual(baseline,plain.report.compare.rows[i])
 assert.equal(row.impacts,2)
 assert.ok(workInfo.limited>0)
 for(const [w,factor,unit] of [[workInfo,1,'solver'],[metric.report.compare.rows[i].workInfo,12,'SI']]){
  assert.equal(w.unit,unit)
  assert.equal(w.mode,'cumulative')
  assert.equal(w.eligible,2)
  assert.equal(w.hits,2)
  for(const [key,value] of Object.entries(expected))near(w[key],factor*value)
  near(w.normal,w.available+w.limited)
  near(w.available,w.absorbed+w.separation+w.dissipated)
 }
}

// Rebuild each distinct launch outside the comparison table.
for(const row of rows.slice(0,3)){
 const {report}=await rigidScene({...spec,bodies:bodies(row.value),workInfo:true})
 assert.deepEqual(report.workInfo,row.workInfo)
 assert.equal(report.breaks.length,row.breaks)
 near(report.damage.absorbed,row.workInfo.absorbed)
}
