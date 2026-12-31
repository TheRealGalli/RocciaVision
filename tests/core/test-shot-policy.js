import assert from 'node:assert/strict'
import {shotPolicy,shotOptions} from '../../engine/shot-policy.js'

const check=(shot,status,method)=>{
  const input=Object.freeze({...shot}),r=shotPolicy(input)
  assert.equal(r.status,status,JSON.stringify(input))
  assert.equal(r.method,method,JSON.stringify(input))
  assert.ok(r.next.length&&r.guides.length)
  assert.deepEqual(r,shotPolicy(input))
  return r
}
for(const subject of ['person','animal','creature']) {
  const front={subject,views:'single'}
  check(front,'ready','drawing')
  check({...front,motion:'body'},'ready','drawing')
  const turn={...front,camera:'360',mode:'3d'}
  const r=check(turn,'needs_input','model')
  assert.match(r.warnings.join(' '),/one image/i)
  assert.deepEqual(r.capabilities,{fullOrbit:false,visibleDepth:true,articulation:false})
  check({...turn,mode:'2d'},'limited','drawing')
  check({...turn,mode:'auto'},'limited','drawing')
  check({...turn,views:'stereo'},'needs_input','model')
  check({...turn,views:'partial'},'needs_input','model')
  check({...turn,views:'full'},'limited','multiview')
  check({...turn,views:'full',motion:'body'},'needs_input','multiview')
  check({...turn,camera:'parallax'},'limited','depth_points')
  check({...front,camera:'parallax'},'ready','depth_points')
  check({...turn,modelReady:true,motion:'rigid'},'ready','model')
  check({...turn,modelReady:true,motion:'body'},'needs_input','rig')
  const ready=check({...turn,rigReady:true,motion:'body'},'ready','rig')
  assert.ok(ready.capabilities.fullOrbit && ready.capabilities.articulation)
  check({...turn,recording:true,motion:'body'},'needs_input','rig')
  check({...turn,mode:'auto',recording:true},'ready','footage')
}
check({subject:'person',motion:'performance'},'needs_input','performance')
check({subject:'person',motion:'performance',recording:true},'ready','performance')
check({subject:'person',motion:'performance',mode:'2d'},'ready','drawing')
check({subject:'animal',motion:'body',recording:true},'ready','footage')
for(const subject of ['rigid','environment']) {
  check({subject,camera:'360',mode:'3d'},'ready','geometry')
  check({subject,camera:'orbit',views:'single'},'limited','geometry')
  check({subject,camera:'360',modelReady:true},'ready','model')
  check({subject,views:'stereo',camera:'parallax'},'ready','depth_points')
  check({subject,mode:'2d'},'ready','drawing')
}
for(const subject of ['graphics','react'])
  check({subject,mode:'3d',views:'single',camera:'360'},'ready',subject)
assert.deepEqual(shotPolicy({subject:'rigid',note:'360 dragon face'}),shotPolicy({subject:'rigid'}))
for(const key of Object.keys(shotOptions))
  assert.throws(()=>shotPolicy({subject:'rigid',[key]:'unknown'}),new RegExp(key))
for(const key of ['rigReady','modelReady','recording'])
  assert.throws(()=>shotPolicy({subject:'person',[key]:'false'}),new RegExp(key))
for(const invalid of [null,undefined,[],{},'photo'])assert.throws(()=>shotPolicy(invalid),/shot policy/)
console.log('Shot policy OK · explicit motion, camera coverage, 2D, assets, recordings and validation')
