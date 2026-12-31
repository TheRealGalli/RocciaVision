import assert from 'node:assert/strict'
import pendulums,{pendulumPresets,pendulumBounds,pendulumDelay} from '../../engine/core/worlds/pendulums.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {motionClock} from '../../engine/core/world-time.js'
import {openStage} from '../../engine/core/stage.js'
import {effectCamera} from '../../engine/effect-camera.js'
import {particleCamera} from '../../engine/particle-camera.js'
import {directAct} from '../../engine/particle-score.js'
import {fn} from '../../engine/formula.js'

const {PI,abs,sin,cos,sqrt,max,min,hypot,floor}=Math
const close=(a,b,tol=1e-10)=>assert(abs(a-b)<=tol,a+' vs '+b)
const keys=Object.keys(pendulums.set)
const base=Object.fromEntries(keys.map(k=>[k,pendulums.set[k][0]]))
assert(keys.length<=22&&keys.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.deepEqual(new Set(pendulums.wgsl.match(/[$]\w+/g).map(s=>s.slice(1))),new Set(keys))
assert.equal(base.clock,'T')
assert.equal(base.track,0)
const src=pendulums.wgsl.replace(/\s/g,'')
for(const formula of ['rv_score_time(P,tt-delay,delay)','musica((tick-1.+a/weight)/60.,tr)',
    'span*ratio*ratio','s*run*down+wire*normal','pivot+arm*down+radius*shell*normal',
    'A*c*(1.+(1.-v)*a*(third+a*(fifth+a*seventh)))'])assert(src.includes(formula),formula)
assert.equal(src.match(/rv_pendulum_pair\(tick[-,]/g).length,4)
for(const p of Object.values(pendulumPresets)){
  assert.equal(p.name,pendulums.name)
  for(const key of Object.keys(p.set))assert(Object.hasOwn(base,key))
}
for(const invalid of [null,[],{radius:NaN},{sweep:'p'},{width:Infinity},{span:null},{lanes:[4]}])
  assert.throws(()=>pendulumBounds(invalid))
assert.equal(pendulumDelay({lanes:1,sweep:-2}),0)
assert.equal(pendulumDelay({lanes:2,mirror:1}),0)
assert.equal(pendulumDelay({lanes:1.999999999,mirror:0,sweep:2}),2)
assert.equal(pendulumDelay({lanes:2,mirror:.499999999}),0)
assert.equal(pendulumDelay({sweep:-7}),2)
assert.equal(pendulumBounds({lanes:1,width:160,radius:100}).lanes[0].radius,100)

// Support of the entire swept volume along a frustum normal. Each arc
// peaks at one endpoint or where its radius is parallel to the normal.
// The axle includes the bearings. The wires lie inside the convex hull.
function support(rig,x,y,z){
  const yz=hypot(y,z),norm=hypot(x,y,z),hub=rig.lanes[0]
  let bound=abs(x)*rig.max[0]+y*hub.pivot[1]+yz*.362*hub.radius
  for(const {length:L,pivot,radius,excursion:q} of rig.lanes){
    const drop=sqrt(L*L-q*q)
    const peak=-y*q>=abs(z)*drop?yz*L:abs(z)*q-y*drop
    bound=max(bound,x*pivot[0]+y*pivot[1]+norm*radius+peak)
  }
  return bound
}
const rigs=Object.values(pendulumPresets).map(p=>pendulumBounds(p.set))
let frames=0
function checkFrame({turn,tilt,lens,distance,x=0,y=0,z=0,roll=0},offset){
  // 54 pixels of geometric clearance on every side of a 1080 square.
  const a=turn*PI/180,t=tilt*PI/180
  const dx=sin(a)*cos(t),dy=sin(t),dz=cos(a)*cos(t)
  assert.equal(roll,0)
  for(const rig of rigs){
    for(const k of [-lens/486,lens/486]){
      for(const [u,v,w] of [[dx+k*cos(a),dy,dz-k*sin(a)],
        [dx-k*sin(a)*sin(t),dy+k*cos(t),dz-k*cos(a)*sin(t)]]){
        const required=support(rig,u,v,w)-x*u-y*v+(offset-z)*w
        assert(required<distance,'camera '+turn+' at '+distance+' needs '+required)
      }
    }
    frames++
  }
}
checkFrame(pendulums.camera,0)
if(!process.argv.includes('--transport-only')){
  const choices=[{camera:'locked'},{varyPose:true},{camera:'guided'},{brief:'dolly in'},
    {brief:'dolly out'},{brief:'camera orbit'},{brief:'truck left'},{brief:'truck right'}]
  for(const choice of choices)for(const seed of [0,2,7,8,51])for(const seconds of [2,10]){
    const shot=effectCamera('pendulums',seed,{...choice,seconds})
    const {camera}=directAct({camera:particleCamera(shot.camera,shot.motion)},shot)
    const vars=Object.entries(camera).filter(([,v])=>typeof v==='string').map(([k,v])=>[k,fn(v,['p'])])
    for(let i=0;i<=(vars.length?30:0);i++){
      const pose={...camera}
      for(const [k,evaluate] of vars)pose[k]=evaluate(i/30)
      checkFrame(pose,0)
      checkFrame(pose,-390)
    }
  }
}

// Independently integrate an ideal point mass from rest at the release
// angle. Use g/L = 1. Energy gives the quarter period after substituting
// sin(theta/2)=sin(A/2)sin(u), without a singularity at the turn.
function angle(A,turns){
  const c=cos(2*PI*turns),v=c*c,a=A*A
  const seventh=593/5160960+v*(-37/344064+v/28672)
  return A*c*(1+(1-v)*a*(1/48+a*(23/15360-v/1280+a*seventh)))
}
let maxError=0,energyError=0,positions=0
for(const degrees of [0,.001,4,12,20,26,30,36]){
  const A=degrees*PI/180,N=4096,k=sin(A/2)
  let period=0
  for(let i=0;i<N;i++)period+=2*PI/N/sqrt(1-(k*sin((i+.5)*PI/(2*N)))**2)
  const dt=period/N
  let theta=A,velocity=0
  for(let i=0;i<=N;i++){
    const u=i/N,q=angle(A,u),du=1e-6
    const speed=(angle(A,u+du)-angle(A,u-du))/(2*du*period)
    energyError=max(energyError,abs(.5*speed*speed-cos(q)+cos(A)))
    maxError=max(maxError,abs(theta-q))
    assert(abs(q)<=A+1e-12)
    if(i===N)close(theta,A,1e-11)
    const a=-sin(theta),v=velocity+.5*dt*a,b=-sin(theta+.5*dt*velocity)
    const w=velocity+.5*dt*b,c=-sin(theta+.5*dt*v)
    const z=velocity+dt*c,d=-sin(theta+dt*w)
    theta+=dt*(velocity+2*v+2*w+z)/6
    velocity+=dt*(a+2*b+2*c+d)/6
    positions++
  }
}
assert(maxError<1e-7,maxError)
assert(energyError<3e-7,energyError)

// The two off-axis wires end inside the bob. Their lengths, the arm,
// the axle and inter-lane clearances stay fixed at every excursion.
const layouts=Object.values(pendulumPresets).map(p=>p.set)
for(const lanes of [1,2,6,17])for(const mirror of [0,1])for(const span of [240,3000])
  layouts.push({lanes,mirror,span,width:160,angle:36,radius:140,wire:12,
    pulse:2,cycles:7,sweep:-2,pivotY:-4000})
let probes=0,wireError=0
for(const setting of layouts){
  const S={...base,...setting},B=pendulumBounds(setting)
  close(B.maxDelay,pendulumDelay(setting))
  const inside=p=>{
    for(let i=0;i<3;i++)assert(p[i]>=B.min[i]-1e-8&&p[i]<=B.max[i]+1e-8)
    assert(hypot(...p.map((x,i)=>x-B.center[i]))<=B.radius+1e-8)
    probes++
  }
  const rank=i=>S.mirror?floor(abs(i-(S.lanes-1)/2)):i
  for(const [j,lane] of B.lanes.entries()){
    const {pivot:[x,y,z],length:L,cycles,frequency,radius:r,wire,start}=lane
    close(y,S.pivotY)
    close(z,0)
    close(frequency*S.period,S.cycles+(S.unison?0:rank(j)))
    close(cycles*cycles*L,S.span*S.cycles**2,1e-8)
    close(start,rank(S.lanes-1)?abs(S.sweep)*(S.sweep<0?1-rank(j)/rank(S.lanes-1):rank(j)/rank(S.lanes-1)):0)
    assert(start>=0&&start<=B.maxDelay)
    if(j)assert(x-B.lanes[j-1].pivot[0]>2*r)
    if(S.mirror)close(L,B.lanes[S.lanes-1-j].length)
    assert(r<=.17*L+1e-12&&wire<=.09*r+1e-12)
    for(const sign of [-1,1]){
      inside([x+sign*1.16*r,y+.14*r,0])
      inside([x+sign*.88*r,y+.362*r,0])
    }
    for(const drive of [0,.5,1]){
      const A=S.angle*PI/180*(S.idle+(1-S.idle)*S.pulse*.5*drive)
      close(angle(A,S.period*frequency+S.phase),angle(A,S.phase))
      for(let i=0;i<=32;i++){
        const q=angle(A,i/32),c=cos(q),s=sin(q)
        const bob=[x,y-L*c,L*s]
        close(hypot(bob[1]-y,bob[2]),L)
        for(const sign of [-1,1]){
          const run=L-.93*r
          const anchor=[x+sign*.70*r,y,0],foot=[x+sign*.18*r,y-run*c,run*s]
          const cable=hypot(...foot.map((v,k)=>v-anchor[k]))
          wireError=max(wireError,abs(cable-hypot(.52*r,run)))
          // Even the outermost boundary of the wire stays inside the bob.
          const lateral=.18*r+wire*run/cable
          const axial=.93*r+wire*.52*r/cable
          assert(hypot(lateral,axial,wire)<r)
          for(let k=0;k<3;k++){
            inside(bob.map((v,d)=>v+(d===k?sign*r:0)))
            for(const p of [anchor,foot])inside(p.map((v,d)=>v+(d===k?sign*wire:0)))
          }
        }
      }
    }
  }
}
assert(wireError<1e-9)

// Reconstruct from four pairs of linear reads. Compare against direct
// convolution at every fractional tick, including the first sample.
function tap(t){
  const d=abs(t*.5-2)
  return d>=2?0:d>1?(2-d)**3/12:(4-6*d*d+3*d*d*d)/12
}
function drive(t,read){
  const tick=floor(t),u=t-tick
  let result=0
  for(let lag=0;lag<8;lag+=2){
    const a=tap(lag+u),b=tap(lag+1+u),n=tick-lag
    if(n===0)result+=a*read(0)
    else if(n>0)result+=(a+b)*read(n-1+a/(a+b))
  }
  return result
}
let samples=0
for(const strike of [0,1,7,90]){
  for(let i=-128;i<=1152;i++){
    const t=strike+i/128
    const actual=drive(t,v=>{
      assert(v>=0&&Math.ceil(v)<=floor(t))
      return max(0,1-abs(v-strike))
    })
    close(actual,tap(t-strike))
    if(t<=strike||t>=strike+8)close(actual,0)
    if(t>=8)close(drive(t,()=>1),1)
    samples++
  }
}
for(const rate of [.1,.32,1]){
  const clock=motionClock({from:0,seconds:6,cue:2.47,rate})
  for(const {start} of pendulumBounds({sweep:-1.6}).lanes)for(let i=0;i<121;i++){
    const t=i/20,source=clock.songTime(t,start)
    assert(source<=t)
    close(clock.absolute(t)-clock.absolute(source),start,1e-8)
    samples++
  }
}
console.log('Pendulum CPU OK',{positions,maxError,energyError,probes,wireError,samples,frames})

if(!process.argv.includes('--transport-only')){
  assert.equal(library.pendulums,pendulums)
  const observed=new Set()
  const plan=extra=>openStage({size:[320,400],duration:6,fps:30,hold:0,acts:[
    {world:'pendulums',slowMotion:{at:.48}},
    {from:2,travel:{cut:true},world:'pendulums',set:extra,camera:{tilt:21}}
  ]},{},{plan:true})
  try{
    library.pendulums={...pendulums,sheet(rows,set,{T,A,P}){
      for(const [i,key] of keys.entries())assert.equal(rows[P+4+(i>>2)][i&3],set[key])
      close(set.clock,A.slowMotion?A.slowMotion.absolute(T):T)
      observed.add(A.from)
    }}
    const {acts}=await plan({})
    assert.equal(acts[0].layers[0].rawScoreTime,undefined)
    assert.equal(acts[1].scoreHistory.rows.length,1)
    assert.equal((await plan({sweep:-.32})).acts[1].scoreHistory,undefined)
    assert.deepEqual(observed,new Set([0,2]))
  }finally{library.pendulums=pendulums}
  console.log('Pendulum stage planner OK')
}
