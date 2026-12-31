// Fixed labels and analytic square-plate modes. All checks use the CPU.
import assert from 'node:assert/strict'
import nodalPlate,{plateEnvelope} from '../../engine/core/worlds/chladni.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {motionClock} from '../../engine/core/world-time.js'
import {worldMotion} from '../../engine/core/world-motion.js'
import {openStage} from '../../engine/core/stage.js'

const {PI,abs,sin,cos,min,max,hypot,sqrt,floor,ceil,acos,fround}=Math
const close=(a,b,tol=1e-10)=>assert(abs(a-b)<=tol,a+' vs '+b)
const defaults=Object.fromEntries(Object.entries(nodalPlate.set).map(([k,[v]])=>[k,v]))
const controls=Object.keys(defaults)
assert.equal(nodalPlate.name,'nodalPlate')
assert(controls.length<=24&&controls.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.deepEqual(new Set([...nodalPlate.wgsl.matchAll(/\$(\w+)/g)].map(m=>m[1])),new Set(controls))
assert.doesNotMatch(nodalPlate.wgsl,/\b(?:for|loop|while|tt)\b/)
assert.match(nodalPlate.wgsl,/rv_score_time\(P,time-delay,delay\)/)
assert.match(nodalPlate.wgsl,/musica\(emitted-1\.\/60\./)
assert.equal(defaults.clock,'T')
assert.deepEqual(plateEnvelope().min,[-453,-12,-453])
assert.equal(plateEnvelope({tiles:8,side:120,band:24}).band,1.2)
assert.equal(plateEnvelope({start:-4,duration:.5}).end,-3.5)
assert.equal(plateEnvelope({echo:3}).maxDelay,3.35)
assert.throws(()=>plateEnvelope({tiles:'2+kick'}),/fixed number/)
assert.throws(()=>plateEnvelope({hop:NaN}),/fixed number/)
assert.throws(()=>plateEnvelope(null),/settings/)

// Use the full unfactored mode, including parity changes between cells.
const mode=(u,v,t,n,s)=>{
  const x=PI*t*u,z=PI*t*v
  return .5*(sin(x)*sin(n*z)+s*sin(n*x)*sin(z))
}
function target(u,v,t,n,s,f=x=>x){
  const i=min(t-1,floor(t*u)),j=min(t-1,floor(t*v))
  const x=f(t*u-i),z=f(t*v-j)
  const c=f(cos(f(PI*x))),d=f(cos(f(PI*z)))
  const A=f(c*c),B=f(d*d),hi=max(A,B),lo=min(A,B)
  const sign=n===2&&((i+j)&1)?-s:s
  const edge=n===2?f(2*hi+f(sign*c*d))>=1:f(f(3*hi)+sign*lo)>=2.25+.25*sign
  let a,b
  if(edge){
    a=A>B?+(x>=.5):x
    b=A>B?z:+(z>=.5)
  }else if(n===2||s<0){
    const flip=n===2?sign>0:(x-.5)*(z-.5)<0
    a=f(.5*(x+(flip?1-z:z)))
    b=flip?f(1-a):a
  }else if(hi+lo<1e-12){
    a=.25;b=.5
  }else{
    const r=f(sqrt(.5/f(hi+lo)))
    a=f(acos(f(r*c))/PI);b=f(acos(f(r*d))/PI)
  }
  return [f(f(i+a)/t),f(f(j+b)/t),edge]
}

// Include corners, cell centres, grazing contacts and symmetry axes.
// A projection with the correct endpoint but an uphill segment must fail.
let paths=0,steps=0,maxResidual=0,singleResidual=0,maxUphill=0
for(const t of [1,2,3,8])for(const n of [2,3])for(const s of [-1,1]){
  let edges=0
  for(let i=0;i<=48;i++)for(let j=0;j<=48;j++){
    const u=i/48,v=j/48
    const [a,b,edge]=target(u,v,t,n,s)
    assert(a>=0&&a<=1&&b>=0&&b<=1)
    assert(hypot(a-u,b-v)*t<=.36)
    edges+=+edge
    let previous=abs(mode(u,v,t,n,s))
    if(previous<1e-11)assert(hypot(a-u,b-v)<1e-10)
    for(let k=1;k<=12;k++){
      const q=abs(mode(u+(a-u)*k/12,v+(b-v)*k/12,t,n,s))
      maxUphill=max(maxUphill,q-previous)
      previous=q;steps++
    }
    const [x,z]=target(u,v,t,n,s,fround)
    singleResidual=max(singleResidual,abs(mode(x,z,t,n,s)))
    maxResidual=max(maxResidual,previous)
    paths++
  }
  assert(edges>700&&edges<2150)
}
assert(maxUphill<1e-11&&maxResidual<1e-11&&singleResidual<1e-5)

const eased=u=>{
  const a=min(u,1-u),b=a*a*a*(10+a*(6*a-15))
  return u>.5?1-b:b
}
const clamp=v=>min(1,max(0,v))
const gate=v=>clamp(v)**2*(3-2*clamp(v))
const lerp=(a,b,t)=>a+(b-a)*t
const hash=(id,k)=>{
  let w=Math.imul(id,374761393)^Math.imul(k,668265263)
  w=Math.imul(w^(w>>>15),2246822519)
  w=Math.imul(w^(w>>>13),3266489917)
  return fround(((w^(w>>>16))>>>0)/4294967296)
}
function path(id,s){
  id^=Math.imul(s.seed,1664525)
  const h=k=>hash(id,k),u=h(1270),v=h(1271),bounds=plateEnvelope(s)
  const {tiles,side,band}=bounds,n=s.harmonic,sg=s.polarity
  const [a,b]=target(u,v,tiles,n,sg)
  const factor=max(0,1-band*h(1272)/max(1e-6,side*hypot(a-u,b-v)))
  const at=t=>[lerp(u,a,t*factor),lerp(v,b,t*factor)]
  const rho=min(1,Math.SQRT2*hypot(u-.5,v-.5))
  const start=s.start+s.duration*s.stagger*(.84*rho+.16*h(1273))
  const span=s.duration*(1-s.stagger),jumps=ceil(span/(.25+.1*h(1274))),dt=span/jumps
  const delay=rho*s.echo
  function pose(t,read=()=>0){
    const p=clamp((t-start)/span)
    const [x,z]=at(eased(p))
    let jump=0,wave=0,since=0
    if(p>0&&p<1){
      const j=floor(p*jumps),age=p*jumps-j
      since=delay+dt*age
      const pressure=s.pulse*clamp(read(t-since-1/60))
      const [x0,z0]=at(eased(j/jumps))
      const drive=abs(mode(x0,z0,tiles,n,sg))
      const air=sqrt(clamp(drive*(.54+.23*pressure)*(.72+.28*h(1275))))
      jump=s.hop*4*(dt/.35)**2*max(0,age*(air-age))
      wave=gate(9*p)*gate(9*(1-p))*min(.1*side/tiles,s.flex)*sin(2*PI*s.frequency*(t-s.start))*mode(x,z,tiles,n,sg)
    }
    const pile=.56*band*eased(p)*(1-h(1272)**2)*h(1276)
    return {xyz:[(x-.5)*side,s.floorY+wave+pile+jump,(z-.5)*side],jump,since}
  }
  return {u,v,a,b,delay,start,dt,pose,bounds}
}

let poses=0,peaks=0
for(const fixture of [{},{tiles:2,harmonic:3,polarity:-1,band:0},
  {tiles:4,harmonic:2,duration:.5,start:1,band:0},
  {tiles:8,side:120,floorY:151,band:24,flex:60,frequency:8,pulse:2,hop:240,echo:3,stagger:.65},
  {tiles:1,side:3600,floorY:-380,stagger:0,start:-5,echo:0,duration:90}]){
  const s={...defaults,...fixture}
  for(let i=0;i<384;i++){
    const {u,v,a,b,delay,start,dt,pose,bounds}=path(i,s)
    assert(dt<=.35)
    const {xyz:first}=pose(s.start-1),{xyz:last}=pose(bounds.end+1)
    close(first[0],(u-.5)*s.side)
    close(first[1],s.floorY)
    close(first[2],(v-.5)*s.side)
    const residual=hypot(last[0]-(a-.5)*s.side,last[2]-(b-.5)*s.side)
    assert(residual<=bounds.band+1e-10)
    assert.deepEqual(pose(bounds.end+5,()=>1).xyz,last)
    assert.deepEqual(pose(s.start,()=>1).xyz,first)
    const snapshots=[]
    for(let k=0;k<=32;k++){
      const t=s.start+s.duration*k/32
      const q=pose(t,()=>1)
      assert(q.jump>=0&&q.jump<=s.hop+1e-9)
      assert(q.since>=0&&q.since<=bounds.maxDelay+1e-8)
      for(let j=0;j<3;j++)assert(q.xyz[j]>=bounds.min[j]-1e-8&&q.xyz[j]<=bounds.max[j]+1e-8)
      snapshots.push([t,q.xyz]);poses++
    }
    for(const [t,pos] of snapshots.reverse())assert.deepEqual(pose(t,()=>1).xyz,pos)
    // An acceleration test within the first flight. A late attack cannot
    // change a velocity that was fixed at a previous takeoff.
    const early=t=>+(t>=start-delay-1/60-1e-7),late=t=>+(t>start-delay-1/60+1e-7)
    const samples=[.03,.06,.09].map(r=>pose(start+r*dt,early).jump)
    close(pose(start+.06*dt,late).jump,pose(start+.06*dt).jump)
    if(samples[2]>1e-7){
      close((samples[2]-2*samples[1]+samples[0])/(.03*dt)**2,-8*s.hop/.35**2,1e-4)
      assert(samples[1]>pose(start+.06*dt).jump)
      peaks++
    }
  }
}
assert(peaks>1100)

// Test delayed transport across the nonlinear clock at several rates.
// A sample at tick k can only enter after tick k, even without smoothing.
let probes=0
for(const rate of [.1,.32,1]){
  const slow=motionClock({from:0,seconds:6,cue:2.47,rate})
  for(const d of [0,.03,.35,.62,3.35])for(let i=0;i<360;i++){
    const t=i/60,source=slow.songTime(t,d)
    assert(source<=t)
    close(slow.absolute(t)-slow.absolute(source),d,1e-8)
    const later=(floor((source-1/60)*60)+1)/60
    assert(later<=source+1e-12)
    probes++
  }
}
for(const input of [null,worldMotion(['kick'])[0]]){
  const values=Array.from({length:120},(_,i)=>input?input(i,+(i===37)):+(i===37))
  const data=t=>{
    const a=60*(t-1/60),k=floor(a)
    return lerp(values[k]??0,values[k+1]??0,a-k)
  }
  for(let i=0;i<370;i++)assert.equal(data(i/600),0)
  assert(data((input?39:38)/60)>0)
}
console.log('Nodal plate CPU OK',{paths,steps,poses,maxResidual,singleResidual,maxUphill,peaks,probes})

if(!process.argv.includes('--transport-only')){
  assert.equal(library.nodalPlate,nodalPlate)
  assert.notEqual(library.chladni,nodalPlate)
  assert.equal(library.chladni.name,'chladni')
  const plan=set=>openStage({size:[288,320],fps:30,hold:0,duration:6,acts:[
    {world:'nodalPlate',slowMotion:{at:.85}},
    {world:'nodalPlate',set,from:3,travel:{cut:true}}
  ]},{},{plan:true})
  const {acts}=await plan({})
  assert.equal(acts[0].layers[0].timeKey,'clock')
  assert.equal(acts[0].layers[0].rawScoreTime,undefined)
  assert.equal(acts[1].scoreHistory.rows.length,1)
  assert.equal((await plan({tiles:4})).acts[1].scoreHistory,undefined)
  console.log('Nodal plate stage planner OK')
}
