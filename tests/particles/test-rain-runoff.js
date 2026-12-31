import assert from 'node:assert/strict'
import rain,{checkRunoff} from '../../engine/core/worlds/rain.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

const {abs,min,max,sqrt,hypot,floor,ceil}=Math
const close=(a,b,tol=1e-8)=>assert(abs(a-b)<tol,a+' vs '+b)
const keys=Object.keys(rain.set)
assert(keys.length<=44&&keys.every(k=>!Object.hasOwn(layerDefaults,k)))
const defaults=Object.fromEntries(keys.map(k=>[k,rain.set[k][0]]))
const base={roofY:490,roofRadius:540,roofDepth:520,runoff:900,
  speed:1100,gravity:1900,wind:85,windZ:-25}
const layer=(extra={},given={})=>({B:rain,set:{...defaults,...base,...extra},given})
assert.equal(defaults.runoff,0)
checkRunoff([layer()])
checkRunoff([layer({roofDepth:0})])
checkRunoff([layer({runoff:0,sphereRadius:88})])
for(const extra of [{runoff:-1},{runoff:119},{runoff:6001},{runoff:'kick'},{runoff:NaN},
  {roofRadius:0},{roofDepth:-1},{roofDepth:5000},{roofY:defaults.floorY},
  {roofY:defaults.floorY+defaults.height+.01},{sphereRadius:1},{wind:'kick'},{speed:'t'},
  {roofX:'T'},{height:Infinity},{drops:'5+p'}]){
  assert.throws(()=>checkRunoff([layer(extra)]),/rain.runoff/)
}
assert.throws(()=>checkRunoff([layer({},{relief:{}})]),/relief/)
assert.throws(()=>checkRunoff([layer(),{B:library.ripples,set:{rainLink:1}}]),/rainLink/)
const regular=rain.shaderFor([{roofRadius:60}])
assert.equal(regular,rain.shaderFor([{roofRadius:60,runoff:0}]))
assert.doesNotMatch(regular,/rain_runoff|\$runoff/)
const routed=rain.shaderFor([base])
assert.doesNotMatch(routed,/rain_sphere|rv_relief/)
assert.equal(rain.shaderFor([base,{sphereRadius:20},{relief:{}}]),rain.liveWithRain())
assert.deepEqual(new Set(rain.liveWithRain().match(/\$\w+/g).map(s=>s.slice(1))),new Set(keys))
for(const part of ['h(i,827u)<.24','turn=lane+lanes*floor((latest-lane)/lanes)',
    'q=xz*extent+cut*drift-roof.xz','if(!rain_under(q,halfSize))',
    'age-(release+fall)','rv_score_time(P,tt-touch,touch)','roof.y-.5*gravity*air*air']){
  assert(routed.includes(part),part)
}

// Analytic oracle. The hit of each primary parabola determines the
// attachment point. A second free fall starts at rest after the rim.
let samples=0,maxLanes=0
for(const shape of [[540,0],[540,520],[4500,1],[1,4500],[4500,4500]]){
 const [rx,rz]=shape
 for(const height of [50,6000])for(const fraction of [.001,1])
 for(const gravity of [100,8000])for(const speed of [26,5200])
 for(const flow of [120,6000])for(const mass of [0,1]){
  const h=fraction*height,wet=.36+.23*mass
  const end=sqrt(speed*speed+2*gravity*height)
  const flight=2*height/(end+speed),period=flight+wet
  const cut=-2*h/(end+sqrt(speed*speed+2*gravity*(height-h)))
  close(-cut*(end+.5*gravity*cut),h)
  const hold=.055+.1*(1-mass),fall=sqrt(2*h/gravity)
  close(.5*gravity*fall*fall,h)
  const lanes=max(1,ceil((hypot(rx,rz)/flow+hold+fall+wet)/period))
  maxLanes=max(lanes,maxLanes)
  for(const [a,b] of [[0,0],[0,1],[-1,0],[.8,.6],[-.2,.03]]){
   const x=rx*a,z=(rz||rx)*b
   const dirX=x||z?x:1,dirZ=x||z?z:0
   const hitX=abs(dirX/rx),hitZ=rz?abs(dirZ/rz):0
   const scale=rz?max(hitX,hitZ):hypot(dirX,dirZ)/rx
   const ex=dirX/scale,ez=dirZ/scale
   const nx=rz?+(hitX>=hitZ)*Math.sign(dirX):ex/rx
   const nz=rz?+(hitX<hitZ)*Math.sign(dirZ):ez/rx
   close(rz?max(abs(ex)/rx,abs(ez)/rz):hypot(ex,ez)/rx,1)
   const slide=hypot(ex-x,ez-z)/flow
   const impact=slide+hold+fall
   assert(impact+wet<=lanes*period+1e-10)
   // Even a direct headwind cannot push the departing bead back under
   // the disk or a rectangle, including a corner or a very thin plate.
   for(const direction of [-1,1]){
    const wx=direction*2688,wz=-wx
    const inward=min(0,nx*wx+nz*wz)
    const vx=(16+14*mass)*nx+.35*(wx-inward*nx)
    const vz=(16+14*mass)*nz+.35*(wz-inward*nz)
    assert(vx*nx+vz*nz>15.99)
    const u=ex+vx*.5*fall,v=ez+vz*.5*fall
    assert(rz?abs(u)>rx||abs(v)>rz:hypot(u,v)>rx)
    close(x-cut*wx+cut*wx,x)
    close(z-cut*wz+cut*wz,z)
   }
   for(const turn of [-59,0,139]){
    const lane=(turn%lanes+lanes)%lanes
    for(const age of [.001,slide+.01,impact-.001,impact+.001,impact+wet-.005]){
     const cycle=turn+(flight+cut+age)/period,now=floor(cycle)
     const elapsed=(cycle-now)*period-flight-cut
     const latest=now-+(elapsed<0)
     const chosen=lane+lanes*floor((latest-lane)/lanes)
     assert.equal(chosen,turn)
     close(elapsed+(now-chosen)*period,age)
     samples++
    }
   }
  }
 }
}
assert(maxLanes>100)

// Stage rows, shutter samples and slow time are shared with the primary
// flow. The musical delay at the floor is bounded by the short ring life.
const seen=new Set()
const plan=extra=>openStage({size:[320,400],duration:6,fps:30,hold:0,acts:[
  {from:0,world:'rain',set:base,slowMotion:{at:.48}},
  {from:2,travel:{cut:true},world:'rain',set:{...base,...extra},camera:{tilt:43}}
]}, {}, {plan:true})
try{
  library.rain={...rain,sheet(rows,set,{T,A,P}){
    for(const [i,key] of keys.entries()){
      const row=i<24?4+(i>>2):82+((i-24)>>2)
      assert.equal(rows[P+row][i&3],set[key])
    }
    close(set.clock,A.slowMotion?A.slowMotion.absolute(T):T)
    seen.add(A.from)
  }}
  assert((await plan()).acts[1].scoreHistory)
  assert(!(await plan({runoff:600})).acts[1].scoreHistory)
  assert.deepEqual(seen,new Set([0,2]))
  await assert.rejects(plan({sphereRadius:1}),/rain.runoff/)
  await assert.rejects(plan({roofRadius:0}),/rain.runoff/)
  await assert.rejects(plan({runoff:'t'}),/rain.runoff/)
}finally{library.rain=rain}
console.log('Rain runoff: roof, edge, free fall and',samples,'event times through',maxLanes,'lanes OK')
