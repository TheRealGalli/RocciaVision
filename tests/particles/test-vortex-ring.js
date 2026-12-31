// Analytic regression on synthetic material coordinates. No GPU or assets.
import assert from 'node:assert/strict'
import vortexRing,{vortexEnvelope} from '../../engine/core/worlds/vortexRing.js'
import {motionClock} from '../../engine/core/world-time.js'
import {layerDefaults,library} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

const {PI,sin,cos,sqrt,hypot,abs,max,min,fround:f}=Math
const tau=2*PI
const defaults=Object.fromEntries(Object.entries(vortexRing.set).map(([k,[v]])=>[k,v]))
const close=(a,b,tol=1e-10)=>assert.ok(abs(a-b)<=tol,a+' vs '+b)
const controls=Object.keys(vortexRing.set)
assert.equal(vortexRing.name,'vortexRing')
assert.equal(defaults.clock,'T')
assert.ok(controls.length<=44)
assert.ok(controls.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.deepEqual(new Set([...vortexRing.wgsl.matchAll(/\$(\w+)/g)].map(m=>m[1])),new Set(controls))
assert.match(vortexRing.wgsl,/rv_score_time\(P,time-delay,delay\)/)
assert.doesNotMatch(vortexRing.wgsl,/\btt\b/)
assert.equal(vortexEnvelope().core,47)
assert.equal(vortexEnvelope({pair:0,core:600,radius:100}).core,45)
assert.throws(()=>vortexEnvelope(null),/settings/)
assert.throws(()=>vortexEnvelope({radius:'312+kick'}),/fixed number/)
assert.throws(()=>vortexEnvelope({core:NaN}),/fixed number/)
assert.deepEqual(vortexEnvelope({pair:0,gap:12,exchange:.72}),vortexEnvelope({pair:0}))

// Bound both moving disks over a full period, including the requested core
// size most likely to close the hole or let one ring enter the other.
let sections=0,minHole=Infinity,minClearance=Infinity
for(const radius of [60,315,1800])for(const exchange of [.12,.48,.72]){
  for(const gap of [12,155,1800])for(const requested of [2,47,600]){
    const b=vortexEnvelope({radius,core:requested,exchange,gap})
    const {core,clearRadius,outerRadius}=b
    close(b.volumePerRing,tau*radius*PI*core**2,1e-6)
    for(let i=0;i<256;i++){
      const a=i*tau/256,cx=.5*radius*exchange*sin(a),cy=gap*cos(a)
      const first=radius*(radius+2*cx),second=radius*(radius-2*cx)
      close((first+second)/(2*radius*radius),1)
      // When one core overtakes the other, it must be the smaller one.
      if(abs(sin(a))>1e-6)assert.equal(first<second,-gap*sin(a)>0)
      const clearance=2*(hypot(cx,cy)-core)
      assert.ok(clearance>0)
      minClearance=min(minClearance,clearance)
      const inner=sqrt(first-2*radius*core),outer=sqrt(first+2*radius*core)
      assert.ok(clearRadius>0&&inner>=clearRadius-1e-9&&outer<=outerRadius+1e-9)
      const near=f(f(radius)*f(f(radius)+2*f(f(cx)-f(core))))
      minHole=min(minHole,near/(radius*radius))
      assert.ok(near>0)
      sections++
    }
  }
}

// Follow arbitrary parcels in Cartesian cross-section labels (u,v).
// Sample an artificial travelling pressure wave with an analytic waveform.
// The signed volume Jacobian must remain -R even under rotation, pressure,
// axial drift and differential twist. A bare r=R+u would not pass this.
const fixtures=[
  defaults,
  {...defaults,pair:0,radius:343,core:89,circulation:.65,folds:1.35,swirl:-14,echo:1.2},
  {...defaults,radius:246,core:30,gap:141,exchange:.57,period:3.3,circulation:1.45,rise:57,swirl:0,folds:.2},
  {...defaults,radius:60,core:600,gap:12,exchange:.72,pulse:2,folds:2,echo:3,circulation:-3}
]
const propagation=(s,station)=>s.echo*(.5-.5*cos(station))
function parcel(s,side,t,u,v,station){
  const {core}=vortexEnvelope(s)
  const a=tau*(t/s.period+s.phase/360)
  const cx=s.pair*side*.5*s.radius*s.exchange*sin(a)
  const cy=s.pair*side*s.gap*cos(a)
  const spin=tau*t*s.circulation
  const twist=spin/(1+2.8*(u*u+v*v)/(core*core))
  const x=cx+u*cos(twist)+v*sin(twist)
  const y=cy+v*cos(twist)-u*sin(twist)
  const beat=s.pulse*(.5-.5*cos(4*(t-propagation(s,station))))
  const wave=.12*spin
  const fold=.65*sin(3*station-wave)+.35*sin(5*station+2*wave)
  const height=s.rise*t+y+core*(s.folds*fold+.48*beat)
  const angle=station+tau*t*s.swirl/360
  const r=sqrt(s.radius**2+2*s.radius*x)
  return [r*cos(angle),height,-r*sin(angle)]
}
function jacobian(fn,u,v,a,h){
  const derivative=(u,v,h)=>u.map((x,k)=>(x-v[k])/(2*h))
  const [x,y,z]=derivative(fn(u+h,v,a),fn(u-h,v,a),h)
  const [i,j,k]=derivative(fn(u,v+h,a),fn(u,v-h,a),h)
  const [p,q,r]=derivative(fn(u,v,a+1e-5),fn(u,v,a-1e-5),1e-5)
  return x*(j*r-k*q)+y*(k*p-i*r)+z*(i*q-j*p)
}
let maxVolumeError=0,parcels=0
for(const s of fixtures)for(const side of s.pair?[1,-1]:[1]){
  const b=vortexEnvelope(s)
  const trace=[]
  for(let i=0;i<=192;i++){
    const t=(i-96)/60
    const rho=b.core*sqrt((i%31)/30),u=rho*cos(i),v=rho*sin(i),station=i*tau/32
    const pose=(...args)=>parcel(s,side,t,...args)
    const position=pose(u,v,station)
    const [x,y,z]=position
    assert.ok(hypot(x,z)>=b.clearRadius&&hypot(x,z)<=b.outerRadius)
    assert.ok(abs(y-s.rise*t)<=b.halfHeight)
    const det=jacobian(pose,u,v,station,b.core*2e-6)
    maxVolumeError=max(maxVolumeError,abs(det/s.radius+1))
    const seam=pose(u,v,station+tau)
    for(let j=0;j<3;j++)close(seam[j],position[j],1e-9)
    trace.push({args:[t,u,v,station],position})
    parcels++
  }
  for(const {args,position} of trace.reverse())assert.deepEqual(parcel(s,side,...args),position)
}
assert.ok(maxVolumeError<1e-5,String(maxVolumeError))

// Check both fronts on the score and causality through a strong slowdown.
const clock=motionClock({from:0,seconds:6,cue:3,rate:.1,before:1.5,after:1.5})
let fronts=0
for(const s of fixtures)for(let k=0;k<=24;k++){
  const a=k*PI/24,delay=propagation(s,a)
  close(delay,propagation(s,tau-a))
  assert.ok(delay>=0&&delay<=s.echo)
  let prev=-Infinity
  for(let j=0;j<=180;j++){
    const t=j/30,source=clock.songTime(t,delay)
    assert.ok(source>prev&&source<=t)
    close(clock.absolute(t)-clock.absolute(source),delay,1e-8)
    prev=source
    fronts++
  }
}

console.log('Vortex ring transport CPU OK',{sections,minHole,minClearance,parcels,maxVolumeError,fronts})

// Check that the library preserves the original dust funnel and that
// the stage can carry a delayed front through a hard cut.
if(!process.argv.includes('--transport-only')){
  assert.equal(library.vortexRing,vortexRing)
  assert.notEqual(library.vortex,vortexRing)
  assert.equal(library.vortex.name,'vortex')
  const plan=set=>openStage({size:[320,400],duration:6,hold:0,fps:30,acts:[
    {world:'vortexRing',slowMotion:{at:.85}},
    {world:'vortexRing',set,from:3,travel:{cut:true}}
  ]},{},{plan:true})
  const {acts}=await plan({})
  assert.equal(acts[0].layers[0].timeKey,'clock')
  assert.equal(acts[0].layers[0].rawScoreTime,undefined)
  assert.equal(acts[1].scoreHistory.rows.length,1)
  assert.equal((await plan({phase:90})).acts[1].scoreHistory,undefined)
  console.log('Vortex ring stage planner OK')
}
