import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=1e-12*Math.abs(y),x+' != '+y)
const run=(design,bom=true,detail='summary')=>design3d({design,bom,detail})
const rack={unit:'mm',parts:[
 {name:'a',at:[0,'50*i',0],repeat:3,radius:5},
 {name:'b',at:[100,'50*i',0],repeat:3,radius:5}],
 members:[{name:'link',a:'a[*]',b:'b[*]',trim:[5,5],radius:4,innerRadius:3,density:2700}]}
const original=structuredClone(rack)
const {bom,massProperties,parts}=run(rack)
assert.deepEqual(rack,original)
assert.equal(parts,undefined)
assert.equal(bom.groupCount,2)
assert.equal(bom.nextOffset,null)
assert.equal(bom.totals.quantity,9)
assert.equal(bom.totals.missingDensityCount,6)
assert.equal(bom.totals.memberCount,3)
assert.equal(bom.totals.memberLength,270)
assert.equal(bom.totals.mass,null)
assert.equal(massProperties.missingCount,6)
assert.equal(massProperties.missingTruncated,true)
assert.equal(massProperties.missing.length,4)
const [balls,tubes]=bom.groups
assert.equal(balls.shape,'sphere')
assert.equal(balls.quantity,6)
assert.equal(balls.density,null)
assert.equal(balls.mass,null)
assert.equal(tubes.shape,'tube')
assert.equal(tubes.innerRadius,3)
assert.deepEqual(tubes.cuts,[{length:90,quantity:3,totalLength:270}])
near(balls.volumeM3,6*4*Math.PI*5**3/3*1e-9)
near(tubes.volumeM3,Math.PI*7*270e-9)
near(tubes.mass,tubes.volumeM3*2700)
near(bom.totals.knownMass,tubes.mass)
near(bom.totals.volumeM3,balls.volumeM3+tubes.volumeM3)
const full=run(rack,true,'full')
assert.deepEqual(full.bom,bom)
assert.deepEqual(full.parts.map(p=>p.bomGroup),[1,1,1,1,1,1,2,2,2])
assert.equal(full.massProperties.missing.length,6)
assert.deepEqual(full.source,{design:rack})
const normal=design3d({design:rack})
assert.equal(normal.parts[0].bomGroup,undefined)
assert.deepEqual(normal,run(rack,false,'model'))
assert.equal(normal.massProperties.missing.length,6)

// Geometry and density determine equivalence. Placement, visual material,
// part IDs, local axis permutation and the way the solid was built do not.
const box={name:'block',at:[0,0,0],size:[2,3,4],density:10,part:42,
 anchors:{endA:[0,0,4],endB:[0,3,0]}}
const mixed={unit:'cm',parts:[box,
 {name:'rotated',size:[4,2,3],at:[10,5,-4],rotate:[10,60,90],density:10,color:'#ff0000',metal:1},
 {name:'light',at:[8,2,3],size:box.size,density:9},
 {name:'hollow',at:[0,0,0],radius:2,innerRadius:1,height:4,density:10},
 {name:'solid',at:[0,0,0],radius:2,height:4,density:10},
 {name:'ball',at:[0,0,0],radius:2,density:10}],
 members:[
  {name:'alongZ',a:'block',b:'block.endA',section:[3,2],density:10},
  {name:'alongY',a:'block',b:'block.endB',section:[2,4],density:10},
  {name:'rod',a:'block',b:'block.endA',radius:2,density:10}]}
const all=run(mixed,true,'model')
assert.equal(all.bom.groupCount,5)
assert.deepEqual(all.parts.map(p=>p.bomGroup),[1,1,2,3,4,5,1,1,4])
assert.deepEqual(all.bom.groups.map(g=>g.shape),['box','box','tube','cylinder','sphere'])
const first=all.bom.groups[0]
assert.deepEqual(first.example,{name:'block',part:42})
assert.equal(first.quantity,4)
assert.deepEqual(first.size,[2,3,4])
assert.deepEqual(first.cuts,[{length:4,section:[2,3],quantity:1,totalLength:4},
 {length:3,section:[2,4],quantity:1,totalLength:3}])
assert.equal(all.bom.groups[3].cuts[0].quantity,1)
near(first.volumeM3,96e-6)
near(first.mass,96e-5)
near(all.bom.totals.mass,all.massProperties.mass)
near(all.bom.totals.mass,all.bom.groups.reduce((s,g)=>s+g.mass,0))
assert.equal(all.bom.totals.memberLength,11)
assert.equal(all.bom.totals.memberCount,3)
assert.equal(all.bom.totals.missingDensityCount,0)

// Pagination keeps the global totals and identifiers, even on an empty page.
let offset=0
const pages=[]
do{
 const page=run(mixed,{offset,limit:2},'model')
 assert.deepEqual(page.bom.totals,all.bom.totals)
 assert.deepEqual(page.parts,all.parts)
 assert(page.bom.groups.length<=2)
 pages.push(...page.bom.groups)
 offset=page.bom.nextOffset
}while(offset!==null)
assert.deepEqual(pages,all.bom.groups)
assert.deepEqual(run(mixed,{offset:5}).bom.groups,[])
const series={unit:'mm',parts:[{name:'pad',repeat:17,at:['100*i',0,0],size:[1,1,'1+i']}]}
const start=run(series).bom
assert.equal(start.groups.length,16)
assert.equal(start.nextOffset,16)
const end=run(series,{offset:start.nextOffset}).bom
assert.equal(end.groups[0].id,17)
assert.equal(end.nextOffset,null)
assert.deepEqual(start.totals,end.totals)
const withBalance=design3d({design:rack,detail:'summary',balance:true,bom:true})
assert.equal(withBalance.balance.missingCount,6)
assert.equal(withBalance.balance.missingTruncated,true)
assert.equal(withBalance.balance.missing.length,4)
assert.equal(withBalance.balance.reason,'missingDensity')
const rejected=run({...mixed,audit:true})
assert.equal(rejected.pass,false)
assert.deepEqual(rejected.bom,all.bom)
const custom={unit:'m',parts:[
 {name:'one',at:[1,0,0],radius:.3},{name:'two',at:[2,0,0],radius:'.1+.2'},
 {name:'larger',at:[3,0,0],radius:.300000001}]}
const unknown=run(custom).bom
assert.equal(unknown.groupCount,2)
assert.equal(unknown.groups[0].quantity,2)
assert.equal(unknown.totals.knownMass,null)
assert.equal(unknown.totals.mass,null)
near(unknown.totals.volumeM3,4*Math.PI/3*(2*.3**3+.300000001**3))
const known=run({...custom,parts:custom.parts.map((p,i)=>i===1?{...p,density:1}:p)}).bom
assert.equal(known.groupCount,3)
assert.equal(known.totals.missingDensityCount,2)
const unplaced=run({...rack,parts:rack.parts.map(p=>({...p,at:undefined}))}).bom
assert.equal(unplaced.status,'unresolved')
assert.equal(unplaced.totals,undefined)
assert.equal(unplaced.reason,'unresolvedPlacement')
for(const option of [null,1,{offset:-1},{limit:0},{limit:33},{offset:1.5},{extra:1}])
 assert.throws(()=>run(rack,option),/bom/)
console.log('design_3d BOM OK · groups, cuts, shapes, masses, references, partial densities and pages')
