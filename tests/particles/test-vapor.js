// CPU contracts for a finite radial heat pulse on a stationary wet model.
import assert from 'node:assert/strict'
import {compileHeatSource} from '../../engine/core/heat-source.js'
import {openStage} from '../../engine/core/stage.js'
import model from '../../engine/core/worlds/model.js'
import {vaporWGSL} from '../../engine/core/phase-change.js'

const radial={center:[-212,0,180],radius:398,speed:390,from:.25,rise:.36,
  hold:.55,cooldown:1.28,attenuation:.74,phaseChange:true}
const active={...radial,vapor:.18}
const sample={scene:'fixed',dust:0,spin:0,heat:1,wet:1,heatSource:active}
const f=Math.fround
for(let track=0;track<=4;track++){
 const unchanged=compileHeatSource({...radial,track})
 assert.deepEqual(unchanged,compileHeatSource({...radial,track,vapor:0}))
 for(const vapor of [0,.001,.18,.25]){
  const rows=compileHeatSource({...radial,track,vapor})
  const tag=f(rows[2][2])
  assert.equal((tag|0)&7,track)
  assert.equal(tag&8,8)
  assert(tag<16&&Math.abs(tag-Math.floor(tag)-vapor)<.000001)
  assert.deepEqual(rows.slice(0,2),unchanged.slice(0,2))
 }
}
for(const vapor of [-.01,.26,NaN,null,Infinity,true,{},'0.1'])
 assert.throws(()=>compileHeatSource({...radial,vapor}),/vapor/)
assert.throws(()=>compileHeatSource({vapor:.1}),/phaseChange/)
assert.throws(()=>compileHeatSource({phaseChange:true,flame:true,vapor:.1}),/vapor/)
assert.throws(()=>compileHeatSource(active,{wetSource:{}}),/wetSource/)
const shader=(...sources)=>model.shaderFor(sources.map(heatSource=>({heatSource})))
assert(!shader(radial).includes('rv_vapor('))
assert.equal(shader(radial),shader({...radial,vapor:0}))
for(const s of [shader(active),shader(radial,active,{flame:true,phaseChange:true}),model.wgsl,model.liveWithRain()]){
 assert(s.includes(vaporWGSL))
 assert(s.includes('rv_vapor(o,rvVapor,(k-f0-1u)/3u,C[k].xyz'))
 assert(s.includes('rvTransfer.y>0. && $wet>0.'))
 assert(s.includes('fract(u.b[heatRow+2u].z)>0.'))
 assert.equal(s.split('fn rv_vapor(').length,2)
}

async function check(patch={},extra=[]){
 const layer={name:'model',set:{...sample,...patch}}
 const d={size:[288,320],fps:30,hold:0,duration:6,acts:[{world:[layer,...extra]}]}
 return openStage(d,{device(){throw Error('CPU only')}},{plan:true})
}
const rain=coat=>[{name:'rain',set:{wind:0,windZ:0,relief:{coat}}}]
await check()
await check({wet:0})
await check({turn:30,tilt:80,roll:-5,size:450,spin:25},rain(false))
await assert.rejects(check({},rain(true)),/coat:false/)
for(const patch of [{spin:'t'},{dust:.2},{scatter:.2},{wetSource:{}},{firstPart:'p'},{assembly:{mode:'rise'}}])
 await assert.rejects(check(patch),/vapor/)
await assert.rejects(check({wet:'p'}),/phaseChange/)

// Independent scalar counterpart of the GPU inverse. Compare with
// the integral, including the narrow quartic tail near zero.
const F=t=>t**4*(2.5+t*(t-3))
function inverse(area){
 if(area<=0)return 0
 let x=f(Math.sqrt(f(Math.sqrt(f(.4*area)))))
 for(let i=0;i<3;i++){
   const a=f(2.5+f(x*f(x-3))),b=f(10+f(x*f(6*x-15)))
   x=f(Math.min(1,x+f((f(area/f(x*x*x))-f(x*a))/b)))
 }
 return x
}
for(let i=0;i<=8192;i++){
 const y=.5*(i/8192)**3
 assert(Math.abs(F(inverse(f(y)))-y)<.0000011)
}
function cooling(area,fall,total,cooldown){
 const tail=f(f(area-fall)/f(cooldown))
 if(tail>=.25)return f(1-inverse(f(f(total-area)/f(cooldown))))
 let x=tail
 for(let i=0;i<2;i++)x=f(x+f((tail-x+f(F(x)))/(1-f(ease(x)))))
 return x
}
for(const duration of [.04,.78,3.8,900,86400]){
 const fall=f(.8),total=f(fall+.5*duration)
 for(let i=1;i<=128;i++){
   const area=f(fall+Math.min(.5*duration,.65)*(i/128))
   const x=cooling(area,fall,total,duration)
   assert(Math.abs(fall+duration*(x-F(x))-area)<.000005)
 }
}
function h(i,k){
 let a=Math.imul(i,374761393)^Math.imul(k,668265263)
 a=Math.imul(a^(a>>>15),2246822519)
 a=Math.imul(a^(a>>>13),3266489917)
 return f(((a^(a>>>16))>>>0)/4294967296)
}
function fraction(i){
 const a=h(i,2581),b=h(i,2582),c=h(i,2583),d=h(i,2584),e=h(i,2585)
 const lo=Math.max(Math.min(a,b),Math.min(c,d))
 const hi=Math.min(Math.max(a,b),Math.max(c,d))
 return Math.min(Math.max(lo,hi),Math.max(Math.min(lo,hi),e))
}
function ease(t){
 const x=Math.min(1,Math.max(0,t))
 const v=Math.min(x,1-x),g=v**3*(10+v*(6*v-15))
 return x>.5?1-g:g
}
const n=65536,subsets=[0,0,0,0],bins=new Uint32Array(50)
function departure(i,wet,heat){
 const x=(i%256-127.5)*3.2,y=(i>>8)-127.5
 const d=Math.hypot(x-active.center[0],y)
 const drive=heat*ease((1-d/active.radius)/.12)*2**(-active.attenuation*d/active.radius)
 const {vapor,rise,hold,cooldown,from,speed}=active
 const dose=.47+.56*fraction(i)
 const peak=rise*.5,fall=peak+hold,total=fall+cooldown*.5
 if(h(i,2580)>=vapor*wet||dose>=.9999995*drive*total)return null
 const area=dose/drive
 const t=area<peak?rise*inverse(area/rise):area>fall?
   rise+hold+cooldown*cooling(area,fall,total,cooldown):peak+area
 const integral=rise*F(Math.min(1,t/rise))+Math.min(hold,Math.max(t-rise,0))+
   cooldown*(.5-F(1-Math.max(0,(t-rise-hold)/cooldown)))
 assert(Math.abs(dose-integral*drive)<.000003)
 assert(t>=.47)
 return from+d/speed+t
}
function state(u){
 if(u<=0||u>=1)return [0,1,0]
 const launch=ease(u/.15),recall=1-ease((u-.66)/.12)
 return [launch*recall*u*u/(.17+.83*u),1-launch+ease((u-.78)/.22),launch*(1-ease((u-.34)/.32))]
}
for(const u of [.66,.69,.74,.77])assert.deepEqual(state(u).slice(1),[0,0])
assert.deepEqual(state(.8).slice(0,1),[0])
let half=0
for(let i=0;i<n;i++){
 const v=fraction(i)
 bins[Math.min(49,Math.floor(v*50))]++
 const birth=departure(i,1,1)
 assert.equal(departure(i,0,1),null)
 assert.equal(departure(i,1,.31),null)
 if(departure(i,.5,1)!==null){half++;assert.notEqual(birth,null)}
 if(birth===null)continue
 subsets[(i>>6)%4]++
 const life=.84+.42*h(i,2586)
 assert.deepEqual(state((5-birth)/life),[0,1,0])
 assert.equal(departure(i,1,1),birth)
}
let running=0
for(let j=0;j<bins.length;j++){
 running+=bins[j]
 assert(Math.abs(running/n-ease((j+1)/50))<.009)
}
assert.deepEqual(subsets,[2967,2983,1972,0])
assert(half>3600&&half<4250)
console.log('Vapor: fixed receiver, causal dose, 65536 identities, dry and weak controls, complete return',subsets)
