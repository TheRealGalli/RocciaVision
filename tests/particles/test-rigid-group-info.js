import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// Second impact damages the surviving island but does not detach it.
// The final pose and the latest break therefore need different balances.
const spec={seconds:.32,hz:100,units:100,gravity:[0,0,0],floor:null,
 bodies:[{id:'pad',mass:4,size:[1,1,1],position:[0,0,0],rotation:[0,1,0,1]},
 {radius:.1,position:[0,.64,.25],velocity:[0,-1,0]},
 {id:'side',radius:.1,position:[0,.8,-.4],velocity:[0,-1,0]}],
 fracture:{mode:'groups',body:'pad',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.3,bonds:{radius:.1},accumulate:true,progressive:true}}
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const start=rigidCacheInfo(),original=structuredClone(spec)
const reduce={positionTolerance:.01,angleTolerance:.0001}
let calls=0
async function read(options={}){
 const {report}=await rigidScene({...spec,...options})
 calls++
 return report
}
const base=await read()
assert.equal(base.groupInfo,undefined)
assert.equal(base.damage.bonds.faces,undefined)
const fracture={...spec.fracture,bonds:{radius:.1,detail:true}}
const final=await read({fracture,groupInfo:true,eventLimit:0,reduce})
const at=await read({groupInfo:{after:1,geometry:true},reduce})
assert.equal(at.groupInfo.tick,4)
assert.equal(final.groupInfo.tick,32)
for(const r of [final,at]){
 const g=r.groupInfo
 assert.equal(g.massSource,'mass')
 assert.equal(g.after,1)
 assert.equal(g.unit,'solver')
 assert.deepEqual(g.groups.map(row=>row.parts),[[10],[11,12]])
 near(g.mass,4)
 near(g.opened.absorbed,.3)
 assert.equal(g.opened.faces,1)
 near(g.remaining,g.groups[1].remaining)
 near(g.capacity,g.remaining+g.absorbed)
 assert.equal(r.breaks.length,1)
}
near(at.groupInfo.absorbed,base.breaks[0].energy)
near(at.groupInfo.remaining,.24893617078086813)
near(final.groupInfo.remaining,.004054651451196711)
near(final.groupInfo.absorbed,base.damage.absorbed)
assert.equal(at.damage.bonds.faces,undefined)
assert.equal(final.groupInfo.groups[1].inertia,undefined)
near(final.damage.bonds.faces[1].absorbed,final.groupInfo.groups[1].absorbed)
assert.equal(final.events.length,0)
const [a,b]=at.groupInfo.groups
near(a.localCenter[0],-.4)
near(b.localCenter[0],.1)
near(b.size[0],.8)
near(a.mass*a.localCenter[0]+b.mass*b.localCenter[0],0)
// Parallel-axis theorem, reconstruct all three moments in local axes.
for(let k=0;k<3;k++){
 const I=at.groupInfo.groups.reduce((s,g)=>s+g.inertia[k]+(k===0?0:g.mass*g.localCenter[0]**2),0)
 near(I,4/6)
}
const metric=await read({exchange:{metresPerUnit:.5,kilogramsPerUnit:3},groupInfo:{geometry:true}})
assert.equal(metric.groupInfo.unit,'SI')
near(metric.groupInfo.groups[1].size[0],.4)
near(metric.groupInfo.groups[1].localCenter[0],.05)
near(metric.groupInfo.groups[1].inertia[1],b.inertia[1]*.75)
near(metric.groupInfo.remaining,final.groupInfo.remaining*.75)
final.damage.bonds.faces[0].area=12
a.localCenter[0]=42
assert.deepEqual(await read({groupInfo:false}),base)
assert.equal((await read({fracture})).damage.bonds.faces[0].area,1)
assert.deepEqual(spec,original)
assert.deepEqual(rigidCacheInfo(),{runs:start.runs+1,hits:start.hits+calls-1})
for(const groupInfo of [1,null,[],{},'true',{after:-1},{after:1.5},{after:2},{after:32},{after:1,x:1},{geometry:'true'}])
 await assert.rejects(rigidScene({...spec,groupInfo}),/groupInfo/)
for(const detail of [null,1,'true'])await assert.rejects(
 rigidScene({...spec,fracture:{...fracture,bonds:{radius:.1,detail}}}),/detail/)
await assert.rejects(rigidScene({...spec,fracture:undefined,groupInfo:true}),/groupInfo/)
await assert.rejects(rigidScene({...spec,fracture:{...fracture,mode:'all'},groupInfo:true}),/groupInfo/)

// Complete rupture in a single impact uses the direct split path.
// The grid has equal material cells and does not specify explicit cuts.
const uniform={body:'pad',mode:'groups',grid:[1,1,4],energy:.01,bonds:{radius:.05},firstPart:50}
const whole=await read({seconds:.04,fracture:uniform,groupInfo:{after:1,geometry:true}})
assert.equal(whole.breaks[0].groups,undefined)
assert.equal(whole.groupInfo.opened.faces,3)
assert.equal(whole.groupInfo.remaining,0)
for(const [i,g] of whole.groupInfo.groups.entries()){
 assert.deepEqual(g.parts,[50+i])
 assert.deepEqual(g.size,[1,1,.25])
 near(g.localCenter[2],(i-1.5)/4)
 near(g.mass,1)
 near(g.inertia[2],1/6)
 near(g.inertia[0],(1+.25**2)/12)
}
// A density on the design, explicit mass and solver default are different
// sources of information even when they produce identical dynamics.
const design={unit:'mm',parts:[{name:'pad',at:[0,0,0],size:[1000,1000,1000]}]}
for(const source of ['default','mass','density']){
 const d=structuredClone(design)
 if(source==='density')d.parts[0].density=1
 const properties=source==='mass'?{pad:{mass:1}}:{}
 const {report}=await rigidScene({design:d,properties,seconds:.02,hz:100,gravity:[0,0,0],
   floor:null,fracture:uniform,groupInfo:{geometry:true}})
 assert.equal(report.groupInfo.massSource,source)
 assert.equal(report.groupInfo.unit,'SI')
 near(report.groupInfo.mass,1)
 assert.equal(report.groupInfo.after,0)
 assert.equal(report.groupInfo.groups[0].faces,3)
}
console.log('Group balances OK · history vs final, face detail reuse, local inertia, complete split and SI mass sources')
