import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'
import {simultaneousImpacts} from '../../engine/core/rigid-impacts.js'
import {rigidExchange} from '../../engine/rigid-exchange.js'

const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const ball=(id,x,y,v)=>({id,radius:.06,position:[x,y,0],velocity:[v,0,0]})
const pad={id:'pad',size:[1,1,1],position:[0,0,0],mass:4}
const exchange={metresPerUnit:2,kilogramsPerUnit:3}
const spec={seconds:.1,hz:100,iterations:12,gravity:[0,0,0],floor:null,exchange,
 bodies:[pad,ball('a',-.73,.12,2.5),ball('b',-.73,.38,2.5),ball('init',.58,0,-1)],
 fracture:{body:'pad',mode:'groups',accumulate:true,progressive:true,firstPart:10,
 cuts:[[],[.2,.5,.8],[]],energyPerArea:.3,bonds:{radius:.025,detail:true}}}

// A single blow makes two islands. A simultaneous pair then hits the two
// cells in the upper island. Excess energy cannot cross the first cut.
const {report}=await rigidScene(spec)
const [first,second]=report.breaks
assert.equal(first.contributors,undefined)
assert.deepEqual(first.groups,[[10,11],[12,13]])
assert.equal(second.tick,7)
assert.deepEqual(second.sourceParts,[12,13])
assert.deepEqual(second.groups,[[10,11],[12],[13]])
assert.deepEqual(second.contributors.map(c=>[c.body,c.on]),[['fragment-12','a'],['fragment-13','b']])
assert.equal(report.damage.hits,3)
near(report.damage.remaining,.2625)
near(second.energy,second.contributors.reduce((s,c)=>s+c.energy,0))
near(second.absorbed,.2625)
assert.equal(second.separationEnergy,0)
for(const [i,c] of report.exchange.breaks[1].contributors.entries())
 near(c.energyJ,second.contributors[i].energy*12)
for(const eventLimit of [0,1,2,3,8]){
 const {report:r}=await rigidScene({...spec,eventLimit})
 assert.deepEqual(r.exchange.breaks,report.exchange.breaks)
}
const lengths=rigidExchange(report,{metresPerUnit:1})
assert.equal(lengths.breaks[1].contributors[0].energyJ,undefined)
for(const bad of [{energy:0},{energy:1},{on:'a'},{on:'init'},{on:'fragment-11'},{body:'fragment-10'}]){
 const r=structuredClone(report)
 Object.assign(r.breaks[1].contributors[1],bad)
 assert.throws(()=>rigidExchange(r,exchange),/rigid exchange/)
}

// Equal, opposite, perfectly inelastic blows stop without translating
// the parent. Its kinetic loss must be counted once in a common frame.
const opposed={...spec,seconds:.01,iterations:24,bodies:[pad,ball('l',-.57,0,1),ball('r',.57,0,-1)]
 .map(b=>({...b,restitution:0,friction:0}))}
const {report:r}=await rigidScene(opposed)
assert.equal(r.breaks.length,1)
assert.equal(r.breaks[0].contributors.length,2)
near(r.breaks[0].energy,1)
near(r.damage.peak,.5)
near(r.damage.remaining,0)
near(r.exchange.breaks[0].energyJ,12)
near(r.breaks[0].separationEnergy,.025)
assert.equal(r.damage.hits,2)
for(const c of r.breaks[0].contributors)near(c.energy,.5)
const legacy=await rigidScene({...opposed,fracture:{...spec.fracture,progressive:false}})
assert.equal(legacy.report.breaks[0].contributors,undefined)
assert.equal(legacy.report.damage.hits,1)
// Exercise the accounting bound independently of contact iteration.
// One moving source touches two islands. A disconnected pair has its
// own work allowance and must not compensate the first cluster.
const bodies=Array.from({length:5},(_,index)=>({index,mass:1,active:true,velocity:[0,0,0]}))
const initial=bodies.map(({index})=>({v:[index===2?1:0,0,0],spin:0}))
const blow=(a,b)=>({target:bodies[a],other:bodies[b],hit:{time:.01},group:{start:a},
 point:[0,0,0],bound:1,energy:.6})
const capped=simultaneousImpacts([blow(1,2),blow(0,2),blow(3,4)],initial,()=>0)
assert.deepEqual(capped.map(b=>b.available),[.25,.25,.6])
console.log('Simultaneous fracture OK · opposite blows, second island, local budget and metric contributors')
