// The two literals in the guide are the only fixtures. Four initial parts,
// three material cells and seven CPU ticks. No sampling or media output.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {design3d} from '../../engine/design-3d.js'
import {rigidDesign} from '../../engine/rigid-design.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const guide=readFileSync(new URL('../../guides/design-3d.md',import.meta.url),'utf8')
const section=guide.split('## Dal progetto al distacco di un gruppo di celle')[1].split('\n## ')[0]
const input=JSON.parse(section.match(/\x60{3}json\s*([^\x60]+)/)[1])
const scene=JSON.parse(section.match(/const scena = (\{[\s\S]*?\n\})\n/)[1])
const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=tol,x+' != '+y)
function vector(a,b,tol){
 assert.equal(a.length,b.length)
 a.forEach((v,i)=>near(v,b[i],tol))
}
function dimensions(unit,k,heightMm){
 const d=structuredClone(input.design)
 // Only the two feet vary. Preserve their mass and the guide's formula
 // for the centres, including the native conversion to SI by rigidDesign.
 d.parts[0].density*=d.params.h/heightMm
 d.params.h=heightMm
 if(unit==='mm')return d
 d.unit=unit
 d.tolerance=1e-9*k
 for(const key of ['luce','L','base','h'])d.params[key]*=k
 const scale=v=>typeof v==='number'?v*k:v
 for(const p of d.parts){
  if(p.size)p.size=p.size.map(scale)
  if(p.radius)p.radius*=k
  if(p.at)p.at=p.at.map(scale)
 }
 return d
}

const sphere=240*4*Math.PI*.1**3/3
const groups=[[10],[11,12]]
async function checkBridge(heightMm){
 const h=heightMm/1000,measurements=[]
 let reference
 for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
  const args={...input,design:dimensions(unit,k,heightMm)}
  const nominal=design3d(args)
  assert(nominal.pass&&nominal.constrained&&nominal.audit.pass)
  assert.deepEqual(nominal.bom.groups.map(g=>g.quantity),[2,1,1])
  vector(nominal.bom.groups.map(g=>g.mass),[4,4,sphere])
  near(nominal.bom.totals.mass,8+sphere)
  assert.equal(nominal.bom.contacts.reused,3)
  assert.deepEqual(nominal.bom.contacts.counts,{touching:3,overlap:0,unresolved:0})
  assert.equal(nominal.bom.contacts.components[0].size,4)
  assert.equal(nominal.balance.status,'inside')
  assert.deepEqual(nominal.balance.contacts.map(c=>c.name),['piede[0]','piede[1]'])
  near(nominal.balance.margin,250*k)
  near(nominal.balance.projection[0],-250*k*sphere/(8+sphere))
  near(nominal.checks[0].value,0)

  // Vary the solved recipe, leaving the original assembly at rest.
  const {design}=nominal.source
  design.params.luce=35*k
  const lifted=design3d({...args,design,balance:false})
  assert.equal(args.design.params.luce,0)
  assert(lifted.pass)
  near(lifted.checks[0].value,35*k)
  assert.deepEqual(lifted.bom.contacts.isolated,['sfera'])
  assert.equal(lifted.bom.contacts.counts.touching,2)
  const spec={...scene,design},copy=structuredClone(spec)
  const converted=rigidDesign(spec)
  const [left,right,beam,ball]=converted.bodies
  assert.equal(left.fixed,true)
  assert.equal(right.fixed,true)
  vector(left.position,[-.4,h/2,0])
  vector(right.position,[.4,h/2,0])
  vector(left.size,[.2,h,.5])
  vector(right.size,[.2,h,.5])
  vector(converted.bodies.map(b=>b.mass),[2,2,4,sphere])
  vector(beam.position,[0,h+.25,0])
  vector(beam.size,[1,.5,.5])
  vector(ball.position,[-.25,h+.635,0])
  near(ball.radius,.1)
  vector(ball.velocity,[0,-1,0])
  near(ball.position[1]-ball.radius-beam.position[1]-beam.size[1]/2,.035)
  near(converted.units,1/lifted.frame.metresPerUnit)
  for(const [i,b] of converted.bodies.entries()){
   near(b.mass,lifted.parts[i].mass)
   vector(b.position.map((x,j)=>converted.origin[j]+converted.units*x),lifted.parts[i].pivot)
  }
  assert.equal(beam.part,undefined)
  assert.equal(converted.fracture.firstPart,10)
  const result=await rigidScene(spec)
  const {report:r,motion,source}=result
  assert.deepEqual(spec,copy)
  near(r.hz*r.seconds,7)
  assert.deepEqual(r.warnings,[])
  assert.equal(r.breaks.length,1)
  const hit=r.exchange.events[0],split=r.exchange.breaks[0]
  assert.equal(hit.tick,4)
  assert.equal(hit.a,'ponte')
  assert.equal(hit.b,'sfera')
  assert.deepEqual(hit.partsA,[10,11,12])
  assert.deepEqual(hit.partsB,[3])
  near(hit.speedMps,1)
  near(hit.sampleTime,.04)
  assert(hit.sampleTime>=.035&&hit.sampleTime<.035+1/r.hz)
  near(hit.pointMetres[0],-.25)
  near(hit.pointMetres[1],h+.5,.005)
  assert.equal(split.partial,true)
  assert.deepEqual(split.groups,groups)
  assert.deepEqual(r.breaks[0].groups,groups)
  assert.equal(r.damage.bonds.components,2)
  near(r.damage.area,.5)
  near(split.thresholdJ,.6)
  assert(split.energyJ>.3&&split.energyJ<.6)
  near(split.separationEnergyJ,0)
  vector(r.fracture.masses,[.8,2.4,.8])
  near(r.fracture.masses.reduce((a,b)=>a+b),beam.mass)
  const track=id=>motion.find(j=>j.firstPart===id)?.rigid
  assert.equal(track(0),undefined)
  assert.equal(track(1),undefined)
  assert(Number.isInteger(track(10))&&Number.isInteger(track(11)))
  assert.equal(track(11),track(12))
  assert.notEqual(track(10),track(11))
  for(const id of [0,1,3]){
   vector(source.rigidBodies.find(b=>b.firstPart===id).position,lifted.parts[id].pivot)
  }
  const fragments=[10,11,12].map(id=>source.rigidBodies.find(b=>b.firstPart===id))
  near(fragments.reduce((s,b)=>s+b.size[0],0),beam.size[0]*converted.units)
  vector([0,1,2].map(j=>fragments.reduce((s,b,i)=>s+b.position[j]*r.fracture.masses[i]/beam.mass,0)),
   lifted.parts[2].pivot)
  const gap=(beam.position[1]-beam.size[1]/2)-(left.position[1]+left.size[1]/2)
  const measurement={heightMm,unit,gap,tick:hit.tick,impulseNs:hit.impulseNs,
   energyJ:split.energyJ,groups:split.groups,events:r.exchange.events.length}
  measurements.push(measurement)
  if(!reference){
   reference={hit,split,events:r.exchange.events}
   // The expanded scene has no design key from which to infer exchange units.
   const expanded=await rigidScene({...converted,exchange:{metresPerUnit:1,kilogramsPerUnit:1}})
   assert.deepEqual(expanded.report,r)
   assert.deepEqual(expanded.tracks,result.tracks)
   assert.deepEqual(expanded.motion,motion)
  }else{
   near(hit.impulseNs,reference.hit.impulseNs)
   vector(hit.pointMetres,reference.hit.pointMetres)
   near(split.energyJ,reference.split.energyJ)
   assert.equal(r.exchange.events.length,reference.events.length)
   for(const [i,event] of r.exchange.events.entries()){
    const previous=reference.events[i]
    assert.deepEqual([event.tick,event.a,event.b],[previous.tick,previous.a,previous.b])
    near(event.impulseNs,previous.impulseNs)
    vector(event.pointMetres,previous.pointMetres)
   }
  }
 }
 return measurements
}
// The 125 mm feet meet the beam at an exactly representable SI height.
// At 100 mm the two faces can land on opposite sides of numerical zero.
// Fixed supports, floor disabled and zero gravity keep the incident motion
// unchanged under this vertical translation. Do not shift or round the poses.
const standard=await checkBridge(125)
const shorter=await checkBridge(100)
for(const [i,row] of shorter.entries()){
 const expected=standard[i]
 assert.equal(row.unit,expected.unit)
 assert.equal(row.events,expected.events)
 near(row.impulseNs,expected.impulseNs)
 near(row.energyJ,expected.energyJ)
}
export const bridgeMeasurements=[...standard,...shorter]
console.log('design_3d to rigid OK · 125 and 100 mm supports, mm/cm/m, SI exchange and groups, 7 ticks per scene')
