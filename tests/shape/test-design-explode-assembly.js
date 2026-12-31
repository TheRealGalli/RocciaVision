// Registered MCP handler and the CPU motion evaluator, no scene or renderer.
import assert from 'node:assert/strict'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {compileParticleMotion,writeParticleMotion,motionRows,motionPoint} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

let run,schema
registerShapeTools((name,title,description,props,required,handler)=>{
 if(name==='design_3d'){run=handler;schema=props}
},{txt:value=>JSON.stringify(value)})
const explode={axis:'y',gap:10,fixed:'base',groups:[['lid','pin']]}
const base={name:'base',part:101,size:[100,20,80],at:[0,10,0],density:500}
const lid={name:'lid',part:0,size:[80,8,60],density:900}
const pin={name:'pin',part:0xffffff,radius:4,height:16,density:7800}
const frame={center:[15,40,-9],span:300}
const fasten={a:'pin.bottom',b:'lid.top',offset:[18,0,-12]}
const simple={unit:'mm',frame,parts:[base,lid,pin],constraints:[{a:'lid.bottom',b:'base.top'},fasten]}
// The tray's local X and the tube's radius both contribute to their Y spans.
// The cap must clear the top of the pin, well above the lid itself.
const stacked={unit:'mm',frame,parts:[base,
 {name:'tray',part:52,size:[48,8,20],rotate:[0,0,30],at:[0,36,0],density:500},
 {name:'tube',part:33,radius:12,innerRadius:6,height:12,rotate:[60,0,0],at:[0,65,0],density:800},
 lid,pin,{name:'cap',part:9,radius:5,at:[18,109,-12],density:850},
 {name:'washer',part:73,radius:10,innerRadius:5,height:6,at:[0,-5,0],density:7800}],
 constraints:[{a:'lid.bottom',b:'base.top',offset:[0,59,0]},fasten]}
const call=(design,extra={})=>JSON.parse(run({design,detail:'full',bom:true,...extra})[0])
const near=(x,y,tol=1e-9)=>assert(Math.abs(x-y)<=tol,x+' != '+y)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
// Independent projections on world Y, in mm. Avoid using the engine's
// support function to check its own bounds.
const half={base:10,lid:4,pin:8,cap:5,washer:3,
 tray:24*Math.sin(Math.PI/6)+4*Math.cos(Math.PI/6),
 tube:6*Math.cos(Math.PI/3)+12*Math.sin(Math.PI/3)}
assert(schema.explode)
function checkAssembly(design,layers){
 const original=structuredClone(design)
 const rest=call(design),open=call(design,{explode})
 assert(rest.pass&&open.pass)
 assert.deepEqual(design,original)
 assert.deepEqual(open.source,{design:original})
 for(const field of ['source','parts','frame','bounds','bom','massProperties'])
  assert.deepEqual(open[field],rest[field],field)
 assert.deepEqual(open.parts.map(p=>p.part),design.parts.map(p=>p.part))
 const e=open.explode
 assert.deepEqual([e.axis,e.unit,e.fixed,e.gap],['y','mm','base',10])
 assert.equal(e.groupCount,layers.length)
 assert.equal(e.movingCount,design.parts.length-1)
 assert.deepEqual(e.groups.map(g=>g.parts),layers)
 const shifts=new Map()
 for(const {parts,shift} of e.groups){
  assert.deepEqual([shift[0],shift[2]],[0,0])
  for(const name of parts)shifts.set(name,shift[1])
 }
 assert.equal(shifts.get('base'),0)
 if(design===simple)assert.deepEqual(e.groups[1],{parts:['lid','pin'],shift:[0,10,0]})
 else near(shifts.get('washer'),-8)

 const joints=compileParticleMotion(open.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 const byName=new Map(rest.parts.map(part=>[part.name,part]))
 const slot=id=>joints.find(j=>j.first<=id&&id<=j.last)?.slot
 assert.equal(slot(base.part),undefined)
 const internal=distance(byName.get('lid').pivot,byName.get('pin').pivot)
 for(const p of [0,.25,.5,.75,1,0]){
  writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  const centers={}
  for(const part of rest.parts){
   const {part:id,name,pivot,anchors}=part
   const index=slot(id)
   if(name!=='base')assert(Number.isInteger(index))
   const move=point=>index===undefined?point:motionPoint(rows,index,point)
   centers[name]=move(pivot)
   const dy=shifts.get(name)*rest.frame.scale*p
   // Include a point away from the centre to catch unintended rotation.
   for(const point of [pivot,anchors.right.pivot]){
    const [x,y,z]=point
    near(distance(move(point),[x,y+dy,z]),0,5e-5)
   }
  }
  near(distance(centers.lid,centers.pin),internal,5e-5)
  // Convert the actually played centres back from the model frame.
  const y=name=>centers[name][1]/rest.frame.scale+rest.frame.center[1]
  let top
  for(const names of layers){
   const lo=Math.min(...names.map(name=>y(name)-half[name]))
   const hi=Math.max(...names.map(name=>y(name)+half[name]))
   if(top!==undefined){
    assert(lo-top>=p*e.gap-5e-5)
    if(p===1)near(lo-top,e.gap,5e-5)
   }
   top=hi
  }
 }
}
checkAssembly(simple,[['base'],['lid','pin']])
checkAssembly(stacked,[['washer'],['base'],['tray'],['tube'],['lid','pin'],['cap']])

// Requesting contact diagnostics also provides suggested motion pairs.
// At rest its nominal measurements must still match. Only the lid-pin
// contact survives separation from the base.
const bom={contacts:true}
const plain=call(simple,{bom}),withMotion=call(simple,{explode,bom})
const {motionPairs,...contacts}=withMotion.bom.contacts
assert.deepEqual({...withMotion.bom,contacts},plain.bom)
assert.equal(contacts.counts.touching,2)
assert(motionPairs.some(q=>q.a==='lid'&&q.b==='base'))
const end=call(simple,{explode,bom:{contacts:{p:1}}})
assert.deepEqual(end.bom.contacts.pairs.touching.map(q=>q.parts),[[0,0xffffff]])
console.log('design_3d explode OK · fixed base, grouped lid and pin, rotated tray, tilted tube, 10 mm gaps, stable BOM and IDs')
