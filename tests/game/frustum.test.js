import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap,METRIC_KEY} from '../../engine/game/map.js'
import {createDrawPlan} from '../../engine/game/draw.js'

const assets=new Map([[METRIC_KEY,{id:1,count:384,radius:450*Math.sqrt(3),pairs:true}]])
const plan=createDrawPlan({pointBudget:1_000_000})
const epsilon=1e-5

// Independent oracle: rotate each corner into camera space, one axis at a
// time. A separating plane must reject all eight corners, even when none
// of them is itself inside the frustum (e.g. a floor traversing the view).
function margins(instance,camera,width,height,conservative=false){
  const {position=[0,0,0],yaw=0,pitch=0,roll=0,near=.03,far=1000,fov=Math.PI/3,orthoHeight}=camera
  const rotate=(a,b,t)=>[a*Math.cos(t)+b*Math.sin(t),b*Math.cos(t)-a*Math.sin(t)]
  const ortho=orthoHeight!=null, halfY=ortho?orthoHeight/2:Math.tan(fov/2)
  // Coverage quads are clipped locally on the six metric faces. Only
  // screen-space points expand by a pixel radius outside the physical box.
  const pad=instance.coverage>0?0:halfY*instance.size/height
  const hx=halfY*width/height,hy=halfY
  const nx=ortho?1:Math.hypot(1,hx),ny=ortho?1:Math.hypot(1,hy)
  const vertices=[]
  for(let corner=0;corner<8;corner++){
    let [x,y,z]=instance.position.map((p,i)=>p-position[i]+((corner & (1<<i)) ? .5 : -.5)*instance.dimensions[i])
    ;[x,z]=rotate(x,z,yaw)
    ;[y,z]=rotate(y,z,pitch)
    ;[x,y]=rotate(x,y,roll)
    vertices.push([x,y,-z])
  }
  const best=Array(6).fill(-Infinity)
  const farthest=Math.max(0,...vertices.map(v=>v[2]))
  for(const [x,y,depth] of vertices){
    const w=ortho?1:depth
    // A conservative planner may use the largest screen-space footprint
    // for the whole box. A visible corner must survive even the exact test.
    const extra=pad*(conservative&&!ortho?farthest:w)
    const values=[depth-near,far-depth,(hx*w+extra+x)/nx,(hx*w+extra-x)/nx,
      (hy*w+extra+y)/ny,(hy*w+extra-y)/ny]
    for(let i=0;i<6;i++)best[i]=Math.max(best[i],values[i])
  }
  return best
}

function visible(instances,camera={},options={},source=assets){
  return plan(source,256,256,camera,instances,options).items.map(x=>x.instance.elementId)
}

test('only authenticated metric rows and original map instances use the tighter test',()=>{
  const [wall]=createMap([{id:'wall',center:[6,0,-2],dimensions:[.1,16,.1],coverage:1}]).current.instances
  assert.ok(Math.min(...margins(wall,{},256,256))< -1)
  assert.deepEqual(visible([wall],{},{metricFrustum:false}),['wall'])
  assert.deepEqual(visible([wall]),[])
  const clone=Object.freeze({...wall})
  assert.deepEqual(visible([clone]),['wall'])
  const unpaired=new Map([[METRIC_KEY,{...assets.get(METRIC_KEY),pairs:false}]])
  assert.deepEqual(visible([wall],{},{},unpaired),['wall'])
})

test('screen diameter expands side planes only for zero coverage, including the far corner',()=>{
  for(const camera of [{fov:Math.PI/2},{orthoHeight:4}]){
    const box={center:[2.2,0,-2],dimensions:[.1,6,.1],size:32}
    const list=createMap([{...box,id:'large'},{...box,id:'small',size:2},
      {...box,id:'surface',coverage:.1}]).current.instances
    assert.deepEqual(list.map(i=>Math.min(...margins(i,camera,256,256))>0),[true,false,false])
    assert.deepEqual(visible(list,camera),['large'])
  }
  const deep=createMap([{id:'deep',center:[4.4,0,-2.1],dimensions:[.1,6,3.8],size:32}]).current.instances
  assert.ok(Math.min(...margins(deep[0],{fov:Math.PI/2},256,256))>0)
  assert.deepEqual(visible(deep,{fov:Math.PI/2}),['deep'])
})

test('all six planes preserve contact and a box crossing the entire view',()=>{
  const boxes=[
    [[0,0,-.75],[6,1,.5]],[[0,0,-5.25],[6,1,.5]],
    [[-2.25,0,-2],[.5,6,.5]],[[2.25,0,-2],[.5,6,.5]],
    [[0,-2.25,-2],[6,.5,.5]],[[0,2.25,-2],[6,.5,.5]]
  ]
  const camera={near:1,far:5,orthoHeight:4}
  for(const [index,[center,dimensions]] of boxes.entries()){
    const axis=[2,2,0,0,1,1][index],sign=[1,-1,-1,1,-1,1][index]
    const outside=center.slice()
    outside[axis]+=sign*.002
    const pair=createMap([{id:'touch',center,dimensions,coverage:1},{id:'out',center:outside,dimensions,coverage:1}]).current.instances
    assert.equal(margins(pair[0],camera,256,256)[index],0)
    assert.deepEqual(visible(pair,camera),['touch'])
  }
})

test('six-plane visibility agrees with eight camera-space vertices under yaw, pitch and roll',()=>{
  let seed=8077
  function range(a,b){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return a+(b-a)*seed/4294967296
  }
  const elements=Array.from({length:256},(_,i)=>({
    id:'component-'+i,center:[range(-14,14),range(-8,8),range(-14,14)],
    dimensions:[range(.05,3),range(.05,3),range(.05,3)].map((d,j)=>j===i%3?d*4:d),
    coverage:i%2?0:range(.1,2),size:range(1,32),solid:i%5!==0
  }))
  const list=createMap(elements).current.instances
  let inside=0,outside=0
  for(let i=0;i<24;i++){
    const [width,height]=[[640,480],[512,896],[960,540]][i%3]
    const camera={position:[range(-4,4),range(-3,3),range(-4,4)],
      yaw:range(-Math.PI,Math.PI),pitch:range(-1.5,1.5),roll:range(-Math.PI,Math.PI),
      near:range(.05,1.25),far:range(6,20),fov:range(.6,1.8)}
    if(i%2)camera.orthoHeight=range(3,14)
    const {items,stats}=plan(assets,width,height,camera,list)
    assert.equal(stats.dropped,0)
    const kept=new Set(items.map(item=>item.instance))
    for(const instance of list){
      const distances=margins(instance,camera,width,height)
      const gap=Math.min(...distances)
      if(Math.abs(gap)<epsilon)continue
      const tag='camera '+i+' '+instance.elementId+' margins '+distances
      if(gap>0){
        assert.ok(kept.has(instance),tag)
        inside++
      }else{
        if(kept.has(instance)){
          const expanded=margins(instance,camera,width,height,true)
          assert.ok(Math.min(...expanded)>=-epsilon,tag)
        }else outside++
      }
    }
  }
  assert.ok(inside>500&&outside>3000)
})

test('submillimetre camera and instance rounding at the map boundary does not discard a visible surface',()=>{
  const camera={position:[9997,0,0],orthoHeight:4}
  const wall={center:[9999.0502,0,-2],dimensions:[.1,.1,.1],coverage:1}
  // The mathematical left edge misses by 0.2 mm. On the GPU it is inside:
  // both absolute positions are rounded before computing their difference.
  assert.ok(wall.center[0]-camera.position[0]-.05>2)
  assert.ok(Math.fround(wall.center[0])-Math.fround(camera.position[0])-.05<2)
  const instances=createMap([{...wall,id:'rounding'},{...wall,id:'outside',center:[9999.08,0,-2]}]).current.instances
  assert.deepEqual(visible(instances,camera),['rounding'])
})
