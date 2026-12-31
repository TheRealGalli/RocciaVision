// The projected clearance of an exploded assembly only describes its end.
// Two oblique boxes can cross even when their centres remain ordered on Y.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const angle=Math.atan2(3,4)*180/Math.PI
const design={unit:'mm',parts:[
 {name:'base',at:[0,0,0],size:[24,2,6],rotate:[0,0,angle]},
 {name:'lid',at:[15,1.8,0],size:[24,2,6],rotate:[0,0,90-angle]}
]}
const explode={axis:'y',gap:10,fixed:'base'}
const pairs=[{a:'base',b:'lid'}]
const run=options=>design3d({design,explode,detail:'full',motionCheck:{pairs,...options}})

// Half extents on Y are 12*.6+.8 = 8 and 12*.8+.6 = 10.2 mm.
// The moving centre follows y = 1.8 + 26.4 p. At entry and exit, the
// separating normals are (-.8,.6) and (-.6,.8), respectively. Each sees
// combined half extent 1 + 12*.28 + .96 = 5.32 mm.
const enter=35/99,exit=161/264
const {explode:plan,motionCheck:check}=run({progress:[0,enter,.5,exit,1]})
assert.equal(plan.movingCount,1)
assert.deepEqual(plan.groups.map(g=>g.parts),[['base'],['lid']])
const [base,lid]=plan.groups
assert.deepEqual(base.shift,[0,0,0])
const [x,y,z]=lid.shift
near(x,0);near(y,26.4);near(z,0)
near(1.8+y-10.2-8,explode.gap)
assert.equal(check.continuous,false)
assert.equal(check.status,'interference')
assert.equal(check.interiorContact,true)
assert.deepEqual(check.endpoints,['sampledClear','sampledClear'])
const samples=check.pairs[0].observations
assert.deepEqual(samples.map(s=>s.status),['sampledClear','touching','interference','touching','sampledClear'])
near(samples[0].gap,5.6)
near(samples[1].gap,0)
near(samples[2].gap,-2.32)
near(samples[3].gap,0)
near(samples[4].gap,Math.hypot(10,.4))

const sparse=run({samples:2}).motionCheck
assert.equal(sparse.status,'sampledClear')
assert.deepEqual(sparse.unsampled,[[0,1]])
const adaptive=run({adaptive:{budget:5}}).motionCheck
assert.equal(adaptive.status,'interference')
assert.equal(adaptive.adaptive.allSeparated,false)
assert(adaptive.firstSampledContact.p>=enter&&adaptive.firstSampledContact.p<=exit)
console.log('✓ Oblique exploded pair in mm',samples.map(({p,gap})=>[p,gap]))
