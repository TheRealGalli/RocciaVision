// A 4 kg cube falls flat from rest onto four corners. At 20 Hz the
// second tick reaches the floor at 1 m/s. One rebound at e=0.5 gives
// 6 N s of impulse and 1.5 J of available normal work for the whole hit.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y,tol=1e-9)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
const mass=32*.5**3,work=.5*mass*(1-.5**2),area=.5**2
const radius=.05
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([40,220,-30]),span:900*k},parts:[
  {name:'panel',part:77,size:xyz([500,500,500]),at:xyz([125,299.9,-62.5]),density:32}
 ]}
 return {design,hz:20,fps:20,seconds:.1,gravity:[0,-10,0],floor:0,iterations:32,
  properties:{panel:{restitution:.5,friction:0}},exchange:{},groupInfo:true,
  fracture:{body:'panel',mode:'groups',firstPart:501,cuts:[[.2,.8],[],[]],
   planeEnergyPerArea:[[12,12],[],[]],bonds:{radius,detail:true}}}
}

function verify(scene,distributed,capacity){
 const {damage:d,events,breaks,exchange,groupInfo,diagnostics,fracture}=scene.report
 assert.equal(diagnostics.impacts,1)
 assert.equal(events.length,1)
 assert.equal(exchange.events.length,1)
 const [hit]=exchange.events
 assert.equal(hit.a,'panel')
 assert.equal(hit.b,null)
 assert.equal(hit.tick,2)
 near(hit.localTime,.1)
 near(hit.speedMps,1)
 near(hit.impulseNs,6)
 assert.equal(groupInfo.unit,'SI')
 assert.equal(groupInfo.massSource,'density')
 near(groupInfo.mass,mass)
 for(const [i,f] of [.2,.6,.2].entries())near(fracture.masses[i],mass*f)
 assert.equal(d.hits,1)
 near(d.peak,work)
 near(d.threshold,2*capacity)
 near(d.absorbed,work)
 near(d.remaining,2*capacity-work)
 near(groupInfo.absorbed,work)
 near(groupInfo.remaining,d.remaining)
 const {bonds}=d
 near(bonds.absorbed,work)
 assert.equal(bonds.faces.length,2)
 assert.equal(bonds.planes.length,2)
 if(distributed){
  assert.deepEqual(bonds.distribution,{hits:1,points:4,multiPointHits:1,maxPoints:4,fallbackHits:0})
 }else assert(!Object.hasOwn(bonds,'distribution'))

 // The reported representative corner is 0.1 m and 0.4 m from the
 // planes, in either order. The single-point weights are 13:1. The
 // four-point result is symmetric because the net angular impulse is zero.
 const x=hit.pointMetres[0]-.125
 near(Math.abs(x),.25)
 const closest=x<0?0:1
 const nearWork=Math.min(capacity,work*13/14)
 const split=!distributed&&nearWork===capacity
 assert.equal(breaks.length,Number(split))
 assert.equal(bonds.exhausted,Number(split))
 assert.equal(groupInfo.opened.faces,Number(split))
 near(groupInfo.opened.absorbed,split?capacity:0)
 if(split){
  assert(breaks[0].partial)
  assert.deepEqual(breaks[0].groups,closest===0?[[501],[502,503]]:[[501,502],[503]])
 }else assert.deepEqual(groupInfo.groups.map(g=>g.parts),[[501,502,503]])
 for(const [i,plane] of bonds.planes.entries()){
  const wanted=distributed?work/2:i===closest?nearWork:work-nearWork
  assert.equal(plane.axis,'X')
  assert.equal(plane.index,i)
  near(plane.area,area)
  near(plane.capacity,capacity)
  near(plane.absorbed,wanted)
  near(plane.remaining,capacity-wanted)
  near(bonds.faces.find(f=>f.plane===i).absorbed,wanted)
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const args=fixture(unit,k),saved=structuredClone(args)
 const model=design3d({design:args.design,detail:'full'})
 assert(model.pass)
 near(model.parts[0].mass,mass)
 // First measure the unsaturated split. Then cap each plane at 1 J,
 // so only the representative-point model detaches an outer layer.
 for(const capacity of [3,1]){
  const fracture={...args.fracture,planeEnergyPerArea:[[capacity/area,capacity/area],[],[]]}
  const plain=await rigidScene({...args,fracture})
  verify(plain,false,capacity)
  const bonds={...fracture.bonds,distributed:true}
  const shared=await rigidScene({...args,fracture:{...fracture,bonds}})
  verify(shared,true,capacity)
  assert.deepEqual(shared.report.events,plain.report.events)
  assert.deepEqual(shared.source,plain.source)
  if(capacity===3){
   assert.deepEqual(shared.motion,plain.motion)
   assert.deepEqual(shared.tracks,plain.tracks)
  }
 }
 assert.deepEqual(args,saved)
}
console.log('rigid distributed design OK · one flat impact, four corners, symmetric work and density in mm/cm/m')
