import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
const vector=(a,b,tol)=>a.forEach((v,i)=>near(v,b[i],tol))
const run=(parts,balance=true,extra={})=>design3d({design:{unit:'m',parts,...extra},balance}).balance
const foot={name:'foot',density:1000,size:[2,1,2],at:[0,.5,0]}
const load={name:'load',density:250,size:[8,.25,8],at:[0,1.125,0]}
const offset=(x,z=0)=>({...load,at:[x,1.125,z]})

// Both parts have the same mass and remain in contact. The horizontal
// projection moves half as far as the upper slab.
for(const [unit,S] of [['mm',1000],['cm',100],['m',1]]){
 const scaled=parts=>parts.map(p=>({...p,at:p.at.map(v=>v*S),size:p.size.map(v=>v*S)}))
 const centered=run(scaled([foot,offset(.5)]),true,{unit,audit:true})
 assert.equal(centered.status,'inside')
 assert.equal(centered.contactCount,1)
 assert.equal(centered.polygon.length,4)
 near(centered.contacts[0].area,4*S*S)
 near(centered.margin,.75*S)
 vector(centered.projection,[.25*S,0])
 vector(centered.nearest,[S,0])
 vector(centered.outward,[1,0])
 vector(centered.tip.axis,[0,0,-1])
 vector(centered.tip.pivot,[56.25,-70.3125,0])
 near(centered.centerHeight,.8125*S)
 assert.equal(run(scaled([foot,offset(2)]),true,{unit}).status,'edge')
 const beyond=run(scaled([foot,offset(3,3)]),true,{unit})
 assert.equal(beyond.status,'outside')
 near(beyond.margin,-S*Math.SQRT1_2)
 vector(beyond.nearest,[S,S])
 vector(beyond.outward,[Math.SQRT1_2,Math.SQRT1_2])
}
const rotated=run([{...foot,rotate:[0,45,0]},offset(2,2)])
assert.equal(rotated.status,'outside')
near(rotated.margin,1-Math.SQRT2)
const turned=run([{...foot,size:[1,2,2],rotate:[0,0,90]}])
near(turned.margin,1)
const elevated=run([foot,{...offset(1),at:[1,10,0],rotate:[45,0,0]}])
assert.equal(elevated.status,'inside')
const runOfFeet={...foot,repeat:2,at:['4*i-2',.5,0]}
const span=run([runOfFeet])
assert.equal(span.contactCount,2)
assert.equal(span.polygon.length,4)
near(span.margin,1)
// A 3-4-5 triangle of feet. The slanted support line is 4x + 3z = 12.7.
const triangle=run([[0,0],[3,0],[0,4]].map(([x,z],i)=>({
 name:'pad'+i,size:[.2,1,.2],density:1,at:[x,.5,z]})))
assert.equal(triangle.polygon.length,5)
near(triangle.margin,.94)
vector(triangle.outward,[.8,.6])
const distant=run([{...foot,at:[1e7,.5,1e7]},{...load,at:[1e7+1,1.125,1e7]}])
near(distant.margin,.5,1e-8)

// The centre of pressure can be inside the hole of an annulus. Convex
// support also spans the space between two circular feet.
const tube={name:'tube',density:1,radius:1,innerRadius:.8,height:2,at:[0,1,0]}
const ring=run([tube])
assert.equal(ring.status,'inside')
near(ring.margin,1)
near(ring.contacts[0].area,.36*Math.PI)
near(ring.arcs[0].to,2*Math.PI)
const two=run([{...tube,repeat:2,at:['4*i-2',1,0]}])
near(two.margin,1)
assert.equal(two.arcs.length,2)
const unequal=run([{...tube,innerRadius:0,at:[-2,1,0]},
 {...tube,name:'wide',innerRadius:0,radius:2,density:.25,at:[2,1,0]}])
near(unequal.margin,1.5)
near(unequal.outward[0],-.25)
const mixed=run([{...foot,at:[-2,.5,0]},{...tube,at:[2,1,0]}])
assert(mixed.arcs.some(a=>a.radius===0)&&mixed.arcs.some(a=>a.radius===1))
near(mixed.margin,1)
// A mass over a disk in the diagonal direction sees the full radius.
const overDisk=run([{...tube,innerRadius:0,density:2/Math.PI},{...offset(2,2),density:.25,at:[2,2.125,2]}])
near(overDisk.margin,1-Math.SQRT2)
vector(overDisk.nearest,[Math.SQRT1_2,Math.SQRT1_2])

const options={floor:'level',tolerance:.01}
const level={params:{level:2}}
assert.equal(run([{...foot,at:[0,2.505,0]}],options,level).status,'inside')
assert.equal(run([{...foot,at:[0,2.511,0]}],options,level).reason,'noContact')
assert.equal(run([{...foot,at:[0,2.489,0]}],options,level).reason,'belowPlane')
assert.equal(run([foot,offset(2.01)],{tolerance:.01}).status,'edge')
assert.equal(run([foot,offset(2.03)],{tolerance:.01}).status,'outside')
for(const [part,reason] of [
 [{...foot,density:undefined},'missingDensity'],[{...foot,at:[0,null,0]},'unresolvedPlacement'],
 [{name:'ball',radius:1,at:[0,1,0],density:1},'pointContact'],
 [{...foot,rotate:[0,0,45],at:[0,1.5*Math.SQRT1_2,0]},'tiltedBox'],
 [{...tube,rotate:[90,0,0]},'lineContact'],
 [{...tube,rotate:[45,0,0],at:[0,Math.SQRT2,0]},'tiltedCylinder']
]){
 const b=run([part])
 assert.equal(b.reason,reason)
 assert.equal(b.status,'unresolved')
 assert.equal(b.margin,null)
}
assert.equal(run([foot,{...load,density:undefined}]).reason,'missingDensity')
assert.equal(run([foot,{name:'ball',radius:1,at:[4,1,0],density:1}]).reason,'pointContact')
assert.equal(run([foot,{...load,at:[0,.5,0]}],true,{audit:true}).reason,'rejectedDesign')
const design={unit:'m',parts:[foot,offset(4)]}
const result=design3d({design,balance:true,detail:'summary'})
assert.equal(result.balance.status,'outside')
assert.equal(result.balance.polygon,undefined)
assert.equal(result.pass,true)
assert.deepEqual(design3d({design,balance:true}).source,{design})
assert.equal(design3d({design}).balance,undefined)
for(const bad of [{floor:null},{axis:'x'},{tolerance:-1},null,1])assert.throws(()=>run([foot],bad),/balance/)
console.log('design_3d balance OK · faces, disks, margin, corners, tolerance, unsupported contacts')
