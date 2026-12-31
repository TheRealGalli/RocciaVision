import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const design={unit:'mm',parts:[
 {name:'ball',radius:1,at:[-3,3,0]},
 {name:'other',radius:1,at:[0,0,0]},
 {name:'tube',radius:1,height:4,at:[0,0,14]}
]}
const pair={a:'ball',b:'other'},tube={a:'ball',b:'tube'}
const motionCheck={sweep:true,pairs:[pair],samples:2}
const run=(joint={},opts={})=>design3d({design,
 joints:[{part:'ball',shift:[10,0,0],...joint}],motionCheck:{...motionCheck,...opts}}).motionCheck
assert.equal(run({},{sweep:false}).sweep,undefined)
assert.throws(()=>run({},{sweep:1}),/boolean/)
const reverse=run({drive:'1-p'},{min:1.5})
assert.equal(reverse.status,'sampledClear')
assert.equal(reverse.sweep.status,'belowMinimum')
assert.deepEqual(reverse.sweep.minimum,{...pair,gap:1,p:.7})
assert.equal(run({},{min:1.1,tolerance:.2}).sweep.status,'clear')
const partial=run({},{pairs:[tube,pair]}).sweep
assert.deepEqual(partial,{status:'unresolved',minimum:{...pair,gap:1,p:.3},
 tested:1,unresolved:1,unknown:{...tube,reason:'unsupportedPair'}})
assert.equal(run({},{pairs:[tube,pair],min:1.5}).sweep.status,'belowMinimum')
for(const joint of [{drive:'p*p'},{rotate:[0,0,30]}]){
 const {sweep}=run(joint)
 assert.equal(sweep.minimum,null)
 assert.equal(sweep.unknown.reason,'unsupportedMotion')
 assert.equal(sweep.status,'unresolved')
}
const same=design3d({design,joints:['ball','other'].map(part=>({part,shift:[10,0,0]})),motionCheck})
assert.equal(same.motionCheck.sweep.minimum.p,0)
assert.equal(same.motionCheck.sweep.minimum.gap,Math.hypot(3,3)-2)
const simultaneous=design3d({design,explode:{axis:'x',fixed:'ball',gap:4},motionCheck})
assert.equal(simultaneous.motionCheck.sweep.minimum.p,0)
const nested=design3d({design,joints:[{part:'ball',parent:'other',shift:[4,0,0]},
 {part:'other',shift:[1,0,0]}],motionCheck})
assert.equal(nested.motionCheck.sweep.unknown.reason,'unsupportedMotion')
console.log('design_3d sweep OK · reverse, partial coverage, limits, simultaneous and relative translations')
