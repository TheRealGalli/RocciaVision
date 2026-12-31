import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// Normal, centred impact. Reduced mass 4/5 and restitution 1/2 give
// work 0.3 v². Each local cut spans 3 units² and costs 0.24. At speed
// one the near cut opens alone, at 1.5 both open in the same tick.
const spec={seconds:.1,hz:100,fps:25,gravity:[0,0,0],floor:null,units:70,groupInfo:true,eventLimit:0,
 bodies:[
  {id:'slab',position:[0,0,0],size:[2,1,3],mass:4,restitution:.5,friction:0},
  {id:'probe',position:[0,.64,0],radius:.1,mass:1,restitution:.5,friction:0}],
 fracture:{mode:'groups',body:'slab',firstPart:7,cuts:[[.1,.45],[],[]],energyPerArea:.08,
   bonds:{radius:.05},progressive:true,accumulate:true,separation:0}}
const compare={body:'probe',axis:'y',values:[-1,-1.5,-.5],apply:0}
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const raw=await rigidScene({...spec,compare})
assert.deepEqual(raw.report.groupInfo.groups.map(g=>g.parts),[[7,8],[9]])
assert.deepEqual(raw.report.compare.rows.map(r=>r.breaks),[1,1,0])
const runs=rigidCacheInfo().runs
for(const [m,kg,workInfo] of [[.2,3,false],[2,.5,true]]){
 const exchange={metresPerUnit:m,kilogramsPerUnit:kg}
 const {report,tracks}=await rigidScene({...spec,exchange,compare:{...compare,si:true,workInfo}})
 assert.deepEqual(tracks,raw.tracks)
 assert.deepEqual(report.events,[])
 const factor=kg*m*m
 for(const [i,row] of report.compare.rows.entries()){
   const {si,workInfo:work,...original}=row
   assert.deepEqual(original,raw.report.compare.rows[i])
   const v=compare.values[i],loss=.3*v*v
   near(row.peak,loss)
   near(row.remaining,Math.max(0,.48-loss))
   near(si.peakJ,row.peak*factor)
   near(si.remainingJ,row.remaining*factor)
   near(si.valueMps,v*m)
   near(si.firstSpeedMps,-v*m)
   near(si.firstImpulseNs,-1.2*v*m*kg)
   if(workInfo){
     assert.equal(work.unit,'SI')
     near(work.available,si.peakJ)
     near(work.absorbed+si.remainingJ,.48*factor)
   }else assert.equal(work,undefined)
 }
 const [partial,complete]=report.compare.rows
 near(partial.si.remainingJ,report.groupInfo.remaining)
 near(partial.si.peakJ,report.exchange.breaks[0].energyJ)
 assert(partial.si.remainingJ>0)
 assert.equal(complete.si.remainingJ,0)
 assert(complete.si.peakJ>report.groupInfo.capacity)
}
assert.equal(rigidCacheInfo().runs,runs,'SI views must reuse the raw launches')
const selected=await rigidScene({...spec,compare:{...compare,apply:1}})
assert.deepEqual(selected.report.groupInfo.groups.map(g=>g.parts),[[7],[8],[9]])
assert.deepEqual(selected.report.compare.rows,raw.report.compare.rows)
console.log('Group SI comparison OK · partial and complete opening, original rows and changed exchange scales')
