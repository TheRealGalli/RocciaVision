import assert from 'node:assert/strict'
import strings,{stringsBounds,stringsDelay,stringPresets} from '../../engine/core/worlds/strings.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'
import {motionClock} from '../../engine/core/world-time.js'

const {abs,min,max,exp,cos,sin,PI,floor,hypot,fround}=Math
const close=(a,b,tol=1e-10)=>assert(abs(a-b)<=tol,a+' vs '+b)
const keys=Object.keys(strings.set)
const base=Object.fromEntries(keys.map(k=>[k,strings.set[k][0]]))
assert.deepEqual(new Set(strings.wgsl.match(/\$\w+/g).map(s=>s.slice(1))),new Set(keys))
assert(keys.length<=24&&keys.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.equal(base.clock,'T')
assert.equal(base.track,0)
const src=strings.wgsl.replace(/\s/g,'')
for(const part of ['rv_score_time(P,tt-delay,delay)','musica(emitted-1./60.,laneTrack)',
    'vec4f(reach,s+sourceAt,2.-s-sourceAt,2.-reach)','paths+vec4f(2.)',
    'select(first+second,0.,s==0.||s==1.)','tip*(wound+fibre)'])assert(src.includes(part),part)
assert.equal(src.match(/rv_string_trip\(P,/g).length,2)
assert.equal(src.match(/rv_string_score\(P,/g).length,4)
for(const preset of Object.values(stringPresets)){
  assert.equal(preset.name,strings.name)
  for(const key of Object.keys(preset.set))assert(Object.hasOwn(base,key))
}
for(const setting of [null,{slope:NaN},{weave:'p'},{speed:Infinity},{width:null},{lanes:[4]}])
  assert.throws(()=>stringsBounds(setting))
assert.equal(stringsBounds({lanes:1,span:840,sweep:2,speed:1680}).maxDelay,2)
assert.equal(stringsBounds({lanes:5,sweep:-1}).lanes[4].start,0)
assert.equal(stringsBounds({lanes:5,sweep:-1}).lanes[0].start,1)
assert.equal(stringsBounds({lanes:5,sweep:1}).lanes[4].start,1)
const single=stringsBounds(stringPresets.braidString.set)
assert.deepEqual(single.lanes[0].from,[0,-570,0])
assert.deepEqual(single.lanes[0].to,[0,570,0])

// An independent ray tracer that reverses direction and displacement
// at each endpoint. Keep both visits to a node when the sample is a pin.
function traced(s,pluck){
  const paths=[[abs(s-pluck),1]]
  for(const end of [0,1]){
    let pos=end,len=abs(end-pluck),sign=-1
    while(len<4){
      const at=len+abs(pos-s)
      if(at<=4)paths.push([at,sign])
      pos=1-pos;len++;sign=-sign
    }
  }
  return paths
}
function images(s,a){
  const d=abs(s-a)
  const first=[[d,1],[s+a,-1],[2-s-a,-1],[2-d,1]]
  return first.concat(first.map(([u,sign])=>[u+2,sign]))
}
const taper=d=>{const x=min(1,max(0,4-d));return x*x*(3-2*x)}
const response=(paths,loss,source)=>paths.reduce((sum,[d,sign])=>sum+source(d)*exp(-loss*d)*sign*taper(d),0)
const pulse=u=>u>0&&u<1?(4*u*(1-u))**3:0
let samples=0,nodeError=0
for(const a of [.08,.17,.34,.5,.71,.92])for(const loss of [.25,.78,3]){
  for(let n=0;n<=128;n++){
    const s=n/128,ray=traced(s,a),image=images(s,a)
    for(let i=0;i<97;i++){
      const time=i/22
      const source=d=>pulse((time-d)/.45)
      const r=response(ray,loss,source),w=response(image,loss,source)
      close(w,r)
      if(s===0||s===1)nodeError=max(nodeError,abs(w))
      if(time<=abs(s-a))assert.equal(w,0)
      assert(abs(w)<=(1+exp(-2*loss))**2+1e-10)
      samples++
    }
  }
}
assert(nodeError<1e-12)
// With an isolated short pluck the first reflection inverts the
// displacement. The second reflection restores its sign.
const excursions=images(.42,.27)
for(const [d,sign] of excursions){
  close(response(excursions,.9,u=>pulse((d+.01-u)/.02)),sign*exp(-.9*d)*taper(d))
}

// Validate pin geometry, the time bound, and the worst-case transverse
// tube, including the braid, across the three presets and extreme values.
let probes=0,delayError=0
const layouts=Object.values(stringPresets).map(p=>p.set)
for(const slope of [-.55,.55])for(const fan of [0,1])for(const span of [160,3200])
  layouts.push({lanes:24,width:2800,slope,fan,span,depth:1800,radius:20,weave:100,
    pulse:2,idle:1,damping:.25,sweep:2,speed:240,amplitude:360})
for(const setting of layouts){
  const S={...base,...setting}
  const bounds=stringsBounds(setting)
  close(bounds.maxDelay,stringsDelay(setting))
  for(const [j,lane] of bounds.lanes.entries()){
    const {from,to,length,start,travel,excursion}=lane
    const u=S.lanes===1?.5:j/(S.lanes-1)
    close(to[0],S.width*(u-.5))
    close(from[0],to[0]*(1-S.fan))
    close(from[1],-.5*S.span)
    close(to[1]-from[1],S.span*(1+S.slope*(2*u-1)))
    close(travel*S.speed,length)
    assert(start+4*travel<=bounds.maxDelay)
    const actual=fround(fround(start)+4*fround(fround(length)/fround(S.speed)))
    delayError=max(delayError,actual-bounds.maxDelay)
    const axis=to.map((v,k)=>(v-from[k])/length)
    const side=[axis[1],-axis[0],0].map(v=>v/hypot(axis[1],axis[0]))
    const front=[-side[1]*axis[2],side[0]*axis[2],side[1]*axis[0]-side[0]*axis[1]]
    const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0)
    close(dot(side,front),0)
    close(dot(axis,front),0)
    close(dot(axis,side),0)
    close(hypot(...front),1)
    const peg=min(.06*length,13+3*S.radius)
    for(const s of [0,.03,.37,.87,.96,1])for(let n=0;n<24;n++){
      const a=2*PI*n/24
      const radial=side.map((v,k)=>v*cos(a)+front[k]*sin(a))
      for(const pin of [true,false]){
        const v=pin?(s<.5?-peg/length:1+peg/length):s
        const reach=pin?.7*peg:excursion+S.radius+S.weave
        const point=from.map((x,k)=>x+v*length*axis[k]+reach*radial[k])
        for(let k=0;k<3;k++)assert(point[k]>=bounds.min[k]-1e-8&&point[k]<=bounds.max[k]+1e-8)
        assert(hypot(...point.map((x,k)=>x-bounds.center[k]))<=bounds.radius+1e-8)
        probes++
      }
    }
  }
}
assert(delayError<.001)

// A slow ramp moves wavefronts, never the driving event. No future 60 Hz
// sample contributes at any earlier score time, even at the near pin.
let clocks=0
for(const rate of [.1,.32,1]){
  const slow=motionClock({from:0,seconds:6,cue:2.47,rate})
  for(const line of stringsBounds().lanes)for(const [d] of images(.58,.34)){
    const delay=line.start+d*line.travel
    for(let i=0;i<240;i++){
      const t=i/40,source=slow.songTime(t,delay)
      assert(source<=t)
      close(slow.absolute(t)-slow.absolute(source),delay,1e-8)
      const later=(floor((source-1/60)*60)+1)/60
      assert(later<=source+1e-12)
      clocks++
    }
  }
}
console.log('Fixed-end strings CPU OK',{samples,nodeError,probes,delayError,clocks})

if(!process.argv.includes('--transport-only')){
  assert.equal(library.strings,strings)
  const observed=new Set()
  const plan=extra=>openStage({size:[320,400],duration:6,fps:30,hold:0,acts:[
    {world:'strings',slowMotion:{at:.48}},
    {from:2,travel:{cut:true},world:'strings',set:extra,camera:{tilt:21}}
  ]},{},{plan:true})
  try{
    library.strings={...strings,sheet(rows,set,{T,A,P}){
      for(const [i,key] of keys.entries())assert.equal(rows[P+4+(i>>2)][i&3],set[key])
      close(set.clock,A.slowMotion?A.slowMotion.absolute(T):T)
      observed.add(A.from)
    }}
    const {acts}=await plan({})
    assert.equal(acts[0].layers[0].rawScoreTime,undefined)
    assert.equal(acts[1].scoreHistory.rows.length,1)
    assert.equal((await plan({sweep:-.32})).acts[1].scoreHistory,undefined)
    assert.deepEqual(observed,new Set([0,2]))
  }finally{library.strings=strings}
  console.log('Fixed-end strings stage planner OK')
}
