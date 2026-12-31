// Fixed-step CPU benchmark. Identical world trajectories, all data in RAM.
// No renderer, project, media or browser. Use --expose-gc with --memory.
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'

const boxes=[{min:[-1000,-1,-1000],max:[1000,0,1000]}]
const motion=[{name:'leg',firstPart:0},{name:'arm',firstPart:1}]
const dt=1/120
const pose={leg:{rotate:[0,0,50]}}
function idle(driver){
  const w=createWorld({boxes,actors:[{position:[0,0,-3],motion,scale:.002,
    poses:[{driver,period:1,length:2,pose}]}]})
  const a=w.actors[1]
  let p=a.rig.point(0,[0,-400,0]),path=0
  for(let i=0;i<120;i++){
    w.advance(dt)
    const q=a.rig.point(0,[0,-400,0])
    path+=Math.hypot(q[0]-p[0],q[1]-p[1])*.002
    p=q
  }
  assert.deepEqual(a.motor.position,[0,0,-3])
  return path
}
function memory(){
  global.gc()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function bench(count,driver){
  const settings=phase=>driver==='stride'?{driver,length:2,phase}:{driver,period:1,phase}
  const actors=Array.from({length:count},(_,i)=>({
    position:[i*2,0,-2],key:'test',motion,motor:{braking:0},scale:.002,
    parts:[{id:0,anchor:[0,-400,0],radius:30},{id:1,anchor:[0,400,0],radius:30}],
    poses:[{...settings(0),pose},{...settings(.5),pose:{arm:{rotate:[0,0,-50]}}}]
  }))
  const w=createWorld({boxes,actors,poseInterpolation:true,bodyContacts:true})
  const a=w.actors[1]
  for(const a of w.actors.slice(1))a.velocity[2]=-2
  const times=[]
  function run(i){
    const t=performance.now()
    w.advance(dt*2).frame((i%31)/31)
    if(i>=300)times.push(performance.now()-t)
    if(driver==='stride'){
      assert.ok(Math.abs(a.stride.distance+a.motor.position[2]+2)<1e-8)
      if(i>=6)assert.ok(Math.abs(a.poses[0].weight+a.poses[1].weight-1)<1e-9)
    }
  }
  function report(){
    return {count,driver,distance:-a.motor.position[2]-2,stepAndPoseMs:distribution(times)}
  }
  function stress(){
    assert.ok(global.gc,'add --expose-gc')
    const before=memory(),state=a.stride,matrices=a.rig.matrices
    for(let i=0;i<10000;i++){
      w.advance(dt).frame((i%53)/53)
      assert.equal(a.stride,state)
      assert.equal(a.rig.matrices,matrices)
    }
    const after=memory()
    assert.ok(after.arrayBuffers-before.arrayBuffers<65536&&after.heapUsed-before.heapUsed<2*1024*1024)
    console.log(JSON.stringify({count,driver,ticks:10000,before,after}))
    assert.ok(Math.abs(a.stride.distance+a.motor.position[2]+2)<1e-8)
  }
  return {run,report,stress,matrices:a.rig.matrices}
}
const cycle=idle('cycle'),stride=idle('stride')
assert.equal(stride,0)
assert.ok(Math.abs(cycle-2*.8*50*Math.PI/180)<.0001)
console.log(JSON.stringify({idleTipMetres:{cycle,stride}}))
for(const count of [1,128,32]){
  const a=bench(count,'cycle'),b=bench(count,'stride')
  for(let i=0;i<900;i++){
    if(i%2){a.run(i);b.run(i)}
    else {b.run(i);a.run(i)}
    if(i>=6)for(let k=0;k<a.matrices.length;k++)assert.ok(Math.abs(a.matrices[k]-b.matrices[k])<1e-6)
  }
  console.log(JSON.stringify(a.report()))
  console.log(JSON.stringify(b.report()))
  if(count===32&&process.argv.includes('--memory'))b.stress()
}
