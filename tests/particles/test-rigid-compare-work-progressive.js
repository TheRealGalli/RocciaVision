import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// At the selected launch only A touches B. At the faster launch the
// sequence is A-B, B-C, A-B within one tick. Only the first impact can
// spend work on the cut, which is committed at the end of that tick.
const ball=(id,x,v)=>({id,radius:.008,mass:2,position:[x,0,0],velocity:[v,0,0],friction:0,restitution:.25})
const spec={seconds:.1,hz:10,gravity:[0,0,0],floor:null,substepFrame:'relative',eventLimit:0,bodies:[
 ball('A',-.514,.2),{id:'B',size:[1,1,1],position:[0,0,0],velocity:[-.5,0,0],mass:1,friction:0,restitution:.25},
 ball('C',.511,-.1)],fracture:{body:'B',mode:'groups',accumulate:true,progressive:true,
   grid:[2,1,1],energy:.27,separation:.4,bonds:{radius:.01,distributed:true}}}
const compare={body:'A',axis:'x',values:[.5,0,.5],apply:1}
const near=(x,y)=>assert(Math.abs(x-y)<1e-11,x+' != '+y)
// Reduced mass 2/3 and restitution 1/4. The last two approach speeds
// follow by updating velocities after each of the two previous impulses.
const loss=u=>.5*(2/3)*u*u*(1-.25**2)
const ignored=loss(13/30)+loss(1/9),returned=.4*(loss(1)-.27)
const selected=await rigidScene({...spec,compare,workInfo:true})
assert(selected.report.compare.rows.every(r=>r.workInfo===undefined))
assert.equal(selected.report.breaks.length,0)
near(selected.report.workInfo.absorbed,loss(.5))
near(selected.report.workInfo.skipped,0)
near(selected.report.workInfo.separation,0)
const runs=rigidCacheInfo().runs

for(const exchange of [{metresPerUnit:.5,kilogramsPerUnit:3},undefined]){
 const factor=exchange?.kilogramsPerUnit?3*.5**2:1
 const scene=await rigidScene({...spec,exchange,workInfo:!exchange,compare:{...compare,workInfo:true}})
 const {report}=scene
 assert.deepEqual(scene.tracks,selected.tracks)
 assert.deepEqual(report.events,[])
 const [fast,slow,repeat]=report.compare.rows
 assert.deepEqual(fast,repeat)
 assert.equal(fast.skipped,0,'CCD pair counter is not skipped fracture work')
 assert.equal(fast.impacts,3)
 assert.equal(fast.breaks,1)
 assert.equal(slow.breaks,0)
 const w=fast.workInfo
 assert.equal(w.unit,exchange?'SI':'solver')
 assert.equal(w.mode,'cumulative')
 assert.equal(w.eligible,3)
 assert.equal(w.hits,1)
 near(w.normal,(loss(1)+ignored)*factor)
 near(w.limited,0)
 near(w.available,w.normal)
 near(w.absorbed,.27*factor)
 near(w.skipped,ignored*factor)
 near(w.separation,returned*factor)
 near(w.dissipated,(loss(1)+ignored-.27-returned)*factor)
 near(slow.workInfo.absorbed,loss(.5)*factor)
 near(slow.workInfo.skipped,0)
 near(slow.workInfo.separation,0)
 if(exchange)assert.equal(report.workInfo,undefined)
 else assert.deepEqual(report.workInfo,slow.workInfo)
 w.skipped=-1
 near(repeat.workInfo.skipped,ignored*factor)
}
assert.equal(rigidCacheInfo().runs,runs,'view changes must reuse the comparison')
console.log('Compare progressive work OK · repeated launches, ignored contacts and selected motion')
