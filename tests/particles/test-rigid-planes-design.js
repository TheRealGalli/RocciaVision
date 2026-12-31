// The box's local X axis points along world -Z. A central strike shares
// work across two unequal cuts without producing any angular impulse.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {createRigidPlayer,rigidMotion} from '../../engine/core/rigid-player.js'

const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
const ids=[501,502,503],masses=[.8,2.2,1],rates=[.4,1.8]
const area=.5*.4,threshold=area*(rates[0]+rates[1])
const at=.5,seconds=.07
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([50,100,-25]),span:1500*k},parts:[
  {name:'panel',part:77,size:xyz([1000,500,400]),rotate:[0,90,0],at:[0,0,0],density:20},
  {name:'ball',part:7,radius:100*k,at:xyz([0,385,0]),density:3/(4*Math.PI*.1**3)}
 ]}
 const material={friction:0,restitution:.5}
 return {design,hz:100,fps:100,at,seconds,gravity:[0,0,0],floor:null,groupInfo:true,
  properties:{panel:{...material},ball:{...material,velocity:[0,-1,0]}},
  fracture:{body:'panel',mode:'groups',firstPart:501,cuts:[[.2,.75],[],[]],
   planeEnergyPerArea:[rates.slice(),[],[]],bonds:{radius:.1,detail:true}}}
}

// Reduced mass 0.8 kg, closing speed 1 m/s and restitution 0.5.
// Both interfaces receive more than 0.08 J before saturation. Excess
// work from the weak plane therefore goes to the surviving interface.
const work=.5*.8*(1-.5**2)
function damageCheck(d,weak){
 const strengths=weak===0?rates:rates.slice().reverse()
 assert.deepEqual(d.planeEnergyPerArea,[strengths,[],[]])
 near(d.area,2*area)
 near(d.threshold,threshold)
 near(d.absorbed,work)
 near(d.remaining,threshold-work)
 const {planes,faces}=d.bonds
 assert.equal(d.bonds.exhausted,1)
 assert.equal(planes.length,2)
 assert.equal(faces.length,2)
 for(const [i,p] of planes.entries()){
  const f=faces.find(f=>f.plane===i)
  assert.deepEqual([f.axis,f.a,f.b],['X',ids[i],ids[i+1]])
  assert.deepEqual([p.axis,p.index,p.faces,p.exhausted],['X',i,1,Number(i===weak)])
  near(p.energyPerArea,strengths[i])
  for(const item of [f,p]){
   near(item.area,area)
   near(item.capacity,area*strengths[i])
   near(item.absorbed,i===weak ? .08 : work-.08)
  }
  near(p.remaining,p.capacity-p.absorbed)
 }
}

function groupsCheck(info,weak,after){
 assert.equal(info.unit,'SI')
 assert.equal(info.massSource,'density')
 assert.equal(info.after,after)
 const {groups,opened}=info
 const split=[ids.slice(0,weak+1),ids.slice(weak+1)]
 assert.deepEqual(groups.map(g=>g.parts),after?split:[ids])
 near(info.mass,4)
 near(info.capacity,threshold)
 near(info.absorbed,after*work)
 near(info.remaining,threshold-after*work)
 assert.equal(opened.faces,after)
 near(opened.area,after*area)
 near(opened.absorbed,after*.08)
 for(const g of groups){
  near(g.mass,g.parts.reduce((sum,id)=>sum+masses[ids.indexOf(id)],0))
  assert.equal(g.faces,g.parts.length-1)
  near(g.area,area*g.faces)
  near(g.capacity,after?g.faces*.36:threshold)
  near(g.absorbed,after*g.faces*(work-.08))
  near(g.remaining,g.capacity-g.absorbed)
 }
}

// Partial detachment spends the whole impact budget on the interfaces.
// A centred strike gives every layer the intact panel's translation.
function checkMotion(scene,whole,model){
 const play=s=>createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(s,{compact:true}))))
 const player=play(scene),intact=play(whole)
 const {pivot}=model.parts[0],scale=1/model.frame.metresPerUnit
 for(const [i,id] of ids.entries()){
  const start=scene.source.rigidBodies.find(b=>b.firstPart===id).position
  near(start[0],pivot[0])
  near(start[1],pivot[1])
  near(start[2],pivot[2]+[.4,.025,-.375][i]*scale)
  // Actual samples, a point between samples and a backwards seek.
  let finalY
  for(const t of [seconds,.055,.04,0]){
   player.sample(at+t)
   intact.sample(at+t)
   const pos=player.transform(id,start)
   const ref=intact.transform(77,start)
   for(let j=0;j<3;j++)near(pos[j],ref[j],1e-6)
   if(t===seconds)finalY=pos[1]
   if(t===.04)near((finalY-pos[1])/scale,-.3*(seconds-t),1e-8)
  }
 }
}

let reference
for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=fixture(unit,k),saved=structuredClone(spec)
 const {fracture,groupInfo,...plain}=spec
 const model=design3d({design:spec.design,bom:true,detail:'full'})
 assert(model.pass)
 near(model.parts[0].mass,4)
 near(model.parts[1].mass,1)
 near(model.bom.totals.mass,5)
 const whole=await rigidScene(plain)
 near(whole.report.events[0].impulse,1.2)
 const scene=await rigidScene(spec)
 const r=scene.report
 assert.equal(r.breaks.length,1)
 const [hit]=r.breaks
 assert.equal(hit.tick,4)
 assert.equal(hit.partial,true)
 near(hit.threshold,threshold)
 near(hit.energy,work)
 near(hit.separationEnergy,0)
 assert.deepEqual(hit.groups,[[501],[502,503]])
 for(const [i,m] of masses.entries())near(r.fracture.masses[i],m)
 damageCheck(r.damage,0)
 groupsCheck(r.groupInfo,0,1)
 const initial=await rigidScene({...spec,groupInfo:{after:0}})
 groupsCheck(initial.report.groupInfo,0,0)
 assert.deepEqual(initial.tracks,scene.tracks)
 assert.deepEqual(initial.motion,scene.motion)
 checkMotion(scene,whole,model)
 if(reference){
  assert.deepEqual(scene.motion,reference.motion)
  assert.equal(JSON.stringify(scene.tracks),JSON.stringify(reference.tracks))
 }else reference=scene

 // The same damage is diagnostic only in all-at-once mode.
 const all=await rigidScene({...plain,fracture:{...fracture,mode:'all'}})
 assert.equal(all.report.breaks.length,0)
 damageCheck(all.report.damage,0)
 assert.deepEqual(spec,saved)
}

// Reversing the strengths preserves total capacity but opens the other cut.
const reversed=fixture('mm',1)
reversed.fracture.planeEnergyPerArea[0].reverse()
const swapped=await rigidScene(reversed)
damageCheck(swapped.report.damage,1)
groupsCheck(swapped.report.groupInfo,1,1)
assert.deepEqual(swapped.report.breaks[0].groups,[[501,502],[503]])
// At 1.5 m/s the dissipated 0.675 J also clears the combined threshold.
const {groupInfo, ...strong}=fixture('mm',1)
strong.fracture.mode='all'
strong.properties.ball.velocity[1]=-1.5
const full=await rigidScene(strong)
assert.equal(full.report.breaks.length,1)
near(full.report.breaks[0].energy,work*1.5**2)
near(full.report.damage.absorbed,threshold)
near(full.report.damage.remaining,0)
assert.equal(full.report.damage.bonds.exhausted,2)
console.log('rigid design plane energy OK · SI thresholds, unequal layers, group mass and native motion in mm/cm/m')
