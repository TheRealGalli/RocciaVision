import test from 'node:test'
import assert from 'node:assert/strict'
import {createMotion,createRig,createPoseDriver} from '../../engine/game/animation.js'
import {compileParticleMotion,writeParticleMotion,motionRows} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'

const dt=1/120
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`)
function vector(actual,expected,tol){
  assert.equal(actual.length,expected.length)
  for(let i=0;i<actual.length;i++)close(actual[i],expected[i],tol)
}
const eye=v=>[...v.offset,v.pitch,v.roll,v.yaw,v.fov]

test('movement and recoil response are independent of tick subdivision',()=>{
  function step(hz){
    const m=createMotion()
    for(let i=0;i<hz/20;i++){
      m.step(1/hz,{velocity:[3,0,-4],grounded:true,fire:i===0,damage:i===0?8:0})
    }
    return eye(m.view)
  }
  vector(step(120),step(60),1e-12)
  vector(step(240),step(120),1e-12)
})

test('camera follows local lateral speed, shortest turn and landing speed',()=>{
  const front=createMotion(), right=createMotion()
  const a=front.step(dt,{velocity:[8,0,0],yaw:0})
  const b=right.step(dt,{velocity:[0,0,8],yaw:Math.PI/2})
  assert.ok(a.roll<0)
  vector(eye(a),eye(b))
  front.reset()
  right.reset()
  front.step(dt,{yaw:Math.PI-.0001})
  right.step(dt,{yaw:-.0001})
  vector(eye(front.step(dt,{yaw:-Math.PI+.0001})),eye(right.step(dt,{yaw:.0001})),1e-12)
  function landing(vy){
    const m=createMotion()
    m.step(dt,{velocity:[0,vy,0]})
    return m.step(dt,{landed:true,grounded:true}).offset[1]
  }
  assert.ok(landing(-15)<landing(-3)&&landing(-3)<0)
})

test('comfort settings, repeated impulses, invalid input and reset',()=>{
  const motion=createMotion(), quiet=createMotion({intensity:0})
  const view=motion.view
  const rest=structuredClone(view)
  const state={velocity:[8,0,-12],grounded:true,fire:true,landed:true,damage:50,dashing:true}
  for(let i=0;i<12000;i++){
    assert.equal(view,motion.step(dt,state))
    assert.ok(eye(view).every(n=>Math.abs(n)<.15))
  }
  assert.ok(view.recoil>0&&view.fov>0)
  const still=quiet.step(dt,state)
  assert.ok(still.recoil>0)
  vector(eye(still),Array(7).fill(0))
  const flat=createMotion({roll:0,fov:0})
  flat.step(dt,state)
  vector([flat.view.roll,flat.view.fov],[0,0])
  for(let i=0;i<240;i++)motion.step(dt)
  vector(eye(view),Array(7).fill(0),1e-12)
  assert.deepEqual(motion.reset(),rest)
  assert.throws(()=>motion.step(-dt),/dt/)
  assert.throws(()=>motion.step(dt,{damage:NaN}),/damage/)
  assert.throws(()=>motion.step(dt,{yaw:Infinity}),/yaw/)
  assert.throws(()=>createMotion({intensity:1.5}),/intensity/)
  assert.deepEqual(view,rest)
})

test('rig matches the native Vision row format for nested rest pivots and nonuniform scales',()=>{
  const spec=[
    {firstPart:2,lastPart:5,name:'tip',parent:'arm',shift:[4,0,1],pivot:[0,-2,3],scale:[1,.8,1.1]},
    {firstPart:0,name:'root',pivot:[.3,1,1],shift:[5,4,-3],rotate:[10,24,90],scale:1.1},
    {firstPart:12,name:'arm',parent:'root',pivot:[.5,2,1],rotate:[22,-52,-18],scale:[1,.4,2]}
  ]
  const rig=createRig(spec)
  assert.deepEqual([...rig.ranges],[0,0,2,5,12,12])
  assert.equal(rig.index(1),-1)
  assert.equal(rig.index(2),1)
  assert.equal(rig.index(5),1)
  assert.equal(rig.index(12),2)
  assert.deepEqual(rig.point(8,[1,2,3]),[1,2,3])
  const m=rig.matrices
  const layers=[{pose:{tip:{rotate:[0,0,0]}}}]
  const rows=new Array(motionRows(spec.length))
  for(let i=0;i<=120;i++){
    const rotate=spec[0].rotate=[i*4,i*.2,i*2-60]
    layers[0].pose.tip.rotate=rotate
    assert.equal(rig,rig.sample(layers))
    assert.equal(m,rig.matrices)
    writeParticleMotion(rows,34,compileParticleMotion(spec))
    for(let slot=0;slot<3;slot++){
      const index=rows[NR][1]+slot*4
      vector(m.subarray(12*slot,12*(slot+1)),rows.slice(index+1,index+4).flat(),2e-6)
    }
  }
})

test('shortest-arc blends, additive local composition, no drift or aliasing',()=>{
  const rig=createRig([{name:'shaft',firstPart:1,rotate:[0,0,170],pivot:[2,0,0]}])
  const layers=[{weight:.5,pose:{shaft:{rotate:[0,0,-170]}}}]
  rig.sample(layers)
  const v=[3,0,0]
  assert.equal(v,rig.point(1,v,v))
  vector(v,[1,0,0])
  layers.push({additive:true,weight:.5,pose:{shaft:{rotate:[180,0,0],scale:3,shift:[2,0,0]}}})
  rig.sample(layers)
  vector(rig.point(1,[2,1,0]),[3,0,2])
  const snapshot=rig.matrices.slice()
  for(let i=0;i<1000;i++)rig.sample(layers)
  assert.deepEqual(rig.matrices,snapshot)
  rig.sample()
  vector(rig.point(1,[2,0,0]),[2,0,0])
  const root=createRig([{firstPart:0}])
  root.sample([{pose:{0:{rotate:[0,0,90]}}},{additive:true,pose:{0:{rotate:[90,0,0]}}}])
  vector(root.point(0,[0,0,1]),[1,0,0])
})

test('invalid joint authoring and failed samples do not corrupt GPU buffers',()=>{
  assert.throws(()=>createRig([{firstPart:0},{firstPart:0}]),/overlapping/)
  assert.throws(()=>createRig([{firstPart:0,name:'a',parent:'a'}]),/cycle/)
  assert.throws(()=>createRig([{firstPart:0,shift:['t',0,0]}]),/shift/)
  const rig=createRig([{firstPart:1},{firstPart:2}])
  const saved=rig.matrices.slice()
  for(const layer of [
    {pose:{0:{shift:[0,1,0]},1:{scale:-1}}},
    {pose:{0:{rotate:[NaN,0,0]}}},
    {pose:{missing:{}}},
    {pose:{},weight:1.01}
  ]){
    assert.throws(()=>rig.sample([layer]))
    assert.deepEqual(rig.matrices,saved)
  }
  assert.deepEqual(createRig([]).point(0,[1,2,3]),[1,2,3])
})

test('dynamic bounds enclose missing parts, translation, scale and inherited shear',()=>{
  const rig=createRig([
    {name:'base',firstPart:0,rotate:[0,0,45]},
    {name:'tip',firstPart:4,parent:'base',rotate:[0,0,45]}
  ])
  close(rig.boundsRadius(5),5,1e-5)
  rig.sample([{pose:{base:{scale:[1,3,.5]},tip:{shift:[5,5,0]}}}])
  const radius=rig.boundsRadius(5)
  for(let i=0;i<512;i++){
    const a=2.4*i,z=i/256-1,r=Math.sqrt(1-z*z)
    const v=[5*r*Math.cos(a),5*r*Math.sin(a),5*z]
    for(const id of [0,1,4])assert.ok(Math.hypot(...rig.point(id,v))<=radius)
  }
  assert.throws(()=>rig.boundsRadius(-1),/radius/)
  assert.equal(createRig([]).boundsRadius(123),123)
})

test('pose cycle samples simulation seconds without drift or mutable phase',()=>{
  const spec={signal:'cycle',period:2}
  const cycle=createPoseDriver(spec)
  const shifted=createPoseDriver({...spec,phase:.25})
  spec.period=10
  vector([0,.5,1,1.5,2].map(t=>cycle(t)),[0,.5,1,.5,0])
  for(let i=0;i<240;i++){
    const t=i/120, a=shifted(t)
    assert.ok(a>=0&&a<=1)
    close(a,cycle(t+.5),1e-12)
    close(a,shifted(36000+t),1e-10)
    close(a,shifted(t),1e-12)
  }
  const layer={weight:0,pose:{pivot:{shift:[0,20,0]}}}
  const rig=createRig([{name:'pivot',firstPart:0}])
  for(const t of [0,1,1.5,2,.5]){
    layer.weight=cycle(t)
    vector(rig.sample([layer]).point(0,[0,0,0]),[0,20*cycle(t),0])
  }
})

test('impact pose decays once per contact and can be re-triggered, paused or rewound',()=>{
  const impact=createPoseDriver({signal:'impact',duration:.2})
  assert.equal(impact(0),0)
  assert.equal(impact(0,null),0)
  assert.equal(impact(0,0),1)
  assert.equal(impact(.99,1),0)
  assert.equal(impact(1,1),1)
  close(impact(1.1,1),.5)
  assert.equal(impact(1.2,1),0)
  assert.equal(impact(15,1),0)
  assert.equal(impact(1.1,1.1),1)
  close(impact(1.1,1),.5)
  let previous=1
  for(let i=0;i<=120;i++){
    const v=impact(2+i/120,2)
    assert.ok(v>=0&&v<=previous)
    previous=v
  }
  assert.equal(previous,0)
})

test('pose drivers reject missing or malformed timing before driving joints',()=>{
  for(const value of [undefined,0,-1,'1',NaN,Infinity]){
    assert.throws(()=>createPoseDriver({signal:'cycle',period:value}),/period/)
    assert.throws(()=>createPoseDriver({signal:'impact',duration:value}),/duration/)
  }
  for(const phase of [-.01,1.01,NaN,null])assert.throws(()=>createPoseDriver({signal:'cycle',period:1,phase}),/phase/)
  assert.throws(()=>createPoseDriver(null),/layer/)
  assert.throws(()=>createPoseDriver({signal:'unknown'}),/signal/)
  assert.throws(()=>createPoseDriver({signal:'cycle',period:1})(NaN),/time/)
  assert.throws(()=>createPoseDriver({signal:'impact',duration:1})(0,Infinity),/impact time/)
})
