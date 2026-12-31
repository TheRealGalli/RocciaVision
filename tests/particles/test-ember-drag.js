// CPU only. Exercise the real world selection and parameter rows before
// checking the inertial transport against an independent analytic reference.
import assert from 'node:assert/strict'
import flame from '../../engine/core/worlds/flame.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

const {abs,exp,expm1,floor,fround:f,max}=Math
const near=(x,y,tol=1e-10)=>assert(abs(x-y)<=tol,x+' vs '+y)
const controls=Object.keys(flame.set)
assert.equal(library.flame,flame)
assert.equal(flame.set.emberDrag[0],0)
assert.equal(controls.indexOf('emberDrag'),24)
assert.equal(flame.set.sparksOnly[0],0)
assert.equal(controls.indexOf('sparksOnly'),25)
assert(controls.length<=56&&controls.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.deepEqual(new Set([...flame.wgsl.matchAll(/\$(\w+)/g)].map(m=>m[1])),new Set(controls))
const guard='    if($sparksOnly>=.5 && h(id,910u)>=.018){return o;}\n'
for(const ringRadius of [0,315]){
  const plain=flame.shaderFor([{ringRadius}])
  assert.equal(plain,flame.shaderFor([{ringRadius,emberDrag:0}]))
  assert.doesNotMatch(plain,/flame_ember|emberDrag/)
  const enabled=flame.shaderFor([{ringRadius,emberDrag:.28}])
  assert.equal(enabled,flame.shaderFor([{ringRadius},{ringRadius,emberDrag:'p'}]))
  assert.match(enabled,/floor\(\$phase\/span\+h\(j,914u\)-trail\*\.045\)/)
  assert.match(enabled,/let elapsed=age\+\.045\*trail\*span;/)
  assert.match(enabled,ringRadius?/flame_wave\(P,turn,radius,birth,elapsed\)/:
    /rv_flame_time\(P,tt-elapsed,elapsed,0\.\)/)
  // The branch for an unmodified layer is preserved in a shared program.
  const start=enabled.indexOf(plain.slice(0,40))
  assert(start>0)
  assert.equal(enabled.slice(start).replace(/      if\(\$emberDrag>0\.\)\{[^}]+\}\n/,''),plain)
  // The early exit is the exact complement of the existing spark IDs.
  // It cannot reassign any flame or smoke particles to a brighter trail.
  for(const [emberDrag,code] of [[0,plain],[.28,enabled]]){
    const set={ringRadius,emberDrag}
    assert.equal(flame.shaderFor([{...set,sparksOnly:0}]),code)
    assert(!code.includes('$sparksOnly'))
    const only=flame.shaderFor([{...set,sparksOnly:1}])
    assert.equal(only,flame.shaderFor([set,{...set,sparksOnly:'p'}]))
    assert(only.includes(guard))
    assert(only.indexOf(guard)<only.indexOf('h(id,910u)<.018'))
    assert.equal(only.replace(guard,''),code)
  }
}
assert.equal(flame.wgsl.split(guard).length,3)
assert.equal((flame.wgsl.match(/if\(\$emberDrag>0\.\)/g)||[]).length,2)
assert.equal(flame.shaderFor([{emberDrag:.28},{ringRadius:315}]),flame.wgsl)

// Inverse age, drag and visibility share a row with separate components.
const seen=new Set()
let ramp
try{
  library.flame={...flame,sheet(rows,set,{A,T,P}){
    if(A.i)return
    const slot=(P-34)/10,rate=slot+1
    assert.deepEqual(rows[P+82],[0,0,0,0])
    assert.equal(set.emberDrag,[0,.28,.54][slot])
    near(set.sparksOnly,[0,1,T/6][slot])
    assert.deepEqual(rows[P+90],[rate,set.emberDrag,set.sparksOnly,0])
    assert.deepEqual(rows[P+91],A.slowMotion.uniform)
    near(set.phase,A.slowMotion.absolute(T)*rate)
    seen.add(slot)
  }}
  const world=[0,.28,.54].map((emberDrag,i)=>({name:'flame',
    set:{emberDrag,sparksOnly:[0,1,'p'][i],ringRadius:i===1?150:0,phase:{speed:i+1}}}))
  const {acts}=await openStage({size:[320,400],duration:11,fps:30,hold:0,
    music:{timing:{hits:{kick:[1,3.2,4.4,6]}}},
    acts:[{world,slowMotion:{at:.5}},{from:6,world,travel:{cut:true}}]},{},{plan:true})
  assert.deepEqual(seen,new Set([0,1,2]))
  assert(acts.every(a=>!a.scoreHistory))
  ramp=acts[0].slowMotion
}finally{library.flame=flame}

// Check the complete sheet after both receiver matrices have been written.
// Both orders and both sides of the dissolve must preserve the pose and
// the animated drag, with the same phase rate before and after the cut.
const records=[]
const receiver=x=>({name:'model',set:{scene:'synthetic',count:100,spin:0,dust:0,x,
  heat:.6,frost:1,heatSource:{flame:true,phaseChange:true,clock:'sequence'}}})
const fire={name:'flame',set:{emberDrag:'.2+.03*T',phase:{speed:1.75}}}
for(const sparksOnly of [1,'p'])for(const ringRadius of [0,200]){
  const solo={name:'flame',set:{sparksOnly,ringRadius}}
  await assert.rejects(openStage({duration:6,acts:[
    {world:[receiver(0),{name:'flame',set:{ringRadius}}]},
    {world:[receiver(0),solo],from:3}
  ]},{},{plan:true}),/heatSource\.flame.*sparksOnly/)
}
try{
  library.flame={...flame,sheet(rows,set,{A,T,P}){
    records.push({rows,A,T,P,value:set.emberDrag})
  }}
  for(const slot of [0,1,2]){
    const world=[receiver(-220),receiver(220)]
    world.splice(slot,0,fire)
    const {acts}=await openStage({duration:6,acts:[
      {world,slowMotion:{at:.5}},{world,from:3,travel:{seconds:.4},slowMotion:{at:.5}}
    ]},{},{plan:true})
    assert(acts[1].heatJoin)
    assert(acts.every(a=>!a.scoreHistory))
    for(const {rows,A,T,P,value} of records.splice(0)){
      near(value,.2+.03*T)
      assert.deepEqual(rows[P+90],[1.75,value,0,0])
      assert.deepEqual(rows[P+91],A.slowMotion.uniform)
      for(const {flameHeat:h} of A.layers.filter(l=>l.flameHeat)){
        const base=P+82+h.index*3
        assert.deepEqual(rows.slice(base,base+3),h.matrix)
        assert.deepEqual(rows.slice(P+88,P+90),h.shape)
      }
      seen.add(P)
    }
  }
  for(const p of [34,44,54,64,74,84])assert(seen.has(p))
  const live={name:'flame',set:{emberDrag:'.2+.03*T',sparksOnly:'T/6'}}
  await openStage({duration:6,acts:[{world:[live]}]},{},{plan:true,live:true})
  assert(records.length>=3)
  for(const {rows,T,P,value} of records){
    near(value,.2+.03*T)
    near(rows[P+90][2],T/6)
    assert.deepEqual(rows[P+90],[0,value,T/6,0])
    assert.deepEqual(rows[P+91],[0,0,0,0])
  }
}finally{library.flame=flame}

// A sample trailing the head by delta must read exactly the same launch
// as the head at phase time t-delta, even if a newer launch is visible.
let shared=0
for(let i=0;i<117;i++)for(const t of [-1.25,0,.543,2.4,8.52])for(let k=0;k<8;k++){
  const span=1.65*(.48+.38*i/116),offset=i*.61803398875%1,lag=.045*k/7
  const at=t/span+offset-lag,u=at-floor(at),elapsed=(u+lag)*span
  const head=(t-span*lag)/span+offset
  assert.equal(floor(head),floor(at))
  near(t-elapsed,t-span*lag-(head-floor(head))*span)
  const birth=2.31+i/100,rate=1+i%3
  const T=ramp.inverse(ramp.absolute(birth)+elapsed/rate)
  near(ramp.songTime(T,elapsed/rate)-.135,birth-.135)
  shared++
}

// The response to a constant air velocity is u - tau*(1-exp(-u/tau)).
// Subtraction loses precision close to launch, especially in the gravity
// term. Compare the single-precision approximation to exact exponentials.
const lag=(x,d)=>x<.12?f(x*f(.5-f(x*f(f(1/6)-f(x*f(f(1/24)-f(x/120))))))):f(1-f(f(1-d)/x))
let samples=0,error=0
for(const tau of [.02*.62/6.88,.01,.05,.22,.33,.72,1.3,4,10,3*1.38/.096])
for(const cooling of [.6,.93,1,1.18,1.60])
for(let i=0;i<=300;i++){
  const u=(i/300)**2,q=2.3/cooling
  const glide=-tau*expm1(-u/tau),drift=u-glide
  const drive=q/(q-1)*(-q*tau*expm1(-u/(q*tau))-glide)
  const x=f(f(u)/f(tau)),z=f(x/f(q)),temp=f(exp(-z))
  const d=f(f(u)*lag(x,f(exp(-x))))
  const b=f(f(f(q)/f(f(q)-1))*f(d-f(f(u)*lag(z,temp))))
  const v=f(f(u)-d)
  assert(temp>=0&&temp<=1&&b>=0&&b<=d+1e-6&&d>=0&&v>=0)
  near(v,glide,1e-6)
  near(d,drift,1e-6)
  near(b,drive,1e-6)
  near(temp,exp(-u/(q*tau)),1e-6)
  const dy=2.63*(v-glide)+2.53*(b-drive)-3.34*tau*(d-drift)
  error=max(error,abs(dy))
  samples++
}
assert(error<3e-6)
console.log('ember transport OK',samples,'responses,',shared,'launches, normalized vertical error',error)
