// Fixed-tick CPU samples. All rows and fixtures are transient. Compare the
// point actually drawn with the analytical driver at the same time as the
// interpolated body. The initial hold includes the start-up tick.
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'
import {probeConfig} from '../../engine/game/probe.js'

const boxes=[{min:[-100,-1,-100],max:[100,0,100]}]
function circle(hz,fps,poseInterpolation){
  const w=createWorld({poseInterpolation,clock:{hz},boxes,
    actors:[{key:'a',position:[0,0,-3],scale:.002,
      motion:[{name:'joint',firstPart:0,lastPart:0}],
      poses:[{driver:'cycle',period:1,pose:{joint:{rotate:[0,120,0]}}}]}]})
  let repeated=0,afterStart=0,maxStep=0,maxErr=0,total=0
  const point=()=>w.actors[1].visual.rig.point(0,[400,0,0]).map(x=>x*.002)
  let last=point()
  for(let n=0;n<fps;n++){
    w.advance(1/fps).frame()
    const t=Math.max(0,(w.clock.tick-1+w.clock.alpha)/hz)
    const angle=(.5-.5*Math.cos(t*2*Math.PI))*Math.PI*2/3
    const p=point()
    const delta=Math.hypot(p[0]-last[0],p[2]-last[2])
    const err=Math.hypot(p[0]-.8*Math.cos(angle),p[2]+.8*Math.sin(angle))
    if(delta===0){repeated++;if(t>1e-8)afterStart++}
    assert.ok(Math.abs(Math.hypot(...p)-.8)<1e-6)
    maxStep=Math.max(delta,maxStep)
    maxErr=Math.max(maxErr,err)
    total+=err**2;last=p
  }
  assert.equal(w.clock.tick,hz)
  assert.equal(w.clock.dropped,0)
  return {repeated,afterStart,maxStep,maxErr,rms:Math.sqrt(total/fps)}
}
function memory(){
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function stress(count,poseInterpolation){
  const {motion,poses}=probeConfig().actors[0]
  const actors=Array.from({length:count},(_,i)=>({key:'instrument',motion,poses,
    position:[(i%8)*2,0,-1-2*(i>>3)],scale:.0015}))
  const w=createWorld({poseInterpolation,actors,boxes})
  const step=[],frame=[]
  for(let i=0;i<650;i++){
    const a=performance.now()
    w.advance(1/60)
    const b=performance.now()
    w.frame((i%31)/31)
    const c=performance.now()
    if(i>=50){step.push(b-a);frame.push(c-b)}
  }
  const stats={count,joints:motion.length*count,poseInterpolation,
    twoTicksMs:distribution(step),displayMs:distribution(frame)}
  if(poseInterpolation&&process.argv.includes('--memory')&&count===32){
    const matrices=w.frame(.2).instances.map(v=>v.rig.matrices)
    const before=memory()
    for(let i=0;i<10000;i++){
      w.frame((i%97)/97)
      for(let j=0;j<count;j++)assert.equal(w.instances[j].rig.matrices,matrices[j])
    }
    const after=memory()
    if(global.gc)assert.ok(after.arrayBuffers<=before.arrayBuffers+65536&&after.heapUsed-before.heapUsed<1048576)
    stats.memory={samples:10000,forcedGC:!!global.gc,before,after}
  }
  console.log(JSON.stringify(stats))
}
for(const hz of [30,60,120])for(const fps of [60,144]){
  const raw=circle(hz,fps,false),smooth=circle(hz,fps,true)
  assert.ok(smooth.maxErr<raw.maxErr&&smooth.maxErr<.005)
  if(fps===144)assert.equal(smooth.afterStart,0)
  console.log(JSON.stringify({hz,fps,raw,smooth}))
}
for(const count of [1,32,128]){
  stress(count,false)
  stress(count,true)
}
