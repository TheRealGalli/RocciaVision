// Four unequal cells and three cuts. Two islands split in the same tick.
import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const sphere=(id,x,y,v)=>({id,radius:.06,position:[x,y,0],velocity:[v,0,0]})
const spec={seconds:.07,hz:100,gravity:[0,0,0],floor:null,bodies:[
 sphere('north',-.73,.16,2.5),{id:'pad',size:[1,1,1],position:[0,0,0],mass:4},
 sphere('south',-.73,-.16,2.5),sphere('strike',.58,0,-1)],
 fracture:{body:'pad',mode:'groups',accumulate:true,progressive:true,firstPart:20,
   cuts:[[],[.2,.5,.8],[]],energyPerArea:.3,bonds:{radius:.025}}}
const exchange={metresPerUnit:2,kilogramsPerUnit:3}
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const masses=[.8,1.2,1.2,.8]
const states=[
 [[20,21,22,23]],
 [[20,21],[22,23]],
 [[20],[21],[22,23]],
 [[20],[21],[22],[23]]
]

// Each interface has area 1 and capacity .3. The first strike dissipates
// .375 (reduced mass .8, relative speed 1, restitution .25). After opening
// the central interface the two others each receive (.375 - .3) / 2.
function check(info,after,metric=false){
 const M=metric?3:1,A=metric?4:1,E=M*A
 assert.equal(info.unit,metric?'SI':'solver')
 assert.equal(info.after,after)
 assert.equal(info.tick,[0,2,7,7][after])
 assert.deepEqual(info.groups.map(g=>g.parts),states[after])
 const {groups,opened}=info
 assert.equal(opened.faces,after)
 near(opened.area,after*A)
 near(opened.absorbed,after*.3*E)
 for(const g of groups){
   const faces=g.parts.length-1
   const used=after?faces*.0375:0
   near(g.mass,g.parts.reduce((sum,id)=>sum+masses[id-20],0)*M)
   assert.equal(g.faces,faces)
   near(g.area,faces*A)
   near(g.capacity,faces*.3*E)
   near(g.absorbed,used*E)
   near(g.remaining,(faces*.3-used)*E)
 }
 const sum=key=>groups.reduce((s,g)=>s+g[key],0)
 assert.equal(sum('faces')+opened.faces,3)
 near(sum('area')+opened.area,3*A)
 near(sum('mass'),info.mass)
 near(info.mass,4*M)
 near(sum('capacity')+opened.absorbed,info.capacity)
 near(info.capacity,.9*E)
 near(sum('absorbed')+opened.absorbed,info.absorbed)
 near(info.absorbed,[0,.375,.6375,.9][after]*E)
 near(sum('remaining'),info.remaining)
 near(info.absorbed+info.remaining,info.capacity)
}

const start=rigidCacheInfo()
const baseline=await rigidScene(spec)
const {breaks}=baseline.report
assert.equal(baseline.report.groupInfo,undefined)
assert.equal(baseline.report.damage.bonds.faces,undefined)
assert.deepEqual(breaks.map(b=>b.tick),[2,7,7])
assert.deepEqual(breaks.map(b=>b.on),['strike','south','north'])
near(breaks[1].time,breaks[2].time)
for(const [i,b] of breaks.entries())assert.deepEqual(b.groups,states[i+1])

async function view(groupInfo,extra={}){
 const {report,tracks}=await rigidScene({...spec,groupInfo,...extra})
 assert.deepEqual(tracks,baseline.tracks)
 assert.deepEqual(report.breaks,breaks)
 assert.deepEqual(report.damage,baseline.report.damage)
 return report.groupInfo
}
const middle=await view({after:2})
check(middle,2)
const last=await view({after:3})
check(last,3)
assert.equal(middle.tick,last.tick)
assert.equal(middle.groups.at(-1).faces,1)
near(middle.remaining-last.remaining,.2625)
check(await view({after:1}),1)
check(await view({after:0}),0)
assert.deepEqual(await view(true),last)
check(await view({after:2},{exchange,eventLimit:0}),2,true)
check(await view({after:1},{exchange:{metresPerUnit:2}}),1)
assert.deepEqual(await view({after:2}),middle)
assert.deepEqual(rigidCacheInfo(),{runs:start.runs+1,hits:start.hits+8})
console.log('✓ Two island splits on tick 7, separate balances, SI and shared simulation')
