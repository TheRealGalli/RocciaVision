// A 4 kg panel falls flat onto four corners. At 20 Hz the second tick
// has approach speed 1 m/s and rebound speed 0.5 m/s. One impact supplies
// 1.5 J, regardless of how many corners or events the caller inspects.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const mass=32*.5**3,work=.5*mass*(1-.5**2),area=.5**2
function fixture(unit,k,full){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([40,220,-30]),span:900*k},parts:[
  {name:'panel',part:77,size:xyz([500,500,500]),at:xyz([125,299.9,-62.5]),density:32}
 ]}
 return {design,hz:20,fps:20,at:.25,seconds:.1,gravity:[0,-10,0],floor:0,iterations:32,
  properties:{panel:{restitution:.5,friction:0}},
  fracture:{body:'panel',mode:'groups',accumulate:full,separation:.5,firstPart:501,
   cuts:[[.2,.8],[],[]],planeEnergyPerArea:[[1,full?3:7],[],[]],
   bonds:{radius:.05,distributed:true}}}
}

function balance(report,mode,absorbed,separation){
 const {workInfo:w,damage}=report
 assert.equal(w.unit,'SI')
 assert.equal(w.mode,mode)
 assert.equal(w.eligible,1)
 assert.equal(w.hits,1)
 assert.equal(w.hits,damage.hits)
 near(w.normal,work)
 near(w.limited,0)
 near(w.available,work)
 near(w.normal,w.limited+w.available)
 near(w.skipped,0)
 near(w.absorbed,absorbed)
 near(w.absorbed,damage.absorbed)
 near(w.separation,separation)
 near(w.dissipated,work-absorbed-separation)
 near(w.available,w.absorbed+w.separation+w.dissipated)
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const model=design3d({design:fixture(unit,k,false).design,detail:'full'})
 near(model.parts[0].mass,mass)
 for(const full of [false,true]){
  const spec=fixture(unit,k,full),saved=structuredClone(spec)
  const threshold=area*(1+(full?3:7))
  const absorbed=Math.min(work,threshold)
  const separation=.5*(work-absorbed)
  const mode=full?'cumulative':'last'
  const start=rigidCacheInfo()
  // Start without any views or visible events. Adding them later must
  // recover the entire energy budget from the same numerical simulation.
  const plain=await rigidScene({...spec,eventLimit:0})
  assert(!Object.hasOwn(plain.report,'workInfo'))
  const only=await rigidScene({...spec,workInfo:true,eventLimit:0})
  balance(only.report,mode,absorbed,separation)
  assert(!Object.hasOwn(only.report,'exchange'))
  const views={...spec,workInfo:true,exchange:{},groupInfo:{after:1}}
  const shown=await rigidScene({...views,eventLimit:1})
  const hidden=await rigidScene({...views,eventLimit:0})
  const {exchange:x,groupInfo:g,workInfo:w}=shown.report
  balance(shown.report,mode,absorbed,separation)
  assert.deepEqual(w,only.report.workInfo)
  assert.equal(x.totalImpacts,1)
  assert.equal(x.events.length,1)
  const [hit]=x.events
  near(hit.impulseNs,mass*1.5)
  near(hit.speedMps,1)
  near(w.normal,.5*hit.impulseNs*hit.speedMps*(1-.5))
  assert.equal(x.breaks.length,1)
  const [cut]=x.breaks
  assert.equal(cut.tick,2)
  near(cut.energyJ,w.available)
  near(cut.thresholdJ,threshold)
  near(cut.separationEnergyJ,w.separation)
  assert.equal(g.unit,'SI')
  assert.equal(g.massSource,'density')
  assert.equal(g.after,1)
  assert.equal(g.tick,cut.tick)
  near(g.mass,mass)
  near(g.capacity,threshold)
  near(g.absorbed,w.absorbed)
  near(g.remaining,threshold-absorbed)
  near(g.opened.absorbed+g.groups.reduce((s,row)=>s+row.absorbed,0),w.absorbed)
  if(full){
   // Both planes consume 1 J together. Half of the surplus is converted
   // into separation energy. The other half stays dissipated.
   assert.equal(g.opened.faces,2)
   near(g.opened.absorbed,1)
   assert.deepEqual(g.groups.map(row=>row.parts),[[501],[502],[503]])
   near(w.separation,.25)
   near(w.dissipated,.25)
  }else{
   // A partial break leaves 1.25 J on the surviving interface.
   assert(cut.partial)
   assert.equal(g.opened.faces,1)
   near(g.opened.absorbed,.25)
   near(g.groups[1].absorbed,1.25)
   assert.deepEqual(g.groups.map(row=>row.parts),[[501],[502,503]])
   assert.deepEqual(cut.groups,g.groups.map(row=>row.parts))
  }
  assert.equal(hidden.report.events.length,0)
  assert.equal(hidden.report.exchange.events.length,0)
  assert.equal(hidden.report.exchange.totalImpacts,1)
  assert(hidden.report.exchange.truncated)
  assert.deepEqual(hidden.report.exchange.breaks,x.breaks)
  assert.deepEqual(hidden.report.workInfo,w)
  assert.deepEqual(hidden.report.groupInfo,g)
  for(const scene of [only,shown,hidden]){
   for(const key of ['source','motion','tracks'])assert.deepEqual(scene[key],plain[key])
   assert.deepEqual(scene.report.damage,plain.report.damage)
  }
  assert.deepEqual(rigidCacheInfo(),{runs:start.runs+1,hits:start.hits+3})
  assert.deepEqual(spec,saved)
 }
 // The 2 J threshold instead keeps the panel intact in all-at-once mode.
 const peak=fixture(unit,k,false)
 peak.fracture.mode='all'
 const {report}=await rigidScene({...peak,workInfo:true,eventLimit:0})
 assert.equal(report.breaks.length,0)
 balance(report,'peak',work,0)
}
console.log('rigid workInfo design OK · SI energy, partial and full release, hidden events and reuse in mm/cm/m')
