import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// A centred, perfectly inelastic collision at speed 1 loses ½ μ v² = 0.4.
// Each X cut spans 1 × 3 with capacity 0.3. The near cut at x=-0.1
// opens, so the other face absorbs 0.1. No bond detail is requested.
const spec={seconds:.08,hz:100,fps:25,floor:null,gravity:[0,0,0],units:70,origin:[3,2,1],at:1,
 bodies:[
  {id:'slab',position:[0,0,0],size:[2,1,3],mass:4,restitution:0,friction:0},
  {id:'probe',position:[0,.64,0],radius:.1,mass:1,velocity:[0,-1,0],restitution:0,friction:0}],
 fracture:{mode:'groups',body:'slab',firstPart:7,cuts:[[.1,.45],[],[]],energyPerArea:.1,bonds:{radius:.05}}}
const initial=structuredClone(spec),start=rigidCacheInfo()
let calls=0
async function view(options={}){
 calls++
 const {report}=await rigidScene({...spec,...options})
 assert.equal(report.breaks.length,1)
 assert.equal(report.breaks[0].partial,true)
 assert.equal(report.damage.bonds.faces,undefined)
 return report
}
const near=(x,y)=>assert(Math.abs(x-y)<1e-12*Math.max(1,Math.abs(y)),x+' != '+y)
const intact=await view()
assert.equal(intact.groupInfo,undefined)
const impact=.5*(4*1)/(4+1),area=1*3,capacity=area*.1
function check(info,after,metric){
 const {metresPerUnit:l=1,kilogramsPerUnit:m=1}=metric??{}
 const a=l*l,e=m*a
 assert.equal(info.unit,metric?'SI':'solver')
 assert.equal(info.after,after)
 near(info.mass,4*m)
 near(info.capacity,2*capacity*e)
 near(info.absorbed,after*impact*e)
 near(info.remaining,(2*capacity-after*impact)*e)
 assert.equal(info.opened.faces,after)
 near(info.opened.area,after*area*a)
 near(info.opened.absorbed,after*capacity*e)
 const expected=after?
   [[[7,8],4*.45,1,impact-capacity],[[9],4*.55,0,0]]:
   [[[7,8,9],4,2,0]]
 assert.equal(info.groups.length,expected.length)
 for(const [i,[parts,mass,faces,used]] of expected.entries()){
   const group=info.groups[i]
   assert.deepEqual(group.parts,parts)
   near(group.mass,mass*m)
   assert.equal(group.faces,faces)
   near(group.area,faces*area*a)
   near(group.capacity,faces*capacity*e)
   near(group.absorbed,used*e)
   near(group.remaining,(faces*capacity-used)*e)
 }
}
const solver=await view({groupInfo:true})
check(solver.groupInfo,1)
// A length scale alone cannot convert energy. Keep the whole group report
// in solver units, including areas, instead of mixing dimensions.
const partial=await view({groupInfo:true,exchange:{metresPerUnit:.03}})
assert.deepEqual(partial.groupInfo,solver.groupInfo)
const metric={metresPerUnit:.2,kilogramsPerUnit:3,origin:[7,-2,3]}
const originalMetric=structuredClone(metric)
const before=await view({groupInfo:{after:0},exchange:metric})
assert.equal(before.groupInfo.tick,0)
check(before.groupInfo,0,metric)
const cut=await view({groupInfo:{after:1},exchange:metric})
assert.equal(cut.groupInfo.tick,4)
check(cut.groupInfo,1,metric)
near(cut.groupInfo.absorbed,cut.exchange.breaks[0].energyJ)
const clean=structuredClone(cut)
cut.groupInfo.groups[0].parts[0]=42
cut.groupInfo.groups[0].absorbed=123
cut.groupInfo.opened.area=-1
assert.deepEqual(cut.breaks,clean.breaks,'group projection aliases the split record')
const other={metresPerUnit:2,kilogramsPerUnit:.5}
check((await view({groupInfo:true,exchange:other})).groupInfo,1,other)
assert.deepEqual(await view({groupInfo:{after:1},exchange:metric}),clean)
assert.deepEqual(await view({groupInfo:true}),solver)
assert.deepEqual(await view(),intact)
assert.deepEqual(metric,originalMetric)
assert.deepEqual(spec,initial)
assert.deepEqual(rigidCacheInfo(),{runs:start.runs+1,hits:start.hits+calls-1})
console.log('Group info OK · unequal masses, single-counted face work, metric scales and isolated cache views')
