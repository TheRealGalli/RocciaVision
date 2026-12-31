import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'
import {createGranular} from '../../engine/core/granular.js'
import {rigidDesign} from '../../engine/rigid-design.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidCloud} from '../../engine/rigid-source.js'

const near=(x,y,e=1e-10)=>assert(Math.abs(x-y)<=e,x+' != '+y)
const xyz=(a,b,e)=>a.forEach((v,k)=>near(v,b[k],e))
const design={unit:'mm',frame:{center:[50,120,-80],span:400},params:{drop:200},
 parts:[
   {name:'pad',part:1,size:[200,20,160],at:[75,20,-90],color:'#149764'},
   {name:'ball',part:11,radius:20,color:'#cc8822'}
 ],constraints:[{a:'ball.bottom',b:'pad.top',offset:[0,'drop',0]}],
 checks:[{kind:'gap',axis:'y',a:'pad',b:'ball',min:'drop',max:'drop'}]}
const spec={design,properties:{pad:{fixed:true},ball:{mass:.3}},gravity:[0,-10,0],floor:null,seconds:.32,hz:500}
const original=structuredClone(spec),resolved=rigidDesign(spec)
assert.deepEqual(spec,original)
assert.equal(resolved.units,2250)
xyz(resolved.origin,[-112.5,-270,180])
assert.deepEqual(resolved.bodies.map(b=>[b.id,b.part,b.color]),[['pad',1,'#149764'],['ball',11,'#cc8822']])
xyz(resolved.bodies[1].position,[.075,.25,-.09])
assert.equal(resolved.bodies[1].mass,.3)
assert.equal(resolved.bodies[1].radius,.02)
const {source,report,tracks}=await rigidScene(resolved)
const hit=report.events[0]
assert.deepEqual(new Set([hit.a,hit.b]),new Set(['pad','ball']))
near(hit.time,.2,1/spec.hz+1e-9)
xyz(hit.point,[.075,.03,-.09],.0021)
const full=design3d({design,detail:'full'})
xyz(tracks[0].poses[0].slice(0,3),full.parts[1].pivot,1e-6)
// Check both samplers against the same solved frame, not the sampled AABB.
for(const rows of [designCloud({design},1024),rigidCloud(source,1024)]){
 for(let j=0;j<rows.length;j+=12){
   const part=full.parts.find(p=>p.part===rows[j+11])
   const v=part.pivot.map((x,k)=>(rows[j+k]-x)/full.frame.scale)
   if(part.size)near(Math.max(...v.map((x,k)=>Math.abs(x)*2/part.size[k])),1,1e-5)
   else near(Math.hypot(...v),part.radius,1e-5)
 }
}

// Exercise all quaternion branches, with mixed rotations and half turns.
for(const rotate of [[20,35,-52],[180,0,0],[0,180,0],[0,0,180],[173,65,57],[34,172,-12],[65,-27,181]]){
 const design={unit:'cm',parts:[{name:'plate',size:[40,20,30],at:[15,-4,12],rotate}]}
 const {parts:[p]}=design3d({design,detail:'full'})
 const {bodies:[{part,color,...b}]}=rigidDesign({design})
 const actual=createGranular({bodies:[b]}).prime().bodies[0]
 xyz(actual.position,[.15,-.04,.12])
 actual.axes.forEach((axis,i)=>xyz(axis,p.axes[i]))
}

const brick={unit:'m',parts:[
 {name:'brick',part:3,at:[0,1,0],size:[.5,.4,.5]},
 {name:'floor',part:0,at:[0,-.1,0],size:[1,.2,1]}
]}
const fracture={body:'brick',grid:[2,2,1],energy:.01}
const breaking={design:brick,properties:{floor:{fixed:true}},seconds:.5,floor:null,fracture}
const adapted=rigidDesign(breaking)
assert(!Object.hasOwn(adapted.bodies[0],'part'))
assert.equal(adapted.fracture.firstPart,4)
assert.equal((await rigidScene(adapted)).report.breaks.length,1)
assert.throws(()=>rigidDesign({...breaking,fracture:{...fracture,firstPart:0}}),/unavailable/)
const repeat={unit:'m',parts:[{name:'leg',size:[1,1,1],repeat:2,at:['2*i',0,0]}]}
assert.equal(rigidDesign({design:repeat,properties:{'leg[1]':{mass:.4}}}).bodies[1].mass,.4)
for(const extra of [{origin:[0,0,0]},{units:1},{bodies:[]},{properties:{unknown:{}}},
 {properties:{pad:{size:[1,2,3]}}},{properties:{ball:{mass:0}}},{properties:{pad:{fixed:true,track:[[0,0,0,0]]}}},
 {design:{...design,checks:[{kind:'gap',axis:'y',a:'pad',b:'ball',min:201}]}},
 {design:{...design,constraints:[]}}])assert.throws(()=>rigidDesign({...spec,...extra}),/rigid design|granular/)
assert.throws(()=>rigidDesign({design:{unit:'m',parts:[{name:'tube',at:[0,0,0],radius:1,height:2}]}}),/cylinders/)
console.log('Rigid design OK · solved pose, SI contact, frames, rotations, named properties and fracture')
