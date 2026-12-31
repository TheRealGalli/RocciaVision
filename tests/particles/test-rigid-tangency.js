// Four CPU ticks. The same 100 mm foot and 500 mm beam may have a
// final-bit gap or penetration depending on the conversion to metres.
import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {boxContacts} from '../../engine/core/rigid-box.js'

const make=bodies=>createGranular({hz:100,gravity:[0,0,0],floor:null,bodies}).prime()
function bridge(y){
 const foot=x=>({fixed:true,size:[.2,.1,.5],mass:2,position:[x,.05,0]})
 const w=make([foot(-.4),foot(.4),{size:[1,.5,.5],mass:4,position:[0,y,0]},
   {radius:.1,mass:240*4*Math.PI*.1**3/3,position:[-.25,.735,0],velocity:[0,-1,0]}])
 const beam=w.bodies[2]
 for(const foot of w.bodies.slice(0,2)){
   assert.deepEqual(boxContacts(foot,beam).map(c=>c.depth),[0,0,0,0])
   assert.deepEqual(boxContacts(beam,foot).map(c=>c.depth),[0,0,0,0])
 }
 for(let tick=1;tick<=3;tick++){
   w.step()
   assert.equal(w.held.size,2)
   assert.equal(w.events.length,0)
   assert.equal(beam.position[1],y)
   assert.equal(w.stats.maxPenetration,0)
 }
 w.step()
 const hit=w.events.find(e=>e.a===2&&e.b===3)
 assert(hit&&hit.time===.04)
 return hit.impulse
}
const low=bridge(.35),high=bridge(.35000000000000003)
assert(Math.abs(low-high)<1e-12)
assert(Math.abs(low-1.1398401740466546)<1e-10)

// Tangency along the primary sweep axis and oblique faces with overlapping
// world bounds. Check both the narrow phase and the next step after lift.
function support(scale,angle,gap){
 const direction=[-Math.sin(angle),Math.cos(angle),0]
 function box(h,w,fixed,t){
   return {size:[w,h,w].map(x=>scale*x),fixed,position:direction.map(x=>t*scale*x),
     rotation:[0,0,Math.sin(angle/2),Math.cos(angle/2)],
     kicks:fixed?[]:[{time:.01,velocity:direction.map(x=>x*scale*.001)}]}
 }
 return make([box(.1,.1,true,.05),box(.5,.2,false,.35000000000000003+gap)])
}
for(const scale of [.001,1,1000])for(const angle of [0,.38]){
 const w=support(scale,angle,0)
 const contacts=boxContacts(...w.bodies)
 assert.deepEqual(contacts.map(c=>c.depth),[0,0,0,0])
 w.step()
 assert.equal(w.held.size,1)
 w.step()
 assert.equal(w.held.size,0)
 assert.equal(w.events.length,0)
 const gap=support(scale,angle,1e-15)
 assert.deepEqual(boxContacts(...gap.bodies),[])
 gap.step()
 assert.equal(gap.held.size,0)
 if(!angle)assert.equal(gap.pairs.length,0)
 const overlap=boxContacts(...support(scale,angle,-1e-13).bodies)
 assert.equal(overlap.length,4)
 assert(overlap.every(c=>c.depth>0))
}
console.log('✓ Box tangency, bridge impulse, real gap and lift',{low,high})
