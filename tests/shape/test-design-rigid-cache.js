// Two bodies, one tick. Count nominal solves independently of physics runs.
import assert from 'node:assert/strict'
import {rigidDesign,rigidDesignCacheInfo} from '../../engine/rigid-design.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const design={unit:'mm',params:{x:50},parts:[
 {name:'pad',part:0,size:[200,20,180],at:['x',10,-30],density:1000},
 {name:'ball',part:17,radius:20,density:1200}
],constraints:[{a:'ball.bottom',b:'pad.top',offset:[0,15,0]}]}
const properties={pad:{fixed:true}}
const initial=rigidDesignCacheInfo(),physics=rigidCacheInfo()
for(const opts of [{},{properties},{properties,exchange:{}},{properties,eventLimit:0}]){
 const scene=await rigidScene({design:structuredClone(design),seconds:.01,hz:100,gravity:[0,0,0],floor:null,...opts})
 assert.deepEqual(scene.report.parts,[{id:'pad',part:0},{id:'ball',part:17}])
 assert.equal(Object.hasOwn(scene.report,'exchange'),!!opts.exchange)
}
assert.deepEqual(rigidDesignCacheInfo(),{runs:initial.runs+1,hits:initial.hits+3})
assert.deepEqual(rigidCacheInfo(),{runs:physics.runs+2,hits:physics.hits+2})

// The adapter never shares writable geometry. Fracture drops the parent's
// numeric label for this call alone, and checks the requested range anew.
const original=rigidDesign({design}),copy=structuredClone(original)
const fracture={body:'pad',grid:[2,1,1]}
const split=rigidDesign({design,fracture})
assert(!Object.hasOwn(split.bodies[0],'part'))
assert.equal(split.fracture.firstPart,1)
split.origin.fill(77)
split.bodies[0].size.fill(88)
split.bodies[1].position.fill(99)
split.bodies[1].rotation.fill(0)
assert.deepEqual(rigidDesign({design}),copy)
assert.deepEqual(original,copy)
assert.equal(rigidDesign({design,properties}).bodies[0].fixed,true)
assert.throws(()=>rigidDesign({design,fracture,properties}),/movable box/)
assert.throws(()=>rigidDesign({design,fracture:{...fracture,firstPart:17}}),/unavailable/)
for(const [patch,error] of [
 [{missing:{}},/unknown part/],[{pad:{part:2}},/unsupported dynamic property/],
 [{ball:{mass:3}},/choose design density/],[{pad:{fixed:true,track:[[0,0,0,0]]}},/track must start/]
])assert.throws(()=>rigidDesign({design,properties:patch}),error)
assert.equal(rigidDesignCacheInfo().runs,initial.runs+1)

// Changes in place, including a return to the original recipe, require a
// new solve. Only the most recent eligible design survives.
const edited=structuredClone(design)
edited.params.x=90
const moved=rigidDesign({design:edited})
assert.equal(moved.bodies[1].position[0],.09)
moved.bodies[0].size.fill(1)
assert.deepEqual(rigidDesign({design:edited}).bodies[0].size,copy.bodies[0].size)
edited.parts[1].part=23
assert.equal(rigidDesign({design:edited}).bodies[1].part,23)
edited.parts[1].density*=2
assert.equal(rigidDesign({design:edited}).bodies[1].mass,2*copy.bodies[1].mass)
assert.deepEqual(rigidDesign({design}),copy)
assert.equal(rigidDesignCacheInfo().runs,initial.runs+5)
assert.deepEqual(original,copy)

// A naive JSON lookup would hide unsupported fields, trigger a getter,
// or skip the source clone that rejects a proxy. Preserve the error path.
const before=rigidDesignCacheInfo()
assert.throws(()=>rigidDesign({design:{...design,extra:undefined}}),/unknown field extra/)
assert.throws(()=>rigidDesign({design:{...design,toJSON(){assert.fail('unexpected serialization')}}}),/unknown field toJSON/)
const invalid={...design,checks:[{kind:'gap',axis:'y',a:'pad',b:'ball',min:16}]}
assert.throws(()=>rigidDesign({design:invalid}),/failed checks/)
const hidden=structuredClone(design)
Object.defineProperty(hidden.parts[0],'height',{value:1})
assert.throws(()=>rigidDesign({design:hidden}),/use size alone/)
const proxy={...design,params:new Proxy(design.params,{})}
assert.throws(()=>rigidDesign({design:proxy}),{name:'DataCloneError'})
const read={...design,params:{get x(){return 50}}}
assert.deepEqual(rigidDesign({design:read}),copy)
assert.equal(rigidDesignCacheInfo().hits,before.hits)
assert.deepEqual(rigidDesign({design}),copy)
assert.equal(rigidDesignCacheInfo().hits,before.hits+1)

// Both limits bypass storage, not validation. No simulation for these cases.
const params=Object.fromEntries(Array.from({length:63},(_,i)=>['size'+i,'1'.padEnd(256)]))
const largeKey={...design,params:{...design.params,...params}}
const largeModel={unit:'mm',parts:[{name:'bar',repeat:32,at:['300*i',0,0],size:[120,20,30],rotate:[21,-38,43],density:1234}]}
for(const recipe of [largeKey,largeModel]){
 const start=rigidDesignCacheInfo()
 const a=rigidDesign({design:recipe})
 assert.deepEqual(rigidDesign({design:recipe}),a)
 assert.deepEqual(rigidDesignCacheInfo(),{runs:start.runs+2,hits:start.hits})
}
assert.deepEqual(rigidDesign({design}),copy)
assert.equal(rigidDesignCacheInfo().hits,before.hits+2)
console.log('rigidDesign cache OK · 4 requests, 1 nominal solve, 2 simulations, isolated IDs, validation and size limits')
