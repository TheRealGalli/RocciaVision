// Seven CPU ticks. A ball detaches the left cell of a bridge on tick 4.
// Only the bridge contributes to the group totals, not the feet or ball.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidDesign} from '../../engine/rigid-design.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

function project(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([125,300,-25]),span:1500*k},
  parts:[
   {name:'foot',part:91,repeat:2,size:xyz([200,125,500]),at:['(2*i-1)*dx',62.5*k,0],density:160},
   {name:'bridge',part:77,size:xyz([1000,500,500]),density:16},
   {name:'ball',part:0,radius:100*k,density:240}
  ],params:{dx:400*k},
  constraints:[
   {a:'bridge.bottom',b:'foot[0].top',offset:['dx',0,0]},
   {a:'ball.bottom',b:'bridge.top',offset:xyz([-250,35,0])}
  ]}
 return {design,seconds:.07,hz:100,gravity:[0,0,0],floor:null,
  properties:{'foot[0]':{fixed:true},'foot[1]':{fixed:true},ball:{velocity:[0,-1,0]}},
  fracture:{body:'bridge',mode:'groups',firstPart:501,cuts:[[.2,.75],[],[]],energyPerArea:1.2,bonds:{radius:.1}}}
}

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
const sum=(groups,key)=>groups.reduce((s,g)=>s+g[key],0)
const ids=[501,502,503],fractions=[.2,.55,.25]
function check(info,after,mass,absorbed){
 assert.equal(info.unit,'SI')
 assert.equal(info.after,after)
 const {groups,opened}=info
 assert.deepEqual(groups.map(g=>g.parts),after?[[501],[502,503]]:[ids])
 near(info.mass,mass)
 near(info.capacity,.6)
 near(info.absorbed,absorbed)
 near(info.remaining,.6-absorbed)
 assert.equal(opened.faces,after)
 near(opened.area,.25*after)
 near(opened.absorbed,.3*after)
 for(const g of groups){
  near(g.mass,mass*g.parts.reduce((s,id)=>s+fractions[ids.indexOf(id)],0))
  assert.equal(g.faces,g.parts.length-1)
  near(g.area,.25*g.faces)
  near(g.capacity,.3*g.faces)
  near(g.absorbed,g.faces?absorbed-opened.absorbed:0)
  near(g.remaining,g.capacity-g.absorbed)
 }
 // Each cut has one 0.5 m × 0.5 m interface. Once opened it contributes
 // only to opened, never to either neighbouring group.
 assert.equal(sum(groups,'faces')+opened.faces,2)
 near(sum(groups,'area')+opened.area,.5)
 near(sum(groups,'capacity')+opened.absorbed,info.capacity)
 near(sum(groups,'absorbed')+opened.absorbed,info.absorbed)
 near(sum(groups,'remaining'),info.remaining)
 near(sum(groups,'mass'),info.mass)
}

let reference
for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=project(unit,k),saved=structuredClone(spec)
 const nominal=design3d({design:spec.design,bom:true,detail:'full'})
 const beam=nominal.parts.find(p=>p.name==='bridge')
 const {mass}=nominal.bom.groups.find(g=>g.id===beam.bomGroup)
 near(mass,16*1*.5*.5)
 near(beam.mass,mass)
 assert(nominal.bom.totals.mass>mass)
 const start=rigidCacheInfo()
 const plain=await rigidScene(spec)
 const {report:r}=plain
 assert(!Object.hasOwn(r,'groupInfo'))
 assert(!Object.hasOwn(r.damage.bonds,'faces'))
 assert.equal(r.breaks.length,1)
 assert.equal(r.breaks[0].tick,4)
 assert.equal(r.breaks[0].partial,true)
 assert.equal(r.damage.bonds.exhausted,1)
 assert(r.damage.absorbed>.3&&r.damage.absorbed<.6)
 const labels=r.parts.map(p=>p.part).sort((a,b)=>a-b)
 assert.deepEqual(labels,[0,91,92,501,502,503])
 for(const [i,id] of ids.entries()){
  near(r.fracture.masses[i],mass*fractions[i])
  const part=plain.source.rigidBodies.find(p=>p.firstPart===id)
  const center=[-400,-25,375][i]
  near(part.position[0],beam.pivot[0]+center*k*nominal.frame.scale)
  near(part.position[1],beam.pivot[1])
  near(part.position[2],beam.pivot[2])
 }
 // Query out of chronological order. Stripping the optional projection
 // must leave the entire scene, including the trajectories, identical.
 async function view(groupInfo){
  const scene=await rigidScene({...spec,groupInfo})
  const {groupInfo:info,...report}=scene.report
  assert.deepEqual({...scene,report},plain)
  return info
 }
 const final=await view(true)
 const initial=await view({after:0})
 const split=await view({after:1})
 assert.equal(initial.tick,0)
 assert.equal(split.tick,r.breaks[0].tick)
 check(initial,0,mass,0)
 check(split,1,mass,r.breaks[0].energy)
 check(final,1,mass,r.damage.bonds.absorbed)
 near(final.remaining,r.damage.remaining)
 assert.deepEqual(final.groups.map(g=>g.parts),r.breaks[0].groups)
 if(reference){
  assert.deepEqual(plain.motion,reference.motion)
  // Conversion can flip the sign of a rounded zero in a quaternion.
  // Require exact equality of every serialized pose, pivot and time.
  assert.equal(JSON.stringify(plain.tracks),JSON.stringify(reference.tracks))
  assert.deepEqual(r.parts,reference.report.parts)
  near(final.absorbed,reference.report.damage.absorbed)
 }else reference=plain
 split.groups[1].parts[0]=99
 split.opened.absorbed=99
 assert.deepEqual(await view(true),final)
 assert.deepEqual(rigidCacheInfo(),{runs:start.runs+1,hits:start.hits+4})
 assert.deepEqual(spec,saved)
}

// Once expanded, the same numeric scene has no design unit metadata.
// Applying conversion factors for an exchange must not rescale the motion.
const raw=rigidDesign(project('mm',1))
const solver=await rigidScene({...raw,groupInfo:true})
const exchange={metresPerUnit:.5,kilogramsPerUnit:2}
const metric=await rigidScene({...raw,groupInfo:true,exchange})
const a=solver.report.groupInfo,b=metric.report.groupInfo
assert.equal(a.unit,'solver')
assert.equal(b.unit,'SI')
assert.deepEqual(metric.source,solver.source)
assert.deepEqual(metric.tracks,solver.tracks)
assert.deepEqual(metric.report.parts,solver.report.parts)
near(b.mass,2*a.mass)
near(b.opened.area,.25*a.opened.area)
near(b.opened.absorbed,.5*a.opened.absorbed)
for(const key of ['capacity','absorbed','remaining'])near(b[key],.5*a[key])
for(const [i,g] of a.groups.entries()){
 const m=b.groups[i]
 assert.deepEqual(m.parts,g.parts)
 near(m.mass,2*g.mass)
 near(m.area,.25*g.area)
 for(const key of ['capacity','absorbed','remaining'])near(m[key],.5*g[key])
}
console.log('design groupInfo OK · unequal cuts, BOM mass, face energy, mm/cm/m, SI exchange and reuse')
