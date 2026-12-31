import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const steps=[
 {parts:['pin'],axis:'x',travel:12},
 {parts:['guide','cap','tag'],axis:'x',travel:8},
 {parts:['latch'],axis:'y',travel:6}
]
function design(blocked){
 return {unit:'mm',tolerance:0,parts:[
  {name:'pin',part:27,at:[-6,0,0],radius:1},
  {name:'guide',part:41,at:[-4,0,20],radius:1,height:2,rotate:[0,0,15]},
  {name:'stop',part:32,at:[3,0,blocked?0:5],radius:1},
  {name:'box',part:7,at:[0,0,20],size:[2,2,2]},
  {name:'cap',part:59,at:[-4,0,30],radius:1,height:2},
  {name:'tag',part:12,at:[-4,0,40],radius:1},
  {name:'latch',part:84,at:[0,0,0],radius:1}
 ].map(part=>({...part,density:1000}))}
}

const item=(group,...ids)=>({group,quantity:ids.length,ids})
const items=[[item(1,27)],[item(2,41,59),item(1,12)],[item(1,84)]]
const shifts=[[12,0,0],[8,0,0],[0,6,0]]

function verify(blocked,assemble){
 const args={design:design(blocked),explode:{steps,order:'auto',assemble}}
 const {bom,explode}=design3d({...args,bom:{stages:true},detail:'full'})
 const plan=bom.stages
 // The latch must move before the pin can leave. The independent
 // guide goes first in extraction. Its tilted cylinder-box sweep is unresolved.
 assert.deepEqual(explode.ordering.order,[1,2,0])
 const order=assemble?[0,2,1]:[1,2,0]
 if(assemble)assert.deepEqual(explode.assemblyOrder,order)
 assert.equal(plan.direction,assemble?'assemble':'extract')
 assert.equal(plan.status,blocked?'interference':'unresolved')
 assert.equal(plan.status,explode.path.status)
 assert.equal(explode.path.unresolved,1)
 assert.equal(explode.path.blocked,Number(blocked))
 assert.equal(explode.path.unknown.step,order.indexOf(1))
 assert.deepEqual([explode.path.unknown.a,explode.path.unknown.b].sort(),['box','guide'])

 // The two unit spheres overlap for 1 < x < 5 on the pin's stroke.
 // This is the last third of extraction and the first third of assembly.
 if(blocked){
  const hit=explode.path.first
  assert.deepEqual([hit.a,hit.b].sort(),['pin','stop'])
  assert.equal(hit.step,order.indexOf(0))
  near(hit.enter,assemble?1/36:31/36)
  near(hit.exit,assemble?5/36:35/36)
 }else assert.equal(explode.path.first,undefined)

 assert.deepEqual(bom.groups.map(g=>[g.id,g.quantity]),[[1,4],[2,2],[3,1]])
 assert.deepEqual(plan.fixed,[item(1,32),item(3,7)])
 assert.equal(plan.rows.length,3)
 const states=[blocked?'interference':'clear','unresolved','clear']
 for(const [step,index] of order.entries()){
  const row=plan.rows[step]
  assert.deepEqual([row.step,row.index],[step,index])
  assert.equal(row.status,states[index])
  assert.equal(row.status,explode.steps[step].path.status)
  near(row.from,step/3)
  near(row.to,(step+1)/3)
  assert.deepEqual(row.items,items[index])
  shifts[index].forEach((v,k)=>near(row.shift[k],assemble?-v:v))
 }

 // Only cylinders appear on this page. IDs of the off-page spheres
 // and fixed box must still resolve to the original groups.
 assert.equal(typeof plan.revision,'string')
 const page=design3d({...args,detail:'summary',explode:{...args.explode,loads:true},
  bom:{offset:1,limit:1,stages:{revision:plan.revision}}}).bom
 assert.deepEqual(page.groups.map(g=>g.id),[2])
 assert.deepEqual(page.stages,plan)
 return plan.revision
}
for(const blocked of [true,false]){
 const out=verify(blocked,false),back=verify(blocked,true)
 assert.notEqual(out,back)
}
