// Three identical crossbars have repeated end blocks. One stays on the
// base. A stock bar matches the members' geometry and density, so the
// four bars share a bill group, but only three contribute to cut length.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const blockMass=.02*.04*.04*1000,barMass=.3*.02*.02*2700,capMass=.1*.01*.02*600
const rowMass=2*blockMass+barMass
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const ends=(name,part,x)=>({name,part,repeat:3,at:[x*k,0,'pitch*i'],
  size:xyz([20,40,40]),density:1000})
 const design={unit,params:{pitch:100*k},parts:[
  ends('endA',50,0),ends('endB',12,320),
  {name:'stock',part:70,size:xyz([300,20,20]),at:xyz([160,0,-100]),density:2700},
  {name:'cap',part:8,size:xyz([100,10,20]),at:xyz([160,15,200]),density:600}
 ],members:[{name:'rail',part:100,a:'endA[*].right',b:'endB[*].left',
  section:xyz([20,20]),density:2700}]}
 const steps=[
  {parts:['rail[1]','endB[1]','endA[1]'],axis:'y',travel:100*k},
  {parts:['endA[2]','cap','rail[2]','endB[2]'],axis:'y',travel:-150*k}
 ]
 return {design,explode:{steps,order:[1,0],loads:true},bom:{stages:true,limit:1},detail:'full'}
}

const item=(group,...ids)=>({group,quantity:ids.length,ids})
const fixed=[item(1,50,12),item(2,70,100)]
const moving=[
 [item(2,101),item(1,13,51)],
 [item(1,52,14),item(3,8),item(2,102)]
]
function verify(report,groups,k,assemble){
 const {bom,explode,parts}=report
 const plan=bom.stages
 assert.equal(plan.direction,assemble?'assemble':'extract')
 assert.equal(plan.status,explode.path.status)
 assert.equal(plan.status,'clear')
 assert.deepEqual(plan.fixed,fixed)
 assert.deepEqual(plan.rows.map(r=>r.index),assemble?[0,1]:[1,0])
 assert.equal(explode.loads.complete,true)
 const seen=new Set(),counts=new Map()
 function account(items){
  let kg=0
  for(const {group,quantity,ids} of items){
   const bill=groups.get(group)
   assert.equal(quantity,ids.length)
   counts.set(group,(counts.get(group)??0)+quantity)
   kg+=quantity*bill.mass/bill.quantity
   for(const id of ids){
    assert(!seen.has(id),'repeated particle ID '+id)
    seen.add(id)
    const p=parts.find(p=>p.part===id)
    assert.equal(p.bomGroup,group)
    near(p.mass,bill.mass/bill.quantity)
   }
  }
  return kg
 }
 let total=account(plan.fixed)
 near(total,rowMass+barMass)
 for(const [i,row] of plan.rows.entries()){
  const phase=explode.steps[i]
  assert.equal(row.step,i)
  assert.equal(row.index,phase.index)
  assert.equal(row.from,i/2)
  assert.equal(row.to,(i+1)/2)
  assert.equal(row.status,phase.path.status)
  assert.deepEqual(row.shift,phase.shift)
  near(row.shift[1]/k,(assemble?-1:1)*[100,-150][row.index])
  assert.deepEqual(row.items,moving[row.index])
  const kg=account(row.items)
  near(kg,rowMass+row.index*capMass)
  near(phase.load.massKg,kg)
  near(phase.load.deltaPotentialJ,9.81*kg*row.shift[1]/(1000*k))
  total+=kg
 }
 assert.equal(seen.size,parts.length)
 assert.equal(seen.size,bom.totals.quantity)
 for(const [id,g] of groups)assert.equal(counts.get(id),g.quantity)
 near(total,bom.totals.mass)
 near(total,3*rowMass+barMass+capMass)
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const args=fixture(unit,k),saved=structuredClone(args)
 const out=design3d(args)
 assert(out.pass)
 const {bom}=out
 assert.equal(bom.groupCount,3)
 assert.equal(bom.totals.memberCount,3)
 near(bom.totals.memberLength/k,900)
 const revision=bom.stages.revision
 assert.equal(typeof revision,'string')
 assert(revision.length>0)
 // The only visible group on this page is the end block. All steps
 // already reference the off-page rails and the second also uses a cap.
 assert.deepEqual(bom.groups.map(g=>g.id),[1])
 const groups=new Map([[1,bom.groups[0]]])
 const guarded={...args.bom,revision:bom.revision,stages:{revision}}
 let offset=bom.nextOffset
 for(const id of [2,3]){
  assert.equal(offset,id-1)
  const {bom:page}=design3d({...args,detail:'summary',explode:{steps:args.explode.steps,
   order:args.explode.order},bom:{...guarded,offset}})
  assert.deepEqual(page.stages,bom.stages)
  assert.equal(page.groups.length,1)
  assert.equal(page.groups[0].id,id)
  groups.set(id,page.groups[0])
  offset=page.nextOffset
 }
 assert.equal(offset,null)
 const rails=groups.get(2)
 assert.equal(rails.quantity,4)
 assert.equal(rails.cuts[0].quantity,3)
 near(rails.cuts[0].length/k,300)
 near(rails.cuts[0].totalLength/k,900)
 near(rails.mass,4*barMass)
 verify(out,groups,k,false)

 const back={...args.explode,assemble:true}
 const assembled=design3d({...args,explode:back})
 verify(assembled,groups,k,true)
 assert.deepEqual(assembled.source,out.source)
 // A direction, order or stroke change invalidates only the plan token.
 const longer=structuredClone(args.explode)
 longer.steps[0].travel=120*k
 for(const explode of [back,{...args.explode,order:[0,1]},longer]){
  const fresh=explode===back?assembled:design3d({...args,explode})
  assert.equal(fresh.bom.revision,bom.revision)
  assert.notEqual(fresh.bom.stages.revision,revision)
  assert.throws(()=>design3d({...args,explode,bom:guarded}),/stages.*revision|revision.*stages/i)
 }
 // A material change splits the members from the stock bar even though
 // part IDs, first bill page and all stage translations stay unchanged.
 const denser=structuredClone(args)
 denser.design.members[0].density=2800
 const changed=design3d(denser)
 assert.deepEqual(changed.bom.groups,bom.groups)
 assert.equal(changed.bom.groupCount,4)
 assert.notEqual(changed.bom.revision,bom.revision)
 assert.notEqual(changed.bom.stages.revision,revision)
 assert.deepEqual(changed.bom.stages.fixed,[item(1,50,12),item(2,70),item(4,100)])
 near(changed.explode.steps[1].load.massKg,2*blockMass+.3*.02*.02*2800)
 assert.throws(()=>design3d({...denser,bom:{stages:{revision}}}),/bom.stages.revision/)
 assert.deepEqual(args,saved)
}
console.log('design_3d staged BOM OK · repeated members, fixed stock, paged IDs, masses and revisions in mm/cm/m')
