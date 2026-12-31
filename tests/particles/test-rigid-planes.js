import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const recipe={hz:100,floor:null,gravity:[0,0,0],bodies:[
 {id:'block',size:[2,3,4],mass:3,position:[0,0,0],friction:0,restitution:.5},
 {id:'ball',radius:.1,mass:1,position:[0,1.67,0],velocity:[0,-2,0],friction:0,restitution:.5}
]}
const rates=[[.01,.35],[.25],[]]
const bonds={radius:.3,detail:true}
const spec={body:'block',grid:[3,2,1],planeEnergyPerArea:rates,bonds}
const bare=opts=>createBreakWorld(recipe,{...spec,...opts})
const run=(opts={},extra={})=>rigidScene({...recipe,seconds:.07,fracture:{...spec,...opts},...extra})
const before=structuredClone({recipe,spec})
const projected=detail=>({bonds:{...bonds,detail}})
const world=bare(projected('planes'))
const initial=world.damage
assert.equal(initial.area,32)
near(initial.threshold,6.32)
assert(!('energyPerArea' in initial))
assert(!('faces' in initial.bonds)&&!('groups' in initial.bonds))
assert.deepEqual(initial.bonds.planes.map(p=>[p.axis,p.index,p.faces]),[['X',0,2],['X',1,2],['Y',0,3]])
for(const p of initial.bonds.planes){
 assert.equal(p.absorbed,0)
 assert.equal(p.remaining,p.capacity)
}
initial.bonds.planes[1].capacity=0
initial.planeEnergyPerArea[0][0]=200
near(world.damage.bonds.planes[1].capacity,4.2)
assert.equal(world.damage.planeEnergyPerArea[0][0],.01)
for(let i=0;i<7;i++)world.step()
const full=await run()
const planes=await run(projected('planes'))
const short=await run(projected(false))
assert.deepEqual(rigidCacheInfo(),{runs:1,hits:2})
assert.deepEqual(planes.report.damage,world.damage)
assert.deepEqual(planes.tracks,full.tracks)
assert.deepEqual(short.tracks,full.tracks)
const bytes=o=>Buffer.byteLength(JSON.stringify(o))
const sizes=[short,planes,full].map(s=>bytes(s.report.damage))
assert(sizes[0]<sizes[1]&&sizes[1]<sizes[2])
const damage=full.report.damage
assert.deepEqual(damage.bonds.planes,planes.report.damage.bonds.planes)
assert(!('planes' in short.report.damage.bonds))
near(damage.peak,1.125)
near(damage.bonds.planes[0].absorbed,.12)
assert.equal(damage.bonds.planes[0].exhausted,2)
assert.equal(full.report.breaks.length,0)
planes.report.damage.bonds.planes[0].faces=8
assert.equal((await run()).report.damage.bonds.planes[0].faces,2)
assert.deepEqual({recipe,spec},before)
const revised=await run({planeEnergyPerArea:[[.1,.35],[.25],[]]})
near(revised.report.damage.threshold,7.4)
assert.equal(rigidCacheInfo().runs,2)
const compare={body:'ball',axis:'y',values:[-2,-6,2]}
const trial=await run(projected('planes'),{compare})
assert.deepEqual(trial.report.compare.rows.map(r=>r.breaks),[0,1,0])
near(trial.report.compare.rows[1].peak,10.125)
near(trial.report.compare.rows[0].remaining,6.32-1.125)
assert.deepEqual(trial.report.damage,world.damage)

// The uniform special case must match the old law through saturation,
// even on non-binary lengths. The original reports gain no new fields.
for(const value of [.027,.42]){
 const cuts=[[.12,.64],[.38],[]]
 const plain=await run({grid:undefined,cuts,planeEnergyPerArea:undefined,energyPerArea:value})
 const profile=await run({grid:undefined,cuts,planeEnergyPerArea:[[value,value],[value],[]]})
 assert.equal(profile.report.damage.threshold,plain.report.damage.threshold)
 assert.deepEqual(profile.report.breaks,plain.report.breaks)
 assert.deepEqual(profile.tracks,plain.tracks)
 assert(!('planes' in plain.report.damage.bonds))
 assert.deepEqual(profile.report.damage.bonds.faces.map(({plane,...face})=>face),plain.report.damage.bonds.faces)
}
for(const bad of [null,1,[],[[],[],[]],[[.4,.4],[.4]],[new Array(2),[.2],[]],[[1e-20,1],[1],[]],[[1,1],[1],[1]],
 ...[0,-1,'1',false,NaN,Infinity,Number.MAX_VALUE].map(v=>[[v,.2],[.1],[]])])
 assert.throws(()=>bare({planeEnergyPerArea:bad}),/planeEnergyPerArea/)
for(const opts of [{energy:1},{energyPerArea:1},{bonds:undefined},projected('invalid'),
 {planeEnergyPerArea:undefined,energyPerArea:.3,...projected('planes')}]){
 assert.throws(()=>bare(opts),/energy|planeEnergyPerArea|bonds|detail/)
 await assert.rejects(run(opts),/energy|planeEnergyPerArea|bonds|detail/)
}
console.log('Plane profiles OK · scalar parity, validation, isolated reports and velocity series',sizes)
