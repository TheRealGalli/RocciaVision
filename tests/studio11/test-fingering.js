import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/fingering.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y)
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const ev=(pitch,time=0,opts={})=>({time,duration:.25,pitch,...opts})
const copy=structuredClone(example)
const p=run(example)
assert.deepEqual(example,copy)
assert.deepEqual(run(example),p)
assert.deepEqual(JSON.parse(JSON.stringify(p)),p)
assert.equal(p.strings.length,4)
assert.equal(p.events[2].fingerContact,null)
assert.equal(p.events[2].vibrato,0)
assert.notEqual(p.pose.fingerContact[1],p.events[0].fingerContact[1])
assert.equal(run({...example,time:1.2}).pose,null)
assert.equal(run({...example,time:.4}).pose.index,1)
assert.equal(run({events:[ev(36,.5)],time:.35}).pose,null)
for(const s of p.strings){
  near(dist(s.bridge,s.nut),.69)
  near(Math.hypot(...s.bowAxis),1)
  for(const other of p.strings)if(other!==s){
    const dx=other.bridge[0]-s.bridge[0],dz=other.bridge[2]-s.bridge[2]
    assert.ok(dx*(-s.bowAxis[2])+dz*s.bowAxis[0]<0)
  }
}
const octave=run({events:[ev(48,0,{string:0})],scaleLength:.7})
near(octave.events[0].fingerContact[1],.35)
// Lookahead avoids a shift which would be forced by the local first choice.
assert.equal(run({events:[ev(40)]}).events[0].finger,1)
const ahead=run({events:[ev(40),ev(38,.25)],maxShiftSpeed:0})
assert.deepEqual(ahead.events.map(e=>e.finger),[3,1])
assert.equal(ahead.stats.travel,0)
const constrained=run({events:[ev(40,0,{finger:4})],vibrato:.003,reach:.104})
assert.ok(constrained.events[0].span+constrained.events[0].vibrato<=.104)
const fixed=ev(37,0,{string:0,finger:1})
const far=ev(43,.5,{string:0,finger:1})
const open=ev(36,.25)
const through=run({events:[fixed,open,far],maxShiftSpeed:.45})
assert.ok(through.events[1].position>1 && through.events[1].position<7)
assert.equal(through.stats.shifts,2)
assert.throws(()=>run({events:[fixed,{...far,time:.25}],maxShiftSpeed:.45}),/event 1/)
const stroke=[ev(36,0,{direction:1}),ev(36,.25,{direction:1}),ev(36,.5,{duration:.01})]
const chain=run({events:stroke}).events
for(const [i,e] of chain.entries()){
  if(i)near(chain[i-1].bowEnd,e.bowStart)
  assert.equal(Math.sign(e.bowEnd-e.bowStart),e.direction)
  assert.ok(Math.abs(e.bowEnd-e.bowStart)/e.duration<=.600000001)
  const {pose:v}=run({events:stroke,time:e.time+.001})
  near(dist(v.frog,v.tip),.62)
  near(dist(v.frog,v.bowContact)+dist(v.tip,v.bowContact),.62)
}
for(const bad of [
  {},null,{events:[]},{events:new Array(257)},{events:new Array(2)},
  {events:[ev(35)]},{events:[ev(82)]},{events:[ev(38.1)]},{events:[ev(37),ev(38,.2)]},
  {events:[ev(37,0,{string:1})]},{events:[ev(37,0,{finger:0})]},
  {events:[ev(40,0,{finger:4})],reach:.05},{events:[ev(37,0,{direction:0})]},
  {events:[ev(36,0,{duration:Infinity})]},{events:[ev(36,0,{test:0})]},
  {...example,scaleLength:NaN},{...example,reach:null},{...example,time:-1},
  {...example,vibrato:.004},{...example,maxShiftSpeed:-1},{...example,test:1}
])assert.throws(()=>run(bad),/fingering/)
const worst=run({events:Array.from({length:256},(_,i)=>ev(57,i*.25))})
assert.equal(worst.events.length,256)
console.log('fingering OK')
