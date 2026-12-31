// The box translates toward the sphere at +0.25 m/s. The signed launch
// component, the normal approach speed and the display scale are distinct.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y,tol=1e-9)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
const compare={body:'ball',axis:'x',values:[-.75,-1.25,.75]}
const threshold=2*.4*1*.55
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([40,30,-15]),span:1500*k},parts:[
  {name:'box',part:41,size:xyz([500,400,1000]),at:[0,0,0],density:20},
  {name:'ball',part:7,radius:100*k,at:xyz([385,0,0]),density:3/(4*Math.PI*.1**3)}
 ]}
 const body=v=>({velocity:[v,0,0],friction:0,restitution:.5})
 return {design,hz:100,fps:100,seconds:.05,at:.25,floor:null,gravity:[0,0,0],
  linearCCD:true,maxSubsteps:1,properties:{box:body(.25),ball:body(0)},
  fracture:{body:'box',cuts:[[.2,.8],[],[]],firstPart:501,energyPerArea:.55,separation:.5}}
}

function verifyRow(row,single){
 const {si,workInfo:w,value:v}=row
 const {exchange:x,damage}=single.report
 const speed=.25-v,energy=speed>0 ? .5*.8*(1-.5**2)*speed**2 : 0
 assert.equal(si.valueMps,v)
 assert.deepEqual(w,single.report.workInfo)
 assert.equal(w.unit,'SI')
 near(si.peakJ,energy)
 near(si.peakJ,damage.peak)
 near(si.remainingJ,Math.max(0,threshold-energy))
 near(si.remainingJ,damage.remaining)
 near(si.peakJ,w.available)
 near(si.remainingJ+w.absorbed,threshold)
 near(w.absorbed+w.separation+w.dissipated,w.available)
 assert.equal(row.breaks,Number(energy>threshold))
 if(speed>0){
  const [hit]=x.events
  near(hit.localTime,.035/speed,1e-8)
  near(si.firstSpeedMps,speed)
  near(si.firstSpeedMps,hit.speedMps)
  near(si.firstImpulseNs,1.5*.8*speed)
  near(si.firstImpulseNs,hit.impulseNs)
  if(row.breaks){
   near(si.peakJ,x.breaks[0].energyJ)
   near(w.separation,x.breaks[0].separationEnergyJ)
   near(w.separation,.1175)
  }
 }else{
  assert.equal(x.events.length,0)
  assert.equal(row.first,null)
  assert.equal(si.firstSpeedMps,null)
  assert.equal(si.firstImpulseNs,null)
  assert.equal(w.hits,0)
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=fixture(unit,k),saved=structuredClone({spec,compare})
 const model=design3d({design:spec.design,detail:'full'})
 near(model.parts[0].mass,4)
 near(model.parts[1].mass,1)
 const direct=[]
 for(const v of compare.values){
  const one=structuredClone(spec)
  one.properties.ball.velocity[0]=v
  direct.push(await rigidScene({...one,workInfo:true,exchange:{}}))
 }

 // The design supplies SI even when exchange is absent. Projecting
 // rows with hidden events must preserve both the raw table and motion.
 const plain=await rigidScene({...spec,compare})
 const runs=rigidCacheInfo().runs
 const metric=await rigidScene({...spec,compare:{...compare,si:true},eventLimit:0})
 assert.equal(rigidCacheInfo().runs,runs)
 assert.equal(metric.report.events.length,0)
 assert(!Object.hasOwn(metric.report,'workInfo'))
 for(const [i,row] of metric.report.compare.rows.entries()){
  const {si,...raw}=row
  assert.deepEqual(raw,plain.report.compare.rows[i])
  assert(!Object.hasOwn(raw,'workInfo'))
  assert.equal(si.valueMps,compare.values[i])
  assert.equal(si.firstSpeedMps,raw.first?.speed??null)
  assert.equal(si.firstImpulseNs,raw.first?.impulse??null)
  assert.equal(si.peakJ,raw.peak)
  assert.equal(si.remainingJ,raw.remaining)
 }
 for(const key of ['source','motion','tracks'])assert.deepEqual(metric[key],plain[key])

 for(const [apply,one] of direct.entries()){
  const selected=await rigidScene({...spec,workInfo:true,exchange:{},
   compare:{...compare,apply,si:true,workInfo:true}})
  const {report:r}=selected
  for(const [i,row] of r.compare.rows.entries()){
   const {workInfo,...rest}=row
   assert.deepEqual(rest,metric.report.compare.rows[i])
   verifyRow(row,direct[i])
  }
  assert.deepEqual(r.workInfo,r.compare.rows[apply].workInfo)
  assert.deepEqual(r.exchange,one.report.exchange)
  for(const key of ['source','motion','tracks'])assert.deepEqual(selected[key],one[key])
  // A contact within a tick must have a native pose at that instant.
  const binding=selected.motion.find(b=>b.firstPart===7)
  const track=selected.tracks[binding.rigid]
  const [event]=r.exchange.events
  const time=event?.localTime??spec.seconds
  const index=event?track.times.findIndex(t=>Math.abs(t-time)<1e-9):track.poses.length-1
  assert(index>0)
  const x=model.parts[1].pivot[0]+compare.values[apply]*time/model.frame.metresPerUnit
  near(track.poses[index][0],x,1e-5)
 }

 // With fracture disabled the same first-hit data are measurable, but
 // there is no energy budget, even in the row without contact.
 const {fracture,...intact}=spec
 const unbroken=await rigidScene({...intact,compare:{...compare,si:true}})
 for(const [i,{si}] of unbroken.report.compare.rows.entries()){
  assert.deepEqual(si,{...metric.report.compare.rows[i].si,peakJ:null,remainingJ:null})
 }
 assert.deepEqual({spec,compare},saved)
}
console.log('rigid compare SI design OK · signed launches, density, fracture budgets and native poses in mm/cm/m')
