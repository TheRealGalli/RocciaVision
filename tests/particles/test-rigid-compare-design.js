// A 90° turn places the hammer's short local Y axis along world X.
// The two free bodies share a transverse drift and start 80 mm apart.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=tol,x+' != '+y)
const at=1.25,seconds=.01,restitution=.5
const hammerMass=800*.08*.02*.06,ballMass=1200*4*Math.PI*.02**3/3
const compare={body:'hammer',axis:'x',values:[-3,20,12],apply:1}
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([-40,10,-5]),span:300*k},parts:[
  {name:'hammer',part:41,at:xyz([-110,20,-10]),size:xyz([80,20,60]),rotate:[0,0,90],density:800},
  {name:'ball',part:7,at:xyz([0,20,-10]),radius:20*k,density:1200}
 ]}
 const body=v=>({velocity:[v,.5,-.25],restitution,friction:0})
 return {design,hz:100,fps:100,seconds,at,floor:null,gravity:[0,0,0],maxSubsteps:1,
  linearCCD:true,properties:{hammer:body(2),ball:body(0)},exchange:{}}
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=fixture(unit,k)
 const saved=structuredClone({spec,compare})
 const model=design3d({design:spec.design,detail:'full'})
 assert(model.pass)
 near(model.parts[0].mass,hammerMass)
 near(model.parts[1].mass,ballMass)

 // Independent single-tick runs supply the actual CCD and substep counters.
 // Use the physical masses for the impulse, independent of solver output.
 const trials=[]
 for(const value of compare.values){
  const one=structuredClone(spec)
  one.properties.hammer.velocity[0]=value
  const scene=await rigidScene(one)
  const {events,diagnostics}=scene.report
  assert.equal(diagnostics.impacts,value>0?1:0)
  if(value>0){
   const [event]=events
   near(event.time,at+.08/value)
   near(event.speed,value)
   near(event.impulse,(1+restitution)*value/(1/hammerMass+1/ballMass))
  }
  trials.push(scene)
 }

 const result=await rigidScene({...spec,compare})
 const summary=result.report.compare
 assert(summary,'expected report.compare for a rigid design')
 assert.equal(summary.body,compare.body)
 assert.equal(summary.axis,compare.axis)
 assert.equal(summary.apply,compare.apply)
 assert.deepEqual(summary.rows.map(r=>r.value),compare.values)
 for(const [i,row] of summary.rows.entries()){
  const {diagnostics:d,events}=trials[i].report
  assert.equal(row.impacts,d.impacts)
  assert.equal(row.limitedTicks,d.limitedTicks)
  assert.equal(row.skipped,d.linearCCD.skipped)
  assert.equal(row.exhausted,d.linearCCD.exhausted)
  assert.equal(row.breaks,0)
  for(const key of ['detachedAt','peak','remaining'])assert.equal(row[key],null,key)
  if(!events.length)assert.equal(row.first,null)
  else{
   const [event]=events
   for(const key of ['a','b'])assert.equal(row.first[key],event[key])
   for(const key of ['time','speed','impulse'])near(row.first[key],event[key])
  }
 }

 // The selected run is neither the last trial nor the original 2 m/s.
 const selected=trials[compare.apply]
 assert.deepEqual(result.source,model.source)
 for(const key of ['source','motion','tracks'])assert.deepEqual(result[key],selected[key])
 for(const key of ['parts','events','exchange','diagnostics','poses'])
  assert.deepEqual(result.report[key],selected.report[key])
 const {time,impulse}=summary.rows[compare.apply].first
 const [hit]=result.report.exchange.events
 near(time,at+.004)
 near(hit.time,time)
 near(hit.impulseNs,impulse)
 const velocities=[[20,.5,-.25],[0,.5,-.25]]
 const t=time-at,units=1/model.frame.metresPerUnit
 for(const [i,{part,pivot}] of model.parts.entries()){
  const binding=result.motion.find(b=>b.firstPart===part)
  assert(binding)
  const track=result.tracks[binding.rigid]
  const index=track.times?.findIndex(x=>Math.abs(x-t)<1e-10)
  assert(index>0&&index<track.poses.length-1,'missing native contact pose for '+part)
  const pose=track.poses[index],end=track.poses.at(-1)
  const deltaV=i===0?-impulse/hammerMass:impulse/ballMass
  for(let j=0;j<3;j++){
   const v=velocities[i][j]
   near(pose[j],pivot[j]+units*v*t,1e-6)
   const change=j===0?deltaV*(seconds-t):0
   near(end[j],pivot[j]+units*(v*seconds+change),1e-6)
  }
  // The leading face and the sphere surface meet at the same native point.
  near(pose[0]+(i===0 ? .01 : -.02)*units,60,1e-6)
 }
 assert.deepEqual({spec,compare},saved)
}
console.log('rigid compare design OK · mm/cm/m, density-derived impulses, selected tracks and native 4 ms contact')
