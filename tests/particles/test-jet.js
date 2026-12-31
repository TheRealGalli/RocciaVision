// In-memory analytic checks. No scenes or GPU required.
import assert from 'node:assert/strict'
import jet,{jetBounds,jetDelay} from '../../engine/core/worlds/jet.js'
import {motionClock} from '../../engine/core/world-time.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

const {min,max,abs,sqrt,hypot,sin,cos,PI,fround:f}=Math
const TAU=2*PI
const defaults=Object.fromEntries(Object.entries(jet.set).map(([k,[v]])=>[k,v]))
const near=(x,y,e=1e-8)=>assert(abs(x-y)<=e,x+' != '+y)
const fixtures=[defaults,
  {...defaults,height:560,floorY:-302,speed:390,lift:0,gravity:1630,lead:355,width:602,radius:36,fan:0,split:.55},
  {...defaults,height:159,floorY:-250,speed:602,lift:1000,gravity:1660,width:64,radius:26,fan:277,split:.16},
  {...defaults,height:60,speed:140,lift:-1600,gravity:320,lead:1200,radius:450,fan:900,split:1},
  {...defaults,height:2600,speed:2400,lift:1600,gravity:320,lead:1200,width:3200,radius:450,fan:900,split:1},
  {...defaults,height:62,speed:140,lift:1600,gravity:6400,lead:1200,width:8,radius:2,fan:0,split:0,splash:0}]
assert(Object.keys(defaults).every(k=>!Object.hasOwn(layerDefaults,k)))
assert(Object.keys(defaults).length<=44)
assert.deepEqual(new Set([...jet.wgsl.matchAll(/\$(\w+)/g)].map(m=>m[1])),new Set(Object.keys(defaults)))
assert.match(jet.wgsl,/rv_score_time\(P,emitted,age\)/)
assert.equal(jet.wgsl.match(/musica\(/g).length,1)
assert.doesNotMatch(jet.wgsl,/\btt\b/)
assert.equal(jetBounds().radius,46)
assert.throws(()=>jetBounds({lift:'200+kick'}),/fixed number/)
assert.throws(()=>jetBounds({fan:NaN}),/fixed number/)
assert.throws(()=>jetBounds(null),/settings/)
assert.equal(jetBounds({height:60,radius:450}).radius,.24*60)
assert.equal(jetDelay({intensity:'kick'}),jetBounds().lifetime)
let randomSeed=110921
const draw=()=>((randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0)/4294967296)

// Parametrize the free stream by labels in a unit disk. Evaluate both
// shears on the same inlet label through the feeder and the free flight.
function section(s,b,y,z,wave,beat){
  const q=y+.075*sin(7*z+wave),expansion=1+.18*beat
  const head=s.height+b.radius*expansion*q
  const cross=s.fan*q+s.split*min(185,.22*s.speed)*sin(9*q+2*wave)
  const exit=s.width*.5*expansion*z
  const end=hypot(s.lift,sqrt(2*s.gravity*head))
  // Deliberately use the naive root in double precision as reference.
  const flight=(end+s.lift)/s.gravity
  const at=t=>[b.lip[0]+s.speed*t,s.floorY+head+s.lift*t-.5*s.gravity*max(0,t)**2,
    exit+t*cross/(1+8*max(0,-t))]
  return {at,head,flight,end,cross,expansion}
}
function bounce(s,stream,vy,direction,thrust){
  const {at,flight,cross,end}=stream
  const [x,,z]=at(flight),speed=min(315,end*thrust)
  const vx=s.speed*.16+speed*cos(direction),vz=cross*.16+speed*sin(direction)
  const duration=2*vy/s.gravity
  assert(duration<=.44+1e-10)
  assert(hypot(vx,vy,vz)<hypot(s.speed,end,cross))
  return {duration,at:t=>{
    const a=min(duration,t),r=a-Math.expm1(-5*(t-a))/5
    return [x+vx*r,s.floorY+a*(vy-.5*s.gravity*a),z+vz*r]
  }}
}
const inside=(b,p)=>p.every((v,k)=>v>=b.min[k]-1e-7&&v<=b.max[k]+1e-7)
let roots=0,poses=0,worstResidual=0,worstJacobian=0
for(const s of fixtures){
  const b=jetBounds(s),g=s.gravity,v=s.lift,u=s.speed
  near(jetDelay(s),b.lifetime)
  near(b.impact[0]-b.lip[0],u*b.flight)
  near(b.lip[1]+v*b.flight-.5*g*b.flight**2,b.impact[1])
  near(b.lip[0]-u*b.leadTime,-b.impact[0])
  for(let i=0;i<384;i++){
    const th=TAU*draw(),rho=i%4?sqrt(draw()):1
    const y=rho*sin(th),z=rho*cos(th),wave=TAU*draw(),beat=i%3?2*draw():2
    const stream=section(s,b,y,z,wave,beat)
    const {head,flight,end,at,cross,expansion}=stream
    const fy=f(v),fh=f(head),fg=f(g)
    const vel=f(sqrt(f(f(fy*fy)+f(2*fg*fh))))
    const root=fy>=0?f(f(vel+fy)/fg):f(2*fh/f(vel-fy))
    const residual=abs(head+v*root-.5*g*root**2)
    worstResidual=max(worstResidual,residual)
    assert(root>0&&residual<.004)
    near(at(flight)[1],s.floorY)
    assert(flight+b.leadTime+1.26<b.lifetime)
    roots++
    // Same position and tangent on both sides of the lip.
    const dt=1e-6,left=at(-dt),middle=at(0),right=at(dt)
    for(const [k,d] of [u,v,cross].entries()){
      near((right[k]-middle[k])/dt,d,.012)
      near((middle[k]-left[k])/dt,d,.012)
    }
    const vy=i%3?s.splash*min(.22*g,end*(.07+.24*draw())):0
    const spr=bounce(s,stream,vy,TAU*draw(),.05+.19*draw())
    near(spr.at(spr.duration)[1],s.floorY)
    near(spr.at(spr.duration+.81)[1],s.floorY)
    for(let k=0;k<3;k++)near(at(flight)[k],spr.at(0)[k])
    const check=[-b.leadTime,0,max(0,v/g),draw()*flight,flight]
    const positions=check.map(at)
    const tail=[0,spr.duration/2,spr.duration,spr.duration+.82]
    for(const p of [...positions,...tail.map(spr.at)]){assert(inside(b,p));poses++}
    for(let j=check.length-1;j>=0;j--)assert.deepEqual(at(check[j]),positions[j])
    // The full Jacobian in (time,y,z) has first row (speed,0,0).
    // For a fixed pressure every section therefore carries the same flux.
    const t=-b.leadTime+(b.leadTime+flight)*draw(),eps=1e-6
    const point=(dy,dz)=>section(s,b,y+dy,z+dz,wave,beat).at(t)
    const lo=point(-eps,0),hi=point(eps,0),a=point(0,-eps),c=point(0,eps)
    const det=((hi[1]-lo[1])*(c[2]-a[2])-(hi[2]-lo[2])*(c[1]-a[1]))/(4*eps**2)
    const expected=b.radius*.5*s.width*expansion**2
    worstJacobian=max(worstJacobian,abs(det/expected-1))
  }
}
assert(worstJacobian<2e-6,String(worstJacobian))

// Delay estimates may receive unknown controls before the full proposal
// is expanded. Replacing a numeric field by an expression must stay safe.
const keys=['speed','height','radius','lead','lift','gravity']
for(const s of fixtures)for(let mask=0;mask<64;mask++){
  const dynamic={...s}
  keys.forEach((key,i)=>{if((mask>>i)&1)dynamic[key]='.8*kick'})
  assert(jetDelay(dynamic)+1e-9>=jetBounds(s).lifetime)
}

// The same packet sees one timestamp, from inlet through splash, even
// when the cue falls during its flight. Inverting each leg separately
// would change this answer across the nonlinear part of the clock.
const c=motionClock({from:0,seconds:7,cue:3.5,before:2,after:2,rate:.19})
let delays=0
for(const s of fixtures.slice(0,3)){
  const b=jetBounds(s)
  for(let j=20;j<90;j++){
    const born=j/23
    for(const age of [0,b.leadTime,b.contactTime*.5,b.contactTime,b.contactTime+.28,b.contactTime+.7]){
      const viewed=c.inverse(c.absolute(born)+age)
      near(c.songTime(viewed,age),born,.000001)
      delays++
    }
  }
}

assert.equal(library.jet,jet)
const plan=set=>openStage({size:[320,400],duration:6,hold:0,fps:30,acts:[
  {world:'jet',slowMotion:{at:.85}},
  {world:'jet',set,from:3,travel:{cut:true}}
]},{},{plan:true})
const {acts}=await plan({})
assert.equal(acts[0].layers[0].timeKey,'clock')
assert.equal(acts[0].layers[0].rawScoreTime,undefined)
assert.equal(acts[1].scoreHistory.rows.length,1)
assert.equal((await plan({height:510})).acts[1].scoreHistory,undefined)
console.log('Jet CPU OK',{roots,poses,worstResidual,worstJacobian,delays})
