import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'

const run=design=>design3d({design,detail:'full'})
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' != '+y)
const points=(a,b)=>a.forEach((v,i)=>near(v,b[i]))
const layout={unit:'m',params:{run:3,rise:4},parts:[
 {name:'lo',repeat:2,radius:.1,at:[0,0,'i*2']},
 {name:'hi',repeat:2,radius:.1,at:['run','rise','i*2']}],
 members:[
  {name:'brace',a:'lo[*]',b:'hi[*]',section:[.2,.3],side:[0,0,1],trim:[.1,.1]},
  {name:'link',a:'brace[0].right',b:'brace[1].left',radius:.1,innerRadius:.08}],
 checks:[{kind:'distance',a:'brace[*].bottom',b:'lo[*]',max:.1,min:.1}],
 audit:true}
// Unrelated free groups are provisionally centred at zero. Diagnose the
// missing constraints before attempting to compute a length between them.
const floating=run({...layout,parts:layout.parts.map(({at,...p})=>p)})
assert.equal(floating.pass,false)
assert.equal(floating.constrained,false)
assert.equal(floating.solver.freeCount,12)
assert.equal(floating.audit,undefined)
assert.equal(floating.source,undefined)
const d=run(layout)
assert.equal(d.pass,true)
assert.equal(d.partCount,7)
assert.equal(d.solver.rank,12)
const bar=d.parts[4],link=d.parts[6]
points(bar.axes[0],[0,0,1])
points(bar.axes[1],[.6,.8,0])
points(bar.size,[.2,4.8,.3])
points(bar.anchors.bottom.point,[.06,.08,0])
points(bar.anchors.top.point,[2.94,3.92,0])
points(link.center,[1.5,2,1])
near(link.height,1.8)
near(link.volume,Math.PI*(.1**2-.08**2)*1.8)
assert.equal(d.audit.pairs,21)
assert.equal(d.audit.touching,6)
assert.equal(d.audit.violations,0)
assert.equal(d.audit.uncertain,0)
const cloud=designCloud(d.source,100)
for(let i=0;i<7;i++)assert.equal(cloud[i*12+11],i)
const changed=run({...layout,params:{rise:12,run:5}})
near(changed.parts[4].size[1],12.8)
assert.equal(changed.pass,true)
const audit={min:.01,ignore:[{a:'lo[*]',b:'brace[*]'},{a:'hi[*]',b:'brace[*]'}]}
const margin=run({...layout,audit})
assert.equal(margin.audit.violations,2)
assert.equal(margin.audit.ignored,4)
assert.equal(margin.pass,false)
assert.throws(()=>designCloud({design:{...layout,audit}},128),/audit/)
const hidden={unit:'cm',parts:[{name:'a',at:[0,0,0],size:[2,2,2]},
 {name:'b',at:[0,0,0],radius:1,height:2,rotate:[0,0,10]}],audit:true}
assert.equal(run(hidden).audit.uncertain,1)
assert.equal(run(hidden).pass,false)
const touch={unit:'m',parts:[{name:'a',at:['i',0,0],size:[1,1,1],repeat:5}],audit:true}
assert.equal(run(touch).audit.touching,4)
assert.equal(run(touch).audit.tested,4)
const overlap={...touch,parts:[{...touch.parts[0],size:[1.1,1,1]}]}
assert.equal(run(overlap).audit.violations,4)
assert.equal(run(overlap).pass,false)
assert.equal(run({...overlap,audit:undefined}).pass,true)
for(const extra of [
 {name:'lo'},{a:'unknown'},{part:0},{trim:[3,2]},{section:[1]},{radius:1},
 {b:'lo[*]'},{side:[3,4,0]},{side:[0,0,0]},{rotate:[0,0,90]}
])assert.throws(()=>run({...layout,members:[{...layout.members[0],...extra}]}),/design_3d/)
for(const audit of [{min:-1},{ignore:[{a:'a',b:'a'}]},{ignore:[{a:'a',b:'a.top'}]},null])
 assert.throws(()=>run({...hidden,audit}),/design_3d/)
console.log('design_3d members OK · inclined struts, secondary tube, wildcard trim and collision audit')
