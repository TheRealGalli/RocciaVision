import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {arcAnchors} from '../../engine/arc-anchors.js'
import {rainMetres} from '../../engine/rain-metres.js'
import {library} from '../../engine/core/worlds/index.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openStage} from '../../engine/core/stage.js'

const close=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,a+' vs '+b)
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const rad=Math.PI/180
// Match the Z, X, Y rotations of giro in base.wgsl.
function point(v,origin,scale,angles){
  let [x,y,z]=v.map(x=>x*scale)
  const [a,b,c]=angles
  const rotate=(u,v,t)=>[u*Math.cos(t)-v*Math.sin(t),u*Math.sin(t)+v*Math.cos(t)]
  ;[x,y]=rotate(x,y,c)
  ;[y,z]=rotate(y,z,b)
  ;[z,x]=rotate(z,x,a)
  return [x,y,z].map((v,i)=>v+origin[i])
}
function check(spec){
  const {shot,anchors:q,propagation:p,bounds}=arcAnchors(spec)
  const a=shot.ambient,c=shot.motion
  const origin=[a.x,a.y,a.z],angles=[a.turn*rad,a.tilt*rad,a.roll*rad]
  const location=s=>point([0,(s-.5)*a.span,0],origin,a.scale,angles)
  close(distance(location(0),q.from),0)
  close(distance(location(1),q.to),0)
  close(distance(location(.5),q.midpoint),0)
  close(a.span*a.scale,q.length)
  close(a.speed*a.scale,p.speed)
  close(q.length/p.speed,p.delay)
  close(Math.sin(c.turn*rad)*q.direction[0]+Math.cos(c.turn*rad)*q.direction[2],0)
  assert(p.maxDelay>=p.delay&&p.track===0)
  assert(a.speed>=200&&a.speed<=6000&&a.span>=100&&a.span<=4000)
  if(spec.speed)close(p.speed*(spec.frame?.scale??1),spec.speed)
  const edge=bounds.radius+distance(c.target,bounds.center)
  assert(c.distance-edge>14)
  assert(c.lens*edge/Math.sqrt(c.distance**2-edge**2)<=.44*1080+1e-8)
  return {shot,anchors:q,propagation:p}
}

const from=[0,0,0],to=[0,1200,0]
for(const end of [to,[0,-1200,0],[1200,0,0],[-1200,0,0],[0,0,1200],[0,0,-1200],[17,39,-12]]){
  check({from,to:end})
  check({from:end,to:from,forModel:true})
}
for(const delay of [1/60,.035,.25,.5,1,7,20]){
  const arc=check({from,to,speed:1200/delay})
  close(arc.propagation.delay,delay)
}
for(let n=1;n<=128;n++){
  const start=[Math.sin(n)*72,100-n,Math.cos(n)*345]
  const end=[400*Math.sin(13*n),Math.cos(3*n)*302,450*Math.cos(21*n)]
  check({from:start,to:end,speed:distance(start,end)/.43,seed:n,
    branches:n%25,pulse:n%3,electrodes:n%2})
}

// The same yaw and translation must give the same contact as the rain sphere.
const frame={scale:.01,position:[10,0,20],yaw:Math.PI/3}
const center=[11,2,22]
const metric=check({from:[10,4,22],to:center,frame,speed:4,forModel:true,radius:3})
const water=rainMetres({frame,sphere:{center,radius:.5},floorY:0}).shot.ambient
assert.deepEqual(metric.anchors.to,[water.sphereX,water.sphereY,water.sphereZ])
close(metric.propagation.delay,Math.sqrt(5)/4)
close(metric.propagation.speed,400)
const silent=check({from,to,pulse:0,branches:0,electrodes:0})
assert.equal(silent.propagation.maxDelay,silent.propagation.delay)

for(const extra of [{to:from},{from:[42,2]},{to:[0,Infinity,0]},{speed:0},{speed:1},{speed:80000},
  {frame:{scale:0}},{frame:{scale:1,roll:1}},{seed:.5},{seed:-1},{branches:25},{pulse:3},
  {electrodes:-1},{radius:100},{forModel:null},{source:'unknown'},{span:500},
  {from:[1e5,0,0],to:[1e5+.0001,0,0]}]){
  assert.throws(()=>arcAnchors({from,to,...extra}))
}

const explicit={from:[-900,0,50],to:[300,0,50],speed:2400,forModel:true}
const hot=arcAnchors({...explicit,strike:{at:.503,heat:{}}})
const hp=hot.propagation,hs=hot.shot.set.heatSource
assert(hp.launch>=.503&&hp.launch-.503<1e-7)
assert(hp.arrival>=hp.launch+.5&&hp.arrival-1.003<2e-7)
assert.equal(hp.arrival,hs.from)
assert.equal(hs.pulse,0)
assert.deepEqual(hs.center,explicit.to)
assert.equal(hp.track,undefined)
assert(hp.channelEnd>hp.arrival&&hp.coolBy>hp.arrival)
assert.equal(hot.shot.ambient.strikeAt,hp.launch)
const scaled=arcAnchors({from:[0,-2,0],to:[0,0,0],frame:{scale:.002},speed:4,
  forModel:true,strike:{at:0,decay:.15,heat:{radius:.6,speed:2,phaseChange:true}}})
assert.equal(scaled.shot.set.heatSource.speed,1000)
assert.equal(scaled.shot.set.heatSource.radius,300)
assert.equal(scaled.shot.set.heatSource.from,.5)
for(const strike of [null,[],{},{at:-1},{at:86400},{at:1,decay:null},{at:1,decay:.04},
  {at:1,heat:true},{at:1,heat:{center:[0,0,0]}},{at:1,heat:{speed:-1}},
  {at:1,heat:{pulse:.5}},{at:1,heat:{amount:2}},{at:1,unknown:1}]){
  assert.throws(()=>arcAnchors({...explicit,strike}))
}
assert.throws(()=>arcAnchors({from,to,strike:{at:1,heat:{}}}),/forModel/)

// These are the existing channel equations, not a simultaneous flash.
const shader=library.arc.wgsl.replace(/\s/g,'')
for(const part of ['letwaist=4.*s*(1.-s);','(s-.5)*gap','vartravel=gap*s;',
  'thickness*=sm(48.*s)*sm(48.*(1.-s));','musica(tt-travel/speed,0)',
  'travel=gap*root+run*t;','travel+=.39*run*s;'])assert.ok(shader.includes(part),part)

// Compile ordinary particle_video data and inspect the actual stage rows
// in plan mode, both alone and with a synthetic static 3D subject.
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-arc-'))
const video={size:[320,400],duration:2,fps:30,hold:0,music:{timing:{hits:{kick:[.5]}}}}
const actual=library.arc
try{
  const seen=[]
  library.arc={...actual,sheet(p,set,ctx){
    const P=ctx.P
    const tip=h=>point([0,h*set.span,0],p[P+2],p[P+1][1],p[P+3])
    seen.push([tip(-.5),tip(.5),set.span/set.speed])
    return actual.sheet?.(p,set,ctx)
  }}
  for(const entry of [silent,metric,hot,scaled,check({from:[10,90,30],to:[110,-200,25],speed:350})]){
    const shot=structuredClone(entry.shot)
    if(shot.set)shot.source={strokes:[{points:[[-100,0,0],[100,0,0]]}]}
    const {data}=await compileParticleVideo(home,home,{video,shots:[shot]})
    seen.length=0
    await openStage(data,{device(){throw Error('CPU only')}},{plan:true})
    assert(seen.length>=3)
    for(const [a,b,t] of seen){
      close(distance(a,entry.anchors.from),0)
      close(distance(b,entry.anchors.to),0)
      close(t,entry.propagation.delay)
    }
  }
}finally{library.arc=actual;fs.rmSync(home,{recursive:true,force:true})}
console.log('Arc anchors: endpoints, metric frame, bounds, propagation and stage rows OK')
