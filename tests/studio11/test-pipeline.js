import assert from 'node:assert/strict'
import {prepare} from '../../engine/studio11/pipeline.js'
import {example as music,run as gesture} from '../../engine/studio11/fingering.js'
import {example as hand,run as contact} from '../../engine/studio11/grasp.js'
import {example as rig,run as drive} from '../../engine/studio11/rig.js'
import {example as cue} from '../../engine/studio11/performance.js'
import {fromSolids,example as solids} from '../../engine/studio11/instances.js'
import {build} from '../../engine/studio11/press.js'
import {example as brush} from '../../engine/studio11/strands.js'
const settings={width:96,height:72}
const camera={eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:48}
const root={id:'rotor',mesh:'bar',material:'iron'}
const scene={camera,duration:7,fps:24,meshes:{bar:{type:'box',size:[1,.8,.2]}},
  materials:{iron:{color:'#bb8844',roughness:.4,metalness:.6,emission:0}},instances:[root]}
const pixels=(s,t=0)=>prepare(s).job({...settings,time:t}).frame()
const point={position:[0,0,-.8],color:'#00ff00',intensity:3,radius:.05}
const base=pixels(scene)
assert.deepEqual(pixels({...scene,points:[point]}),base)
assert.notDeepEqual(pixels({...scene,points:[{...point,position:[0,0,.8]}]}),base)
assert.notDeepEqual(pixels({...scene,rig:rig.rig},5),base)
assert.deepEqual(drive(rig).instances[0].rotation,[0,45,0])
const musicRig={fingering:music,grasp:hand,bindings:[{id:'rotor',contact:'frog'},{id:'finger',contact:'wrist'}]}
const pair=[root,{...root,id:'finger'}]
const out=drive({instances:pair,rig:musicRig,time:music.time}).instances
assert.deepEqual(out[0].position,gesture(music).pose.frog)
assert.deepEqual(out[1].position,contact(hand).wrist)
assert.throws(()=>drive({instances:pair,rig:{...musicRig,bindings:[{id:'absent',contact:'tip'}]}}))
const animated={...scene,performance:{...cue,id:'rotor'},lights:[{position:[0,2,2],power:2,color:'#ffffff'}],strands:[{...brush,parent:'rotor'}]}
const job=prepare(animated).job({...settings,film:true,temporal:2,ss:2})
const a=job.frame(7)
assert.notDeepEqual(a,job.frame(10))
assert.deepEqual(a,job.frame(7))
assert.equal(a.length,96*72*4)
assert.throws(()=>prepare({...scene,strands:[{...brush,parent:'no'}]}))
const pattern={type:'linear',id:'pin',mesh:'bar',material:'iron',count:3,step:[1,0,0]}
const patterned=prepare({...scene,patterns:[pattern]})
assert.equal(patterned.totals.meshes,1)
assert.equal(patterned.totals.instances,4)
assert.throws(()=>patterned.job({width:4096,height:4096}).frame())
assert.throws(()=>prepare({...scene,materials:{iron:{transmission:1}}}))
assert.throws(()=>prepare({...scene,instances:[{...root,mesh:'toString'}]}))
assert.throws(()=>prepare({...scene,instances:new Array(16385)}))
const shot=prepare(build()).job({...settings,time:2.6})
shot.frame()
assert(shot.meta.sample.raster.covered>0)
const imported=fromSolids(solids.scene,solids.time)
assert.equal(pixels(imported).length,96*72*4)
