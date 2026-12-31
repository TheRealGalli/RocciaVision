import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {rigidScene} from '../../engine/rigid-scene.js'
const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' versus '+y)
const still={hz:10,gravity:[0,0,0],floor:null}
const track=[[0,0,0,0],[1,1,0,0]]
for(const shape of [{size:[.2,.2,.2]},{radius:.1},{radius:.1,length:.6}]){
 const body={...shape,position:[0,0,0],track}
 const w=createGranular({...still,bodies:[{...body,fixed:true}]}).prime()
 w.step()
 near(w.bodies[0].position[0],.1)
 near(w.bodies[0].heldVelocity[0],1)
 const q=createGranular({...still,bodies:[{...body,release:.15,velocity:[2,0,0],kicks:[{time:.2,velocity:[1,0,0]}]}]})
 q.step();q.step()
 near(q.bodies[0].position[0],.25)
 q.step()
 near(q.bodies[0].position[0],.55)
 const snapshot=q.save()
 q.step()
 const next=q.save()
 q.load(snapshot).step()
 assert.deepEqual(q.save(),next)
 assert.throws(()=>createGranular({bodies:[{...body,fixed:true,release:1}]}),/release/)
}
// The support sweeps right through a resting sphere within one tick.
const w=createGranular({...still,bodies:[
 {radius:.1,position:[0,0,0],fixed:true,track:[[0,-.8,0,0],[.1,.8,0,0]]},
 {radius:.1,position:[0,0,0]}]})
w.step()
assert(w.stats.substeps>=39&&!w.stats.limited)
assert(w.events.length>0&&w.events[0].time<.1)
assert(w.bodies[1].velocity[0]>15)
near(w.bodies[0].position[0],.8)
const {report,tracks}=await rigidScene({seconds:.1,hz:100,design:{unit:'m',parts:[
  {name:'ball',radius:.1,at:[0,.325,0]},{name:'rest',radius:.1,at:[0,.1,0]}]},
  properties:{rest:{fixed:true}}})
assert.equal(tracks.length,1)
assert.equal(report.events[0].b,'rest')
console.log('Moving supports OK · held paths, release, kicks, fast sweep and fixed design sphere')
