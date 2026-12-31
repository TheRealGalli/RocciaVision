import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const design={unit:'mm',params:{stroke:20},parts:[
 {name:'sleeve',at:[0,0,0],height:10,radius:5,innerRadius:3},
 {name:'pin',at:[0,1,0],height:8,radius:2},
 {name:'stop',at:[0,10,0],height:2,radius:2}
]}
const pin={parts:['pin'],axis:'y',travel:'stroke'}
const stop={parts:['stop'],axis:'y',travel:'stroke+8'}
const steps=[pin,stop]
for(const bad of [
 {steps:[]},{steps:null},{steps:new Array(1)},{steps:[null]},{steps:steps.concat(pin)},
 {steps,axis:'y'},{steps,gap:5},{steps,groups:[]},{order:[0,1],gap:1},
 ...[null,'reverse',[0,0],[1],[0,2],[0,'1'],[0,-1],[0,.5],new Array(2)].map(order=>({steps,order})),
 ...[{axis:'t'},{axis:0},{shift:1},{parts:['pin','pin']},{parts:['lost']},{parts:[]},
    {travel:'stroke-20'},{travel:NaN},{travel:1e9},{travel:'missing'}].map(patch=>({steps:[{...pin,...patch}]}))
])assert.throws(()=>design3d({design,explode:bad}),/design_3d|explode/)
const loose=structuredClone(design)
delete loose.parts[0].at
const unplaced=design3d({design:loose,explode:{steps,order:'auto'}})
assert.equal(unplaced.explode.status,'unresolved')
assert.equal(unplaced.set,undefined)
const repeated=Array.from({length:33},(_,i)=>({name:'pad'+i,at:[i*4,0,0],radius:1}))
const move=repeated.map(p=>({parts:[p.name],axis:'z',travel:-5}))
assert.throws(()=>design3d({design:{unit:'cm',parts:repeated},explode:{steps:move}}),/32/)
assert.throws(()=>design3d({design:{unit:'cm',parts:repeated},explode:{steps:[{...move[0],parts:repeated.map(p=>p.name)}]}}),/32/)
const boundary=design3d({design:{unit:'cm',parts:repeated},explode:{steps:move.slice(0,32)}})
assert.equal(boundary.set.motion.length,32)
assert.equal(boundary.explode.path.tested,32*32)
assert.equal(boundary.explode.path.status,'clear')
const rigid=design3d({design,explode:{steps:[{parts:['sleeve','pin','stop'],axis:'z',travel:-4}]}})
assert.equal(rigid.explode.path.status,'stationary')
assert.equal(rigid.explode.path.tested,0)

// Adaptive clearance bounds know the actual ramp intervals, without
// relaxing validation for arbitrary expressions supplied to joints.
const pairs=[{a:'pin',b:'stop'}]
const check=(order,budget,min=0)=>design3d({design,explode:{steps,order},
 motionCheck:{pairs,adaptive:{budget},min},detail:'full'}).motionCheck
const good=check('auto',3)
assert.equal(good.adaptive.allSeparated,true)
assert.deepEqual(good.progress,[0,.5,1])
assert.equal(good.adaptive.pairs[0].speed,56)
assert(!('arc' in good.adaptive.pairs[0]))
assert.equal(good.adaptive.pairTests,3)
for(const [i,s] of good.adaptive.separated.entries()){
 const expected=i?12:4
 assert(s.lower<=expected&&s.lower>expected-1e-8)
}
assert.equal(check('auto',2).status,'uncertain')
assert.equal(check('auto',3,4.1).status,'belowMinimum')
assert.equal(check([0,1],9).status,'interference')
const group=design3d({design,explode:{steps:[{...pin,parts:['pin','stop']}]},
 motionCheck:{pairs,adaptive:{budget:2}}}).motionCheck
assert.equal(group.adaptive.pairs[0].speed,0)
assert.equal(group.adaptive.allSeparated,true)
const unknown=design3d({design,joints:[{part:'pin',shift:[0,20,0],drive:'clamp(2*p-1,0,1)'}],
 motionCheck:{pairs,adaptive:{budget:2}}}).motionCheck
assert.equal(unknown.adaptive.pairs[0].reason,'unsupportedDrive')
console.log('Explode limits OK · invalid plans, 32 movers, unresolved poses and adaptive clearance')

// Zero interpenetration does not establish a stable assembly. Treat
// these three 4 kg plates as locked together at each sampled pose.
const stack={unit:'mm',audit:true,parts:['base','a','b'].map((name,i)=>({
 name,size:[200,100,200],at:[0,50+100*i,0],density:1000
}))}
const slides=[{parts:['b'],axis:'x',travel:360},{parts:['a'],axis:'x',travel:-360}]
for(const order of ['auto',[1,0]]){
 const args={design:stack,explode:{steps:slides,order},motionBalance:{samples:3},detail:'full'}
 const plan=design3d({...args,bom:{contacts:{p:.5}}})
 assert.equal(plan.explode.path.status,'clear')
 assert.equal(plan.motionBalance.status,'outside')
 const [start,middle,end]=plan.motionBalance.observations
 assert.equal(start.status,'inside')
 assert.equal(end.status,'inside')
 assert.equal(middle.status,'outside')
 const x=order==='auto'?120:-120
 assert(Math.abs(middle.projection[0]-x)<1e-8)
 assert(Math.abs(middle.margin+20)<1e-8)
 assert.equal(plan.bom.contacts.counts.touching,order==='auto'?1:0)
 const after=design3d({...args,bom:{contacts:{p:1}}})
 assert.equal(after.bom.contacts.counts.touching,0)
 assert.equal(plan.bom.revision,after.bom.revision)
}
console.log('Staged motion OK · center of mass, intermediate support and contact graph')
