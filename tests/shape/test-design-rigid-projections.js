// Public outputs only. One design contact, two bodies and four CPU ticks.
// Neither a renderer nor project storage is needed.
import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidDesign} from '../../engine/rigid-design.js'

function fixture(){
 return {
  design:{unit:'mm',params:{x:50},frame:{center:[50,60,-30],span:400},
   parts:[{name:'pad',part:0,size:[200,20,180],at:['x',10,-30],density:1000},
    {name:'ball',part:0xffffff,radius:20,density:1200}],
   constraints:[{a:'ball.bottom',b:'pad.top',offset:[0,15,0]}]},
  properties:{pad:{fixed:true},ball:{velocity:[0,-1,0]}},
  gravity:[0,0,0],floor:null,seconds:.04,hz:100
 }
}
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const xyz=(a,b)=>a.forEach((v,i)=>near(v,b[i]))
// Exercise the first solve before any other scene, then reuse the same
// request. Both returned sources must stay paired with their own impact.
{
 const input={...fixture(),exchange:{}}
 const fresh=await rigidScene(input)
 const snapshot=structuredClone(fresh)
 const reused=await rigidScene(input)
 input.design.params.x=90
 for(const result of [fresh,reused]){
  assert.equal(result.source.design.params.x,50)
  near(result.report.exchange.events[0].pointMetres[0],.05)
  assert.deepEqual(result,snapshot)
 }

 // Check the reverse direction, including nested arrays. Editing either
 // response must leave the input, its sibling and future results intact.
 const variant=structuredClone(input)
 fresh.source.design.params.x=15
 fresh.source.design.parts[0].size[0]=75
 assert.deepEqual(input,variant)
 assert.deepEqual(reused,snapshot)
 const edited=structuredClone(fresh)
 reused.source.design.params.x=35
 reused.source.design.constraints[0].offset[1]=80
 assert.deepEqual(input,variant)
 assert.deepEqual(fresh,edited)
 input.design.params.x=50
 assert.deepEqual(await rigidScene(input),snapshot)
}

const spec=fixture(),original=structuredClone(spec)
const plain=await rigidScene(spec)
const first=structuredClone(plain)
assert(!Object.hasOwn(plain.report,'exchange'))
assert.deepEqual(plain.source.design,spec.design)
assert.deepEqual(plain.report.parts,[{id:'pad',part:0},{id:'ball',part:0xffffff}])
assert.equal(plain.report.events[0].tick,2)
assert.equal(plain.report.diagnostics.impacts,1)
xyz(plain.report.origin,[-112.5,-135,67.5])
xyz(plain.tracks[0].poses[0].slice(0,3),[0,-11.25,0])
const metric=await rigidScene({...spec,exchange:{}})
const baseline=structuredClone(metric)
const {exchange,...same}=metric.report
assert.deepEqual(same,plain.report)
assert.deepEqual(metric.tracks,plain.tracks)
assert.deepEqual(metric.motion,plain.motion)
assert.deepEqual(metric.source,plain.source)
assert.deepEqual(plain,first)
const [event]=exchange.events
assert.deepEqual([event.a,event.b,event.partsA,event.partsB],['pad','ball',[0],[0xffffff]])
xyz(event.pointMetres,[.05,.0175,-.03])
near(event.impulseNs,plain.report.events[0].impulse)
near(event.speedMps,1)
assert.equal(exchange.metresPerUnit,1)
assert.equal(exchange.kilogramsPerUnit,1)

// Neither a caller editing the returned report nor another projection
// may modify the retained trajectory or a previously returned value.
event.partsA.push(99)
event.pointMetres.fill(900)
metric.report.events[0].point.fill(700)
metric.tracks[0].poses[0][0]=42
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)
assert.deepEqual(await rigidScene(spec),first)
const origin=[1,2,-3]
const shifted=await rigidScene({...spec,exchange:{origin}})
assert.deepEqual(shifted.tracks,first.tracks)
assert.deepEqual(shifted.report.origin,first.report.origin)
assert.deepEqual(shifted.report.events,first.report.events)
xyz(shifted.report.exchange.events[0].pointMetres,[1.05,2.0175,-3.03])
origin[0]=10
assert.equal(shifted.report.exchange.origin[0],1)
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)
// Contact anchors refer to the rest material in the display frame, even
// when the metric exchange has its own origin or the other side is chosen.
const mark=body=>({body,radius:.005,depth:.002})
const top=await rigidScene({...spec,exchange:{origin:[1,2,-3]},contactWet:mark('pad')})
assert.deepEqual(top.report.exchange,shifted.report.exchange)
assert.equal(top.report.contact.contactWet.part,0)
xyz(top.report.contact.contactWet.center,[0,-90,0])
const bottom=await rigidScene({...spec,contactWet:mark('ball')})
assert(!Object.hasOwn(bottom.report,'exchange'))
assert.equal(bottom.report.contact.contactWet.part,0xffffff)
xyz(bottom.report.contact.contactWet.center,[0,-56.25,0])
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)
const quiet=await rigidScene({...spec,exchange:{},eventLimit:0})
assert.deepEqual(quiet.report.events,[])
assert.deepEqual(quiet.report.exchange.events,[])
assert.equal(quiet.report.exchange.totalImpacts,1)
assert.equal(quiet.report.exchange.truncated,true)
assert.deepEqual(quiet.tracks,first.tracks)
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)
for(const invalid of [{origin:[0,1]},{metresPerUnit:1},{kilogramsPerUnit:1},null])
 await assert.rejects(rigidScene({...spec,exchange:invalid}),/metric units|origin/)
assert.deepEqual(await rigidScene(spec),first)
assert.deepEqual(spec,original)

// The display frame changes track coordinates only. Changing a dimension
// moves the actual collision as well, even with an unchanged frame.
const recentered=fixture()
recentered.design.frame.center[0]=90
const frame=await rigidScene({...recentered,exchange:{}})
assert.deepEqual(frame.report.exchange,baseline.report.exchange)
xyz(frame.report.origin,[-202.5,-135,67.5])
near(frame.tracks[0].poses[0][0],-90)
assert.deepEqual(frame.source.design.frame.center,[90,60,-30])
const moved=fixture()
moved.design.params.x=90
const translation=await rigidScene({...moved,exchange:{}})
xyz(translation.report.exchange.events[0].pointMetres,[.09,.0175,-.03])
near(translation.tracks[0].poses[0][0],90)
assert.deepEqual(translation.source.design,moved.design)
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)

// The physical coordinates can be identical even when the source recipe
// is not. A returned design must belong to this particular request.
const literal=fixture()
literal.design.parts[0].at[0]=50
delete literal.design.params
const equivalent=await rigidScene({...literal,exchange:{}})
assert.deepEqual(equivalent.report,baseline.report)
assert.deepEqual(equivalent.tracks,baseline.tracks)
assert.deepEqual(equivalent.source.design,literal.design)
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)
const relabelled=fixture()
relabelled.design.parts[1].part=17
const relabel=await rigidScene({...relabelled,exchange:{}})
assert.deepEqual(relabel.report.exchange.events[0].partsB,[17])
assert.equal(relabel.motion[0].firstPart,17)
assert.equal(relabel.source.design.parts[1].part,17)
assert.deepEqual(relabel.tracks,baseline.tracks)
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)

// Nominal designs require named bodies and visible numeric part IDs.
// Hidden colliders and numeric body IDs can be set on the expanded bodies.
for(const patch of [{part:null},{id:0}])
 await assert.rejects(rigidScene({...spec,properties:{pad:patch}}),/unsupported dynamic property/)
const invalid=fixture()
invalid.design.parts[0].part=null
await assert.rejects(rigidScene(invalid),/part must be an integer ID/)
const expanded=rigidDesign(spec)
await assert.rejects(rigidScene({...expanded,exchange:{}}),/metresPerUnit/)
const si={metresPerUnit:1,kilogramsPerUnit:1}
const visible=await rigidScene({...expanded,exchange:si})
assert.deepEqual(visible.report,baseline.report)
assert(visible.source.rigidBodies&&!visible.source.design)
const hidden=structuredClone(expanded)
Object.assign(hidden.bodies[0],{id:0,part:null})
hidden.bodies[1].id=12
const raw=await rigidScene(hidden)
const projected=await rigidScene({...hidden,exchange:si})
assert.deepEqual(projected.report.hidden,[0])
assert.deepEqual(projected.report.parts,[{id:12,part:0xffffff}])
assert.deepEqual(projected.source.rigidBodies.map(b=>b.firstPart),[0xffffff])
const [impact]=projected.report.exchange.events
assert.deepEqual([impact.a,impact.b,impact.partsA,impact.partsB],[0,12,[],[0xffffff]])
xyz(impact.pointMetres,baseline.report.exchange.events[0].pointMetres)
assert.deepEqual(projected.tracks,raw.tracks)
await assert.rejects(rigidScene({...hidden,contactWet:mark(0)}),/hidden body/)
const numeric=await rigidScene({...hidden,exchange:si,contactWet:mark(12)})
assert.deepEqual(numeric.report.contact.contactWet,bottom.report.contact.contactWet)
assert.deepEqual(numeric.report.exchange,projected.report.exchange)
assert.deepEqual(await rigidScene(hidden),raw)
assert.deepEqual(await rigidScene({...spec,exchange:{}}),baseline)
console.log('design_3d projections OK · metric origin, display frame, hidden support, numeric IDs, source and report isolation')
