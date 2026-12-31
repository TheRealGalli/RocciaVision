import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {stagePageHits} from '../../engine/design-bom.js'

const design={unit:'mm',params:{lift:14},parts:[
 {name:'body',part:1,at:[0,0,0],size:[16,4,8]},
 {name:'cover',part:7,at:[0,3,0],size:[16,2,8]},
 {name:'cap',part:20,at:['8*i-4',5,0],size:[2,2,2],repeat:2}]}
const steps=[{parts:['cap[0]','cap[1]'],axis:'y',travel:'lift'},{parts:['cover'],axis:'y',travel:8}]
const explode={steps,assemble:true}
const bom={stages:true,limit:1}
const args={design,explode,bom,detail:'summary'}
const saved=structuredClone(args)
const first=design3d(args)
const plan=first.bom.stages
assert.equal(plan.direction,'assemble')
assert.equal(plan.status,'clear')
assert.deepEqual(plan.fixed,[{group:1,quantity:1,ids:[1]}])
assert.deepEqual(plan.rows,[
 {step:0,index:1,from:0,to:.5,shift:[0,-8,0],status:'clear',items:[{group:2,quantity:1,ids:[7]}]},
 {step:1,index:0,from:.5,to:1,shift:[0,-14,0],status:'clear',items:[{group:3,quantity:2,ids:[20,21]}]}])
assert.deepEqual(args,saved)
const {revision}=first.bom
const guard={revision:plan.revision}
assert.notEqual(guard.revision,revision)
const paging={revision,stages:guard,limit:1}
const stable=structuredClone(first)
plan.rows[1].shift[1]=0
plan.rows[0].items[0].ids.length=0
first.bom.groups[0].size[0]=0
first.explode.steps[0].parts[0]='external'
const hits=stagePageHits()
for(let offset=0;offset<=3;offset++){
 const page=design3d({...structuredClone(args),bom:{...paging,offset}})
 assert.equal(page.bom.nextOffset,offset<2?offset+1:null)
 assert.deepEqual(page.bom.groups.map(g=>g.id),offset<3?[offset+1]:[])
 assert.deepEqual(page.bom.stages,stable.bom.stages)
 assert.deepEqual(page.explode,stable.explode)
 assert(Object.isFrozen(page.params))
 if(offset===0)assert.deepEqual(page,stable)
 page.bom.stages.fixed[0].ids[0]=999
}
assert.equal(stagePageHits(),hits+4)
for(const patch of [{limit:0},{offset:-1},{surface:0},{wrong:true},{revision:'bad'},
 {stages:{}},{stages:{...guard,unknown:1}},{stages:{revision:'bad'}},{stages:[]},{stages:null}])
 assert.throws(()=>design3d({...args,bom:{...paging,...patch}}),/bom/)
assert.throws(()=>design3d({design,bom}),/explode.steps/)
assert.throws(()=>design3d({design,bom,explode:{axis:'x',gap:2}}),/explode.steps/)
const full=design3d({...args,detail:'full',explode:{...explode,loads:true},bom:{...paging,contacts:true,surface:true}})
assert.deepEqual(full.bom.stages,stable.bom.stages)
assert.equal(full.explode.loads.complete,false)
assert.equal(stagePageHits(),hits+4)
const legacy=design3d({...args,bom:true})
assert(!('stages' in legacy.bom))
assert.deepEqual(legacy,design3d({...args,bom:{stages:false}}))

// Changes to sequence, direction, strokes and group membership leave
// the rest geometry untouched. A bill revision alone cannot catch them.
for(const patch of [{order:[1,0]},{assemble:false},
 {steps:[{...steps[0],travel:15},steps[1]]},
 {steps:[{...steps[0],parts:['cap[0]']},steps[1]]}]){
 const other={...args,explode:{...explode,...patch}}
 const next=design3d(other)
 assert.equal(next.bom.revision,revision)
 assert.notEqual(next.bom.stages.revision,guard.revision)
 assert.throws(()=>design3d({...other,bom:paging}),/bom.stages.revision/)
}
const equivalent={...explode,steps:[{...steps[0],travel:14},steps[1]],order:[0,1]}
assert.deepEqual(design3d({...args,explode:equivalent,bom:paging}).bom.stages,stable.bom.stages)
// Change only a fixed obstacle. The plan must not inherit "clear".
const shifted=structuredClone(args)
shifted.design.parts[0].at[1]=9
const moved=design3d(shifted)
assert.equal(moved.bom.stages.status,'interference')
assert.notEqual(moved.bom.revision,revision)
assert.throws(()=>design3d({...shifted,bom:{stages:guard}}),/bom.stages.revision/)
shifted.design.parts[0].at[1]=null
const floating=design3d(shifted)
assert.equal(floating.bom.status,'unresolved')
assert.equal(floating.bom.stages,undefined)
assert.deepEqual(design3d(args),stable)
console.log('Bill stages OK · IDs, fixed parts, page cache, revision checks and changed obstacle')
