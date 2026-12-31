import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-11,x+' != '+y)
const box=(name,at,size=[1,1,1],extra={})=>({name,at,size,...extra})
const run=(parts,bom={surface:true},detail='model',extra={})=>
 design3d({design:{unit:'m',parts,...extra},bom,detail})
const area=parts=>run(parts).bom.surface
const base=box('base',[0,0,0],[4,1,2],{density:800})
const cap=box('cap',[-1,1,0],[1,1,2],{density:400})
const other=box('other',[1,1,0],[2,1,1],{rotate:[0,90,0],density:400})
const assembly=[base,cap,other]
const original=structuredClone(assembly)
const report=run(assembly),surface=report.bom.surface
assert.deepEqual(assembly,original)
assert.equal(surface.status,'resolved')
assert.equal(surface.unit,'m²')
assert.equal(surface.contactPairs,2)
assert.equal(surface.interfaceArea,4)
assert.deepEqual(surface.totals,{gross:48,covered:8,exposed:40,exterior:40,cavity:0})
assert.deepEqual(report.bom.groups[0].surface,{gross:28,covered:4,exposed:24,exterior:24,cavity:0})
assert.deepEqual(report.bom.groups[1].surface,{gross:20,covered:4,exposed:16,exterior:16,cavity:0})
assert.equal(report.parts[0].area,28)
assert.equal(report.parts[0].surface.exterior,24)
assert.equal(report.parts[2].surface.exterior,8)
assert.equal(run(assembly,true).bom.surface,undefined)
assert.equal(run(assembly,{surface:false}).parts[0].surface,undefined)
const page=run(assembly,{surface:true,limit:1,offset:1},'summary')
assert.deepEqual(page.bom.groups,[report.bom.groups[1]])
assert.deepEqual(page.bom.surface,surface)
const empty=run(assembly,{surface:true,offset:2},'summary')
assert.deepEqual(empty.bom.groups,[])
assert.deepEqual(empty.bom.surface,surface)

// A rectangular member meets two equally sized plates with distinct
// densities. Subtract the contact on both sides of each material boundary.
const plates=run([box('low',[0,.5,0],[2,1,2],{density:300}),
 box('high',[0,3.5,0],[2,1,2],{density:500})],{surface:true},'full',
 {unit:'cm',members:[{name:'bar',a:'low.top',b:'high.bottom',section:[1,1],density:800}]})
assert.equal(plates.bom.surface.unit,'cm²')
assert.deepEqual(plates.bom.groups.map(g=>g.surface.exterior),[15,15,8])
assert.deepEqual(plates.bom.surface.totals,{gross:42,covered:4,exposed:38,exterior:38,cavity:0})
assert.equal(plates.bom.surface.interfaceArea,2)
assert.equal(plates.bom.groups[2].cuts[0].length,2)
assert.equal(plates.parts[2].surface.covered,2)

// Two caps fill the entire top face. They also meet along one face.
const joined=[base,box('left',[-1,1,0],[2,1,2]),box('right',[1,1,0],[2,1,2])]
assert.deepEqual(area(joined).totals,{gross:60,covered:20,exposed:40,exterior:40,cavity:0})
assert.equal(area(joined).contactPairs,3)
const diagonal=[box('a',[0,0,0]),box('b',[1,1,0]),box('c',[2,2,1])]
assert.equal(area(diagonal).interfaceArea,0)
assert.equal(area(diagonal).totals.exposed,18)
assert.equal(area([box('a',[0,0,0]),box('b',[1.000001,0,0])]).contactPairs,0)
const roundoff=area([box('a',[.1,0,0],[.2,1,1]),box('b',[.3,0,0],[.2,1,1])])
assert.equal(roundoff.contactPairs,1)
assert(roundoff.snappedPlanes>0)
near(roundoff.totals.exterior,3.6)

// 3 x 3 x 3 shell enclosing one cubic metre. Removing a single wall
// connects the inner surfaces to outside air. No camera rays are involved.
const shell=[box('back',[0,0,-1],[3,3,1]),box('front',[0,0,1],[3,3,1]),
 box('bottom',[0,-1,0],[3,1,1]),box('top',[0,1,0],[3,1,1]),
 box('left',[-1,0,0]),box('right',[1,0,0])]
const closed=run(shell)
assert.deepEqual(closed.bom.surface.totals,{gross:100,covered:40,exposed:60,exterior:54,cavity:6})
assert.equal(closed.bom.surface.interfaceArea,20)
assert.deepEqual(closed.bom.groups.map(g=>g.surface.cavity),[2,2,2])
for(const part of closed.parts)assert.equal(part.surface.cavity,1)
assert.deepEqual(area(shell.slice(0,5)).totals,{gross:94,covered:32,exposed:62,exterior:62,cavity:0})
const island=area([...shell,box('inside',[0,0,0],[.5,.5,.5])])
assert.equal(island.totals.exterior,54)
assert.equal(island.totals.cavity,7.5)
const edgeOnly=shell.map(p=>({...p,size:[1,1,1]}))
assert.equal(area(edgeOnly).interfaceArea,0)
assert.equal(area(edgeOnly).totals.cavity,6)
// An off-centre gap of positive width connects the cavity, even if a
// camera in front of the centre cannot see straight through it.
const ajar=shell.map(p=>p.name==='right'?{...p,size:[1,.999999,1]}:p)
assert.equal(area(ajar).totals.cavity,0)

// Volume overlaps would make contact rectangles double-count. Refuse the
// area even without an audit, keeping the underlying bill available.
const conflict=run([base,cap,{...cap,name:'over',at:[-.5,1,0]}])
assert.equal(conflict.pass,true)
assert.equal(conflict.bom.surface.status,'unresolved')
assert.equal(conflict.bom.surface.reason,'volumeOverlap')
assert.equal(conflict.bom.surface.overlapCount,1)
assert.equal(conflict.bom.surface.overlaps[0].volume,1)
assert.equal(conflict.bom.surface.totals,undefined)
assert.equal(conflict.bom.groups[0].surface,undefined)
assert.equal(conflict.bom.totals.quantity,3)
const mixed=area([box('tilt',[0,0,0],[1,1,1],{rotate:[0,0,45]}),
 {name:'ball',at:[2,0,0],radius:.5},{name:'tube',at:[4,0,0],radius:.5,height:1,innerRadius:.4}])
assert.equal(mixed.reason,'unsupportedGeometry')
assert.deepEqual(mixed.unsupported.map(q=>q.reason),['obliqueBox','notBox','notBox'])
assert.equal(mixed.totals,undefined)
const tiny=area([box('lost',[1e9,0,0],[1e-8,1,1])])
assert.equal(tiny.unsupported[0].reason,'numericRange')
const many=area([{name:'item',repeat:6,at:[0,0,0],size:[1,1,1]}])
assert.equal(many.overlapCount,15)
assert.equal(many.overlaps.length,8)

// Exceed the cell budget by coordinates alone, without allocating the grid.
const spaced=area([{name:'item',repeat:20,at:['3*i','3*i','3*i'],size:[1,1,1]}])
assert.equal(spaced.status,'partial')
assert.equal(spaced.reason,'cellLimit')
assert(spaced.cells>spaced.cellLimit)
assert.deepEqual(spaced.totals,{gross:120,covered:0,exposed:120,exterior:null,cavity:null})
const limited=area([...assembly,{name:'item',repeat:20,at:['10+3*i','10+3*i','10+3*i'],size:[1,1,1]}])
assert.deepEqual(limited.totals,{gross:168,covered:8,exposed:160,exterior:null,cavity:null})
assert.equal(limited.interfaceArea,4)
assert.throws(()=>run([base],{surface:1}),/bom.surface/)
console.log('design_3d box surfaces OK · partial contacts, cavities, open shell, paging, overlaps and bounded grid')
