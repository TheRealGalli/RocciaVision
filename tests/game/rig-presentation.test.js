import test from 'node:test'
import assert from 'node:assert/strict'
import {createRig} from '../../engine/game/animation.js'

const options={interpolate:true}
const close=(a,b,tol=2e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
function vector(a,b,tol){
  assert.equal(a.length,b.length)
  for(let i=0;i<a.length;i++)close(a[i],b[i],tol)
}

test('interpolation is opt-in and empty rigs behave like ordinary rigs',()=>{
  const joint=[{name:'a',firstPart:2}]
  for(const rig of [createRig(joint),createRig(joint,{interpolate:false})]){
    rig.sample([{pose:{a:{shift:[0,1,2]}}}])
    for(const alpha of [0,.5,1])assert.equal(rig.frame(alpha),rig)
    assert.equal(rig.snap(),rig)
  }
  assert.throws(()=>createRig(joint,{interpolate:1}),/interpolate/)
  const empty=createRig([],options)
  assert.deepEqual(empty.frame(0).point(0,[1,2,3]),[1,2,3])
  assert.equal(empty.sample().frame(.5).matrices.length,0)
  for(const alpha of [NaN,-.01,1.001,Infinity,'0.5'])assert.throws(()=>empty.frame(alpha),/alpha/)
})

test('the shortest rotation crosses 180 degrees without collapsing the radius',()=>{
  const rig=createRig([{name:'axle',firstPart:1,lastPart:7,pivot:[2,0,0],rotate:[0,0,170]}],options)
  const before=rig.matrices.slice()
  rig.sample([{pose:{axle:{rotate:[0,0,-170]}}}])
  const now=rig.matrices.slice()
  const view=rig.frame(0),matrices=view.matrices
  assert.deepEqual(matrices,before)
  assert.notEqual(matrices,rig.matrices)
  assert.equal(view.ranges,rig.ranges)
  assert.equal(view.index(7),0)
  assert.equal(view.index(8),-1)
  for(let i=0;i<120;i++){
    const a=i/120,angle=(170+20*a)*Math.PI/180
    assert.equal(rig.frame(a),view)
    assert.equal(view.matrices,matrices)
    const p=[3,0,0]
    assert.equal(view.point(5,p,p),p)
    vector(p,[2+Math.cos(angle),Math.sin(angle),0])
    close(Math.hypot(p[0]-2,p[1]),1)
    assert.ok(view.boundsRadius(3)>=Math.hypot(...p))
    close(view.stretch(1),1)
    assert.deepEqual(rig.matrices,now)
  }
  assert.equal(rig.frame(1),rig)
  assert.deepEqual(rig.frame(0).matrices,before)
})

test('local poses compose parent-first around rest pivots, with linear scale and shift',()=>{
  // The child is declared first and its slot precedes its parent in the GPU table.
  const spec=[
    {name:'tip',firstPart:1,parent:'parent',pivot:[3,0,0]},
    {name:'parent',firstPart:9,pivot:[1,0,0]}
  ]
  const rig=createRig(spec,options),reference=createRig(spec)
  function pose(a){
    return [{pose:{
      parent:{rotate:[0,0,120*a],scale:[1+a,1,1],shift:[a,2*a,-a]},
      tip:{rotate:[90*a,0,0],scale:[1,1+2*a,1],shift:[0,0,2*a]}
    }}]
  }
  rig.sample(pose(1))
  const simulation=rig.point(1,[3,1,0])
  for(const a of [.5,.1,.95,0,.25,.5,1]){
    const display=rig.frame(a)
    reference.sample(pose(a))
    vector(display.matrices,reference.matrices)
    vector(display.point(1,[3,1,0]),reference.point(1,[3,1,0]))
    close(display.stretch(1),reference.stretch(1))
    close(display.boundsRadius(10),reference.boundsRadius(10))
    assert.deepEqual(rig.point(1,[3,1,0]),simulation)
  }
  const half=rig.frame(.5)
  vector(half.point(1,[3,0,0]),[3,1+3*Math.sqrt(3)/2,.5])
  // stretch() is conservative for an oblique basis. Compare the actual
  // span of the transformed limb independently of its culling bound.
  for(const [pose,length] of [[half,2],[rig,3]]){
    const from=pose.point(1,[3,0,0]),to=pose.point(1,[3,1,0])
    close(Math.hypot(...to.map((x,k)=>x-from[k])),length)
    assert.ok(pose.stretch(1)>=length-1e-6)
  }
})

test('rejected poses leave current, previous and displayed matrices intact',()=>{
  const rig=createRig([{name:'a',firstPart:0},{name:'b',parent:'a',firstPart:1}],options)
  const layers=[{pose:{a:{shift:[1,0,0]},b:{rotate:[0,36,0]}}}]
  const before=rig.sample(layers).matrices.slice()
  layers[0].pose.a.shift[0]=4
  const now=rig.sample(layers).matrices.slice()
  layers[0].pose.a.shift[0]=12
  const visual=rig.frame(.25),snapshot=visual.matrices.slice()
  close(visual.point(0,[0,0,0])[0],1.75)
  for(const invalid of [
    [{pose:{a:{shift:[99,0,0]},b:{scale:0}}}],
    [{pose:{a:{scale:1e6},b:{scale:1e6}}}],
    [{pose:{a:{rotate:[23,0,0]},b:{shift:[1,NaN,0]}}}]
  ]){
    assert.throws(()=>rig.sample(invalid))
    assert.deepEqual(visual.matrices,snapshot)
    assert.deepEqual(rig.matrices,now)
    assert.deepEqual(rig.frame(0).matrices,before)
    assert.deepEqual(rig.frame(.25).matrices,snapshot)
  }
  rig.sample(layers)
  assert.deepEqual(rig.frame(0).matrices,now)
  close(rig.frame(.5).point(0,[0,0,0])[0],8)
})

test('snap prevents a sweep on spawn and recovery, then resumes from that pose',()=>{
  const rig=createRig([{name:'base',firstPart:3,pivot:[4,2,1],rotate:[21,-45,60]}],options)
  assert.deepEqual(rig.frame(.5).matrices,rig.matrices)
  for(const x of [25,-60]){
    rig.sample([{pose:{base:{rotate:[-34,x,22],shift:[x,x,-x]}}}])
    assert.notDeepEqual(rig.frame(.25).matrices,rig.matrices)
    assert.equal(rig.snap(),rig)
    for(const a of [.25,0,.75,1])assert.deepEqual(rig.frame(a).matrices,rig.matrices)
    const snapped=rig.matrices.slice()
    rig.sample()
    assert.deepEqual(rig.frame(0).matrices,snapped)
    vector(rig.frame(.5).point(3,[4,2,1]),[4+x*.5,2+x*.5,1-x*.5],5e-6)
  }
})

test('long layered playback retains exact prior f32 rows during irregular presentation',()=>{
  const spec=[{name:'root',firstPart:2},{firstPart:0,name:'child',parent:'root',pivot:[1,0,0]}]
  const rig=createRig(spec,options),direct=createRig(spec)
  const layers=[
    {pose:{root:{rotate:[0,0,0]},child:{shift:[0,0,0]}}},
    {additive:true,weight:.5,pose:{child:{rotate:[-30,10,90]}}}
  ]
  const view=rig.frame(.5),rows=view.matrices,previous=rig.matrices.slice()
  for(let i=0;i<2048;i++){
    layers[0].pose.root.rotate[1]=i*1.7
    layers[0].pose.child.shift[1]=Math.sin(i*.012)
    layers[1].weight=.5+.5*Math.cos(i*.5)
    rig.sample(layers)
    direct.sample(layers)
    if(i%3)rig.frame(.7)
    assert.equal(view,rig.frame(0))
    assert.equal(view.matrices,rows)
    assert.deepEqual(rows,previous)
    assert.deepEqual(rig.matrices,direct.matrices)
    previous.set(direct.matrices)
  }
})

test('extreme reciprocal scales cannot turn two valid poses into an invalid rendered hierarchy',()=>{
  const rig=createRig([{name:'root',firstPart:0},{name:'child',parent:'root',firstPart:1}],options)
  const pose=(a,b)=>[{pose:{root:{scale:a},child:{scale:b}}}]
  const first=rig.sample(pose(1e6,1e-6)).matrices.slice()
  const second=rig.sample(pose(1e-6,1e6)).matrices.slice()
  for(const alpha of [.2,.7,.5,1,0]){
    assert.deepEqual(rig.frame(alpha).matrices,alpha<=.5?first:second)
    assert.deepEqual(rig.matrices,second)
  }
})
