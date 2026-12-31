import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

// Only the view changes. Start with no visible impacts, then select either
// side, change metric scale and request a different playback approximation.
const base={seconds:.24,hz:100,fps:25,gravity:[0,0,0],floor:null,at:1,units:100,origin:[3,2,1],
 bodies:[{id:'pad',position:[0,-.1,0],size:[1,.2,1],fixed:true,part:7},
 {id:'ball',position:[0,.2,0],velocity:[0,-1,0],radius:.1,angularVelocity:[0,0,5],friction:0}]}
const wet=body=>({body,radius:.02,depth:.01})
const exchange={metresPerUnit:1,kilogramsPerUnit:1}
const reduce={positionTolerance:.01,angleTolerance:.0001}
const start=rigidCacheInfo()
const none=await rigidScene({...base,eventLimit:0})
assert.equal(none.report.events.length,0)
assert.match(none.report.warnings.at(-1),/Showing 0 of 1/)
const pad=await rigidScene({...base,eventLimit:1,exchange,contactWet:wet('pad')})
assert.equal(pad.report.contact.contactWet.part,7)
assert.equal(pad.report.exchange.truncated,false)
assert.equal(pad.report.warnings.length,0)
assert.deepEqual(pad.tracks,none.tracks)
const ball=await rigidScene({...base,exchange:{metresPerUnit:2},contactWet:wet('ball'),reduce})
assert.equal(ball.report.exchange.events[0].speedMps,2*pad.report.exchange.events[0].speedMps)
assert.equal(ball.report.exchange.events[0].impulseNs,undefined)
assert.ok(ball.report.contact.contactWet.normal[1]<-.8)
assert.ok(ball.report.reduction)
const stable=structuredClone(ball)
ball.report.contact.contactWet.center[0]=42
ball.report.exchange.events[0].normal[1]=0
ball.report.events[0].point[0]=42
ball.report.warnings.push('private')
ball.tracks[0].poses[0][0]=42
assert.deepEqual(await rigidScene({...base,eventLimit:256,exchange:{metresPerUnit:2},contactWet:wet('ball'),reduce}),stable)
const compact=await rigidScene({...base,reduce,exchange,eventLimit:0})
assert.equal(compact.report.exchange.truncated,true)
assert.equal(compact.report.exchange.events.length,0)
assert.equal(compact.report.contact,undefined)
assert.equal(compact.report.warnings.length,1)
assert.deepEqual(compact.tracks,stable.tracks)
assert.deepEqual(await rigidScene({...base,eventLimit:0}),none)
assert.deepEqual(rigidCacheInfo(),{runs:start.runs+1,hits:start.hits+5})
for(const patch of [{exchange:null},{exchange:{metresPerUnit:-1}},{contactWet:wet('missing')},
 {eventLimit:0,contactWet:wet('ball')},{contactWet:{...wet('ball'),strength:2}}])
 await assert.rejects(rigidScene({...base,...patch}),/exchange|contactWet/)
assert.deepEqual(await rigidScene({...base,eventLimit:0}),none)

// More than eight impacts change the protected pose knots. Expanding
// beyond all known impacts or varying output units does not.
const many={seconds:.15,hz:100,fps:10,gravity:[0,0,0],bodies:Array.from({length:10},(_,i)=>
 ({id:i,position:[i,.115+i*.01,0],velocity:[0,-1,0],radius:.1}))}
const before=rigidCacheInfo()
const short=await rigidScene({...many,eventLimit:0})
const long=await rigidScene({...many,eventLimit:10})
assert.notDeepEqual(long.tracks,short.tracks)
const expanded=await rigidScene({...many,eventLimit:256,contactWet:{...wet(9),event:9}})
assert.equal(expanded.report.contact.contactWet.part,9)
assert.deepEqual(expanded.tracks,long.tracks)
assert.deepEqual(await rigidScene({...many,eventLimit:0}),short)
assert.deepEqual(rigidCacheInfo(),{runs:before.runs+3,hits:before.hits+1})
const changed=await rigidScene({...many,bodies:many.bodies.slice(0,2)})
assert.equal(changed.report.diagnostics.impacts,2)
assert.equal(rigidCacheInfo().runs,before.runs+4)
// A Node callback may change the result with identical function identity.
let height=-.1
const dynamic={...base,bodies:[{...base.bodies[0],track:()=>[0,height,0]},base.bodies[1]]}
const old=rigidCacheInfo()
const a=await rigidScene(dynamic)
height=-2
const b=await rigidScene(dynamic)
assert.equal(a.report.events.length,1)
assert.equal(b.report.events.length,0)
assert.equal(rigidCacheInfo().runs,old.runs+2)
console.log('Rigid cache OK · one run for six views, metric units, both sides, hidden events, pose windows')
