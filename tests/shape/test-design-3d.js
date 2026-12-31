import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'
import {cloud} from '../../engine/cloud.js'
import model from '../../engine/core/worlds/model.js'

const near=(x,y,t=1e-8)=>assert(Math.abs(x-y)<t,x+' != '+y)
const unit='mm',origin=[0,0,0]
const pin={unit,params:{hole:'shaft+play',shaft:4,play:.25,off:.1},
 parts:[
  {name:'bush',part:7,at:origin,radius:7,height:10,innerRadius:'hole',rotate:[90,0,0]},
  {name:'pin',part:12,radius:'shaft',height:14,rotate:[90,0,0],anchors:{handle:[0,7,0]}}
 ],
 constraints:[{a:'pin',b:'bush',offset:['off',0,0]}],
 checks:[{kind:'bore',a:'pin',b:'bush',min:.1},{kind:'clearance',a:'pin',b:'bush',min:.1},
  {kind:'distance',a:'pin.handle',b:'bush.top',max:2.1}]}
const saved=structuredClone(pin)
const assembly=design3d({design:pin,detail:'full'})
assert.equal(assembly.pass,true)
assert.deepEqual(assembly.parts[1].anchors.handle.point,[.1,0,7])
near(assembly.parts[1].anchors.handle.pivot[2],450)
assert.equal(assembly.fitComplete,true)
assert.deepEqual(assembly.fitParts[1].cylinder.axis,[0,0,1])
near(assembly.frame.metresPerUnit,14e-3/900)
near(assembly.parts[0].volume,Math.PI*(49-4.25**2)*10)
near(assembly.checks[0].value,.15)
near(assembly.checks[1].value,.15)
near(assembly.checks[2].value,Math.hypot(.1,2))
assert.deepEqual(pin,saved)
const bad={...pin,params:{...pin.params,off:.3}}
const failed=design3d({design:bad,detail:'summary'})
assert.equal(failed.pass,false)
assert.equal(failed.failedCount,2)
assert.equal(failed.parts,undefined)
assert.equal(failed.source,undefined)
assert.throws(()=>designCloud({design:bad},1024),/failed checks/)
const tilted=structuredClone(pin)
tilted.parts[1].rotate=[80,0,0]
const unsure=design3d({design:tilted})
assert.equal(unsure.checks[0].value,null)
assert.equal(unsure.checks[1].pass,false)
assert.equal(unsure.pass,false)
const empty=structuredClone(pin)
empty.constraints[0].offset[2]=14
assert.equal(design3d({design:empty}).checks[0].reason,'no axial overlap')

// The same anchoring pattern at furniture and building scales.
function portico(unit,w,h,t,count){
 return {unit,params:{pitch:'(w-t)/(count-1)',w,h,t,count},parts:[
  {name:'base',at:[0,'-t/2',0],size:['w','t','2*t']},
  {name:'pier',repeat:'count',at:['i*pitch-(w-t)/2',null,null],size:['t','h','t']},
  {name:'cap',size:['w','t','2*t']}],
  constraints:[
   {a:'pier[*].bottom',b:'base.top',axes:'yz'},
   {a:'cap.bottom',b:'pier[*].top',axes:'y'},
   {a:'cap',b:'base',axes:'xz'}],
  checks:[{kind:'gap',axis:'x',a:'pier[0]',b:'pier[1]',min:'pitch-t',max:'pitch-t'},
   {kind:'clearance',a:'pier[*]',b:'base',max:0}]}
}
const hall=portico('m',6,3,.25,5)
const report=design3d({design:hall})
assert.equal(report.pass,true)
assert.deepEqual(report.bounds.size,[6,3.5,.5])
assert.equal(report.solver.redundant,4)
assert.equal(report.solver.rank,21)
assert.equal(report.checkCount,6)
assert.equal(report.checks[0].value,1.1875)
const shelf=portico('mm',600,300,25,5)
assert.deepEqual(designCloud(report.source,4096),await cloud({design:shelf},4096))
const max=design3d({design:portico('cm',800,90,1,254),detail:'summary'})
assert.equal(max.solver.rank,768)
assert.equal(max.solver.redundant,253)
assert.equal(max.pass,true)
assert.equal(max.source,undefined)
assert.throws(()=>design3d({design:portico('cm',800,90,1,255)}),/256/)
const free={...hall,constraints:hall.constraints.slice(0,2)}
assert.equal(design3d({design:free}).solver.freeCount,2)
assert.throws(()=>designCloud({design:free},256),/unresolved/)
const conflict={...hall,constraints:[...hall.constraints,{a:'cap',b:'base',axes:'y',offset:[0,2,0]}]}
const c=design3d({design:conflict})
assert.equal(c.pass,false)
assert.equal(c.solver.conflictCount,1)
near(c.solver.conflicts[0].residual,1.25)
assert.equal(c.source,undefined)
const sphere={name:'bead',radius:1,at:origin}
const chamber={unit,parts:[sphere,{name:'case',at:origin,size:[4,8,7],rotate:[10,75,30]}],
 checks:[{kind:'inside',a:'bead',b:'case',min:1,max:1}]}
const inside=design3d({design:chamber,detail:'full'})
assert.equal(inside.pass,true)
assert.equal(inside.fitComplete,false)
assert.equal(inside.fitParts.length,1)
const invalid=[
 {unit:'yd'},{checks:null},{tolerance:-1},{fields:true},{frame:{center:origin,span:.1}},
 {constraints:[{a:'bead',b:'case',axes:'x',offset:[0,1,0]}]},
 {constraints:[{a:'bead',b:'case',axes:'yy'}]},
 {checks:[{kind:'gap',a:'bead',b:'case'}]},
 {checks:[{kind:'clearance',a:'bead.top',b:'case'}]},
 {checks:[{kind:'distance',a:'bead',b:'case.floor'}]},
 {checks:[{kind:'distance',a:'bead[*]',b:'case'}]},
 {checks:[{kind:'inside',a:'case',b:'bead'}]},
 {checks:[{kind:'clearance',a:'bead',b:'case',max:-1}]},
 {parts:[sphere,sphere]},{parts:[sphere,{...sphere,name:'more',part:0}]},
 ...[{radius:0},{part:-1},{part:null},{part:false},{radius:1e-12},{size:[2,2,2]},{height:1,innerRadius:1},
  {innerRadius:1},{color:'red'},{metal:3},{height:null},{anchors:{top:origin}},{name:'constructor'},
  {name:'p.q'},{part:0xffffff,repeat:2},{rotate:[0,1]},{at:[0,'i',0]}].map(d=>({parts:[{...sphere,...d}]}))
]
for(const bad of invalid)assert.throws(()=>design3d({design:{...chamber,checks:[],...bad}}),/design_3d/)
assert.throws(()=>designCloud({design:hall,strokes:[]},128),/unknown field/)

// Same sample indexes and wall positions when a changing member grows.
const pose=w=>({design:{...hall,params:{...hall.params,w},referenceParams:{w:6}}})
const a=pose(6),b=pose(7)
const pair=(target,more={})=>model.data({set:{scene:a,target,count:512,paired:true,...more},build:{cloud}})
const data=await pair(b),first=designCloud(a,512),second=designCloud(b,512)
assert.deepEqual(data.slice(4,4+12*512),first)
assert.deepEqual(data.slice(4+12*512),second)
for(let j=0;j<first.length;j+=12){
 const id=first[j+11]
 assert.deepEqual(first.slice(j+1,j+12),second.slice(j+1,j+12))
 if(id>=1&&id<=5)near(second[j]-first[j],(id-3)*37.5,.0001)
 else near(second[j],first[j]*7/6,.0001)
}
await assert.rejects(pair({design:hall}),/referenceParams/)
await assert.rejects(pair({design:{...b.design,referenceParams:{w:7}}}),/identical rest/)
await assert.rejects(pair(b,{midPose:'x.rvp'}),/paired requires/)
assert.throws(()=>design3d(pose(15)),/outside/)
assert.throws(()=>design3d({design:{...hall,referenceParams:{bad:1}}}),/unknown reference/)
assert.throws(()=>design3d({design:{...hall,referenceParams:{count:3}}}),/same number/)
console.log('design_3d OK · pin fit, 256-part assembly, equal clouds across units, paired poses, diagnostics')
