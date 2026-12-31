import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidDesign} from '../../engine/rigid-design.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const recipe={bodies:[{size:[2,3,4],position:[0,5,0],rotation:[.5,.5,.5,.5]}]}
const fracture={body:0,grid:[3,2,1],energyPerArea:.5}
const {damage}=createBreakWorld(recipe,fracture)
assert.equal(damage.area,32)
assert.equal(damage.threshold,16)
assert.equal(damage.remaining,16)
for(const invalid of [{energy:2},{energyPerArea:undefined},{energyPerArea:0},{energyPerArea:-1},
 {energyPerArea:Infinity},{energyPerArea:Number.MAX_VALUE},{energyPerArea:'2'}])
 assert.throws(()=>createBreakWorld(recipe,{...fracture,...invalid}),/energy/)
const scene={seconds:.12,hz:100,bodies:[{size:[1,1,1],position:[0,.52,0]}],
 exchange:{metresPerUnit:1,kilogramsPerUnit:1}}
const test=opts=>rigidScene({...scene,fracture:{body:0,grid:[2,1,1],...opts}})
const a=await test({energyPerArea:.01}),b=await test({energy:.01})
assert.equal(a.report.exchange.breaks[0].thresholdJ,.01)
assert.deepEqual(a.report.breaks,b.report.breaks)
assert.deepEqual(a.tracks,b.tracks)
const c=await test({energyPerArea:1})
assert.equal(c.report.breaks.length,0)
assert.equal(c.report.damage.area,1)
assert.ok(c.report.damage.remaining>0)
// A material declaration must survive the design adapter in any unit.
// Same geometry and density => same mass, impact, split time and energy.
let reference
for(const [unit,n] of [['mm',1000],['cm',100],['m',1]]){
 const block={name:'block',at:[0,.52*n,0],size:[n,n,n],density:2}
 const design={unit,parts:[block]}
 const props={design,seconds:.12,hz:100,exchange:{},fracture:{body:'block',grid:[2,1,1],energyPerArea:.01}}
 const resolved=rigidDesign(props)
 assert.ok(Math.abs(resolved.bodies[0].mass-2)<1e-12)
 const {report}=await rigidScene(props)
 const split=report.exchange.breaks[0]
 assert.equal(split.thresholdJ,.01)
 assert.ok(Math.abs(split.energyJ-2*a.report.exchange.breaks[0].energyJ)<1e-10)
 reference??=split
 assert.equal(split.tick,reference.tick)
 assert.throws(()=>rigidDesign({...props,properties:{block:{mass:3}}}),/choose design density/)
 const sphere={...design,parts:[{name:'ball',radius:n/2,density:3,at:[0,n,0]}]}
 assert.ok(Math.abs(rigidDesign({design:sphere}).bodies[0].mass-Math.PI/2)<1e-10)
}
console.log('Rigid fracture area OK · local planes, threshold, SI exchange, replay and intact state')
