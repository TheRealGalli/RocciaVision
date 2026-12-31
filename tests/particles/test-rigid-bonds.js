import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const body={id:'pad',mass:4,size:[1,1,1],position:[0,0,0],rotation:[0,1,0,1]}
const ball={position:[0,.64,.25],radius:.1,velocity:[0,-1,0]}
const bonds={radius:.1,detail:true}
const spec={seconds:.06,units:100,hz:100,gravity:[0,0,0],floor:null,origin:[3,2,1],eventLimit:0,
 bodies:[body,ball],fracture:{body:'pad',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.3,bonds}}
const control=async s=>rigidScene({...s,fracture:{...s.fracture,bonds:undefined}})
function audit(report){
 const {damage}=report,{bonds:b}=damage
 assert.equal(b.diagnostic,true)
 assert.equal(b.components,b.groups.length)
 assert.equal(b.count,b.faces.length)
 near(b.absorbed,damage.absorbed)
 near(b.faces.reduce((sum,f)=>sum+f.absorbed,0),b.absorbed)
 near(b.faces.reduce((sum,f)=>sum+f.capacity,0),damage.remaining+damage.absorbed)
 assert.equal(b.faces.filter(f=>f.capacity===f.absorbed).length,b.exhausted)
 assert.ok(b.faces.every(f=>f.absorbed>=0&&f.absorbed<=f.capacity))
 return b
}
const first=await rigidScene(spec)
const initial=audit(first.report)
assert.deepEqual(initial.groups,[[10],[11,12]])
assert.equal(initial.exhausted,1)
assert.equal(first.report.breaks.length,0)
assert.equal(first.report.events.length,0)
assert.deepEqual(first.tracks,(await control(spec)).tracks)
const reflected={...spec,bodies:[body,{...ball,position:[0,.64,-.25]}]}
const second=audit((await rigidScene(reflected)).report)
assert.deepEqual(second.groups,[[10,11],[12]])
near(initial.faces[0].absorbed,second.faces[1].absorbed)
near(initial.faces[1].absorbed,second.faces[0].absorbed)
const wet={...spec,eventLimit:1,contactWet:{body:'pad',radius:.1,depth:.01}}
const marked=await rigidScene(wet)
assert.deepEqual(marked.report.contact,(await control(wet)).report.contact)
assert.deepEqual(marked.report.damage.bonds,initial)
const short=await rigidScene({...spec,fracture:{...spec.fracture,bonds:{radius:.1}}})
assert.ok(!('faces' in short.report.damage.bonds)&&!('groups' in short.report.damage.bonds))
const quiet=await rigidScene({...spec,minImpactSpeed:100})
assert.equal(audit(quiet.report).components,1)

// 3 x 2 x 2 cells. Count internal patches once and include all axes.
const layout={...spec.fracture,cuts:[[.1,.7],[.4],[.3]],energyPerArea:.01}
const split=await rigidScene({...spec,fracture:layout})
const group=audit(split.report)
assert.equal(group.count,20)
assert.equal(group.exhausted,20)
assert.equal(group.groups.length,12)
for(const [axis,area] of [['X',2],['Y',1],['Z',1]])
 near(group.faces.filter(f=>f.axis===axis).reduce((sum,f)=>sum+f.area,0),area)
assert.equal(split.report.breaks.length,1)
const plain=await control({...spec,fracture:layout})
assert.deepEqual(plain.tracks,split.tracks)
assert.deepEqual(plain.report.breaks,split.report.breaks)

// Repeated bounces with and without accumulation. An earlier impact
// cannot be credited again to the energy of the separating pieces.
const falling={seconds:1.04,hz:240,iterations:16,gravity:[0,-10,0],
 bodies:[{size:[1,1,1],position:[0,1.5,0],restitution:.65,planar:true,friction:0}]}
for(const accumulate of [false,true]){
 const fracture={body:0,grid:[2,2,1],energy:7,bonds,accumulate}
 const {report}=await rigidScene({...falling,fracture})
 const info=audit(report)
 assert.equal(report.breaks.length,+accumulate)
 assert.equal(report.damage.hits,2)
 if(!accumulate)near(info.absorbed,report.damage.peak)
 else assert.equal(info.exhausted,4)
}
const recipe={bodies:[body]}
for(const bad of [{},null,true,[],{radius:0},{radius:Infinity},{radius:-1},{...bonds,detail:1},{...bonds,x:2}])
 assert.throws(()=>createBreakWorld(recipe,{...layout,bonds:bad}),/rigid bonds/)
const world=createBreakWorld(recipe,layout)
world.damage.bonds.faces[0].absorbed=123
assert.equal(world.damage.bonds.faces[0].absorbed,0)
console.log('Bond diagnostics OK · local face budgets, mirror, components, capture, truncation, replay and cumulative work')
