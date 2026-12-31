import assert from 'node:assert/strict'
import {explosionOrderCacheInfo as info} from '../../engine/design-explode-order.js'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const design={unit:'mm',params:{gapY:5},parts:[
 {name:'probe',part:25,radius:1,at:[-3,'gapY',0],density:1000},
 {name:'stop',part:12,radius:1,at:[0,0,0],density:1000},
 {name:'block',part:7,size:[1,1,1],at:[0,-10,0],density:250}
]}
const steps=[{parts:['probe'],axis:'x',travel:10},{parts:['block'],axis:'y',travel:-20}]
const pairs=[{a:'probe',b:'stop'}]
const motionCheck={pairs,samples:2,sweep:true,witness:true,adaptive:{budget:9}}
const explode={steps,assemble:true,loads:true}
const tune={param:'gapY',range:[2,6],target:2,check:'sweep'}
const settings={design,explode,tune,motionCheck,detail:'full'}
const snapshot=structuredClone(settings)
const back=design3d(settings)
assert.deepEqual(settings,snapshot)
assert(back.tune.reached&&back.pass)
near(back.source.design.params.gapY,4)
const {sweep,adaptive}=back.motionCheck
near(sweep.minimum.gap,2)
near(sweep.minimum.p,.85)
assert.equal(sweep.status,'clear')
assert.equal(adaptive.allSeparated,true)
assert.equal(sweep.witness.partA,25)
assert.equal(sweep.witness.partB,12)
near(sweep.witness.pointA[0],0)
near(sweep.witness.pointA[1],3)
near(sweep.witness.pointB[1],1)
near(sweep.witness.normal[1],-1)
assert.deepEqual(back.explode.assemblyOrder,[1,0])
assert.deepEqual(back.explode.steps[0].centers,[{start:[0,-30,0],end:[0,-10,0]}])
const out=design3d({...settings,explode:{steps,loads:true}})
near(out.motionCheck.sweep.minimum.p,.15)
assert.deepEqual(back.source,out.source)
assert.deepEqual(back.parts,out.parts)
assert.equal(back.explode.loads.heaviestStep,1)
near(back.explode.loads.liftJ,250*1e-9*9.81*.02)
near(out.explode.loads.netJ,-back.explode.loads.netJ)
const legacy={...settings,explode:{steps}}
assert.deepEqual(design3d(legacy),design3d({...settings,explode:{steps,assemble:false,loads:false}}))

// With a sliding box the minimum lasts for an interval. Reverse the
// interval and choose its new beginning, not the old minimum reversed.
const box={unit:'mm',parts:[
 {name:'probe',at:[-4,5,6],size:[2,2,2]},
 {name:'stop',at:[0,0,0],size:[2,2,2]}
]}
const slide={steps:[{parts:['probe'],axis:'x',travel:10}],assemble:true}
const check=design3d({design:box,explode:slide,motionCheck,detail:'summary'})
near(check.motionCheck.sweep.minimum.p,.4)
near(check.motionCheck.sweep.minimum.gap,5)
assert.equal(check.explode.steps[0].centers,undefined)
assert.equal(check.explode.loads,undefined)
assert.deepEqual(check.explode.steps[0].ids,[0])

const partial=structuredClone(design)
delete partial.parts[0].density
const unknown=design3d({design:partial,explode}).explode
assert.equal(unknown.loads.complete,false)
for(const name of ['heaviestStep','liftJ','lowerJ','netJ'])assert.equal(unknown.loads[name],null)
assert.deepEqual(unknown.steps[1].load,{missing:['probe']})
near(unknown.steps[0].load.massKg,250e-9)
const absent=design3d({design:box,explode:{gap:1,axis:'x',assemble:true}})
assert.equal(absent.explode.path.status,'stationary')
assert.deepEqual(absent.set.motion,[])
for(const bad of [{steps,assemble:1},{steps,assemble:null},{steps,loads:1},{gap:3,loads:true},{gap:2,assemble:'yes'}])
 assert.throws(()=>design3d({design,explode:bad}),/explode/)
console.log('Assembly diagnostics OK · reverse sweep, witness, tuning, plateau, loads, legacy and validation')

// Only the moving groups enter the precedence graph. The real path
// must still react to a changed fixed obstacle on a full cache hit.
const fixture={
 design:{unit:'mm',parts:[
  {name:'a',at:[0,0,0],radius:1},
  {name:'b',at:[0,6,0],radius:1},
  {name:'c',at:[0,12,0],radius:1},
  {name:'fixed',at:[20,0,0],radius:1}
 ]},
 explode:{steps:['a','b','c'].map(name=>({parts:[name],axis:'x',travel:10})),order:'auto'}
}
const expect=(tested,reused,status)=>{
 const before=info()
 const r=design3d(fixture)
 assert.deepEqual(info(),{tested:before.tested+tested,reused:before.reused+reused})
 assert.equal(r.explode.ordering.comparisons,12)
 assert.equal(r.explode.path.status,status)
 return r.explode
}
const first=expect(12,0,'clear')
first.ordering.order[0]=10
fixture.explode.assemble=true
const reverse=expect(0,12,'clear')
assert.deepEqual(reverse.assemblyOrder,[2,1,0])
fixture.design.parts[3].at[0]=5
const blocked=expect(0,12,'interference')
assert.equal(blocked.path.first.step,2)
assert.equal(blocked.path.first.b,'fixed')
fixture.explode.steps[2].travel=11
expect(8,4,'interference')
fixture.design.parts[1].radius=1.1
expect(8,4,'interference')
fixture.design.parts[2].density=2000
expect(0,12,'interference')
fixture.design.tolerance=.001
expect(12,0,'interference')
console.log('Precedence reuse OK · changing one group or only the fixed obstacles')
