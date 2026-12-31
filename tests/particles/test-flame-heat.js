import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {thermalPointWarnings} from '../../engine/thermal-continuity.js'
import {compileFlameHeat,linkFlameHeat,linkFlameSequences,flameTimeline,writeFlameHeat,flameHeatWGSL,flameHeatState} from '../../engine/core/flame-heat.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {motionRows,writeMaterialRows} from '../../engine/core/particle-motion.js'
import {openStage} from '../../engine/core/stage.js'
import {NR} from '../../engine/core/gpu.js'

const {exp,expm1,abs,sin,cos,PI,max,min,hypot,floor}=Math
const close=(v,expected,tol=2e-7)=>assert.ok(abs(v-expected)<=tol,[v,expected,tol].join(' '))
const total=(s,index=0)=>s.slice(index,index+4).reduce((a,b)=>a+b,0)
const driver=(fps,i)=>t=>{
  const x=t*fps
  return +(floor(x+4*Number.EPSILON*max(1,x))===i)
}
const frames=[12,15,23.976,24,25,29.97,30,50,59.94,60]
let pulses=0,comparisons=0
for(const fps of frames)for(const tau of [.04,.36,3.8,30]){
  const start=1.327
  for(const f of [0,.07,.25,.49,.5,.75,1,1.2]){
    const curve=flameTimeline(start,fps,tau,f)
    const sampled=flameTimeline(start,fps,tau,()=>f)
    for(const t of [3.51,0,1e-7,.026,.13,.485,1.92,16.5,4.234]){
      const target=min(1,f),heat=-target*expm1(-t/tau)
      const s=curve(start+t),q=sampled(start+t)
      close(total(s),heat,1e-12)
      close(total(s,4),target*t-tau*heat,2e-12)
      for(let j=0;j<8;j++)close(q[j],s[j],5e-7)
      comparisons++
    }
  }
  for(const i of [1,17,51,224,4097]){
    const t0=i/fps,t1=(i+1)/fps
    const curve=flameTimeline(max(0,t0-.321),fps,tau,driver(fps,i))
    for(const t of [t0,t1,t0+.3/fps,t0-.1,t1+.3,t1+3]){
      const on=max(0,min(t,t1)-t0),tail=max(0,t-t1)
      const expected=-expm1(-on/tau)*exp(-tail/tau)
      const s=curve(t)
      close(total(s),expected,2e-12)
      close(total(s,4)+total(s)*tau,on,2e-12)
      pulses++
    }
  }
}

function layer(name,set={},com={},given={}){
 const B=library[name]
 const defaults=Object.fromEntries(Object.entries(B.set).map(([k,[v]])=>[k,v]))
 return {B,set:{...defaults,...set},com:{...layerDefaults,...com},given}
}
const model=(com={},controls={},options={})=>{
 const heatSource=compileFlameHeat({flame:true,...options},controls)
 return {...layer('model',{dust:0,spin:0,...controls},com),heatSource}
}
const bed=(x=0,set={},com={})=>layer('flame',{floorY:0,width:440,height:600,wind:0,...set},{x,...com})
const doc=layers=>({layers,from:10,a0:9.75,w:'test.'})
const at=(layers,t=12,side=34)=>{
 const A=doc(layers)
 const p=Array.from({length:motionRows(32,9)},()=>[0,0,0,0])
 for(let i=0;i<layers.length;i++){
   const l=layers[i]
   if(!l.flameHeat)continue
   const rows=writeFlameHeat(l.flameHeat,p,side,A,t,30,(value,act,absolute,key,early,stamp)=>{
     assert.equal(act,A)
     assert.equal(value,'synthetic')
     assert.equal(key,'test.set.intensity')
     assert.equal(early,false)
     assert.equal(stamp,null)
     return +(absolute>=10&&absolute<11)
   })
   writeMaterialRows(p,side+10*i,null,null,0,rows,true)
 }
 return p
}
const row=(p,P)=>NR+3+(1+(P-34)/10)*((p.length-NR-6)/6)
const matPoint=(m,[x,y,z])=>m.map(([a,b,c,t])=>a*x+b*y+c*z+t)
const unit=v=>max(0,min(1,v))
const sm=v=>{const t=unit(v);return t*t*(3-2*t)}
function exposure(p,P,rest){
 const base=row(p,P)
 const [matrix,shape]=p[base+2]
 const [x,y,z]=matPoint(p.slice(matrix,matrix+3),rest)
 const [radius,height,wx,wz]=p[shape]
 const [life,rate,bend,ring]=p[shape+1]
 if(y<=-.045*height||y>=1.72*height)return [0,0]
 const w=[.25,.5,.75,1].map(f=>{
   const rise=max(0,y)/(height*(.44+.56*f))
   const age=unit(rise/1.72)*life
   const drag=.19*life
   const drift=age+drag*expm1(-age/drag)
   const pinch=sm(.87*rise)
   const edge=radius*(1-.79*pinch)+bend*sm(1.38*rise)
   const d=hypot(x-wx*drift,z-wz*drift)-ring*(1-.17*pinch)
   const overlap=1-sm(d*d/(edge*edge))
   const buoyancy=1-sm((rise*rate/(.88+.12*f)-.1)/1.06)
   return overlap*buoyancy*sm(1+y/(.045*height))*(1-sm((rise-1.44)/.28))
 })
 return [0,1].map(k=>p[base+k].reduce((a,v,i)=>a+v*w[i],0))
}
const pair=[model({x:-260},{},{phaseChange:true}),bed(-260,{intensity:'synthetic'}),model({x:260},{},{inertia:.12})]
linkFlameHeat(pair)
for(const side of [34,64]){
 const p=at(pair,11,side)
 const data=row(p,side),other=row(p,side+20)
 assert.equal(p[data+2][2],24)
 assert.equal(p[other+2][2],16)
 assert.notEqual(p[data+2][0],p[other+2][0])
 assert.equal(p[data+2][1],p[other+2][1])
 assert.equal(p[side+10+90][0],0)
 assert.equal(p[side+10+91][0],0)
 const left=exposure(p,side,[0,0,0])
 const right=exposure(p,side+20,[0,0,0])
 close(left[0],1-exp(-1/.36))
 close(left[1],1-.36*left[0])
 assert.deepEqual(right,[0,0])
 const shifted=exposure(p,side+20,[-520,0,0])
 close(shifted[0],1-exp(-1/.12))
 close(shifted[1],1-.12*shifted[0])
 assert.deepEqual(at(pair,11,side),p)
 assert.deepEqual(exposure(at(pair,10,side),side,[0,0,0]),[0,0])
 assert(exposure(at(pair,11.36,side),side,[0,0,0])[0]<left[0])
 assert(exposure(at(pair,11.36,side),side,[0,0,0])[1]>left[1])
}

// Rotated, scaled and translated receivers. Check each inverse by applying
// both forward transforms independently, including spin before Y-X-Z pose.
function rotate(v,axis,degrees){
 const u=(axis+1)%3,w=(axis+2)%3,a=degrees*PI/180
 const r=v.slice()
 r[u]=v[u]*cos(a)-v[w]*sin(a)
 r[w]=v[u]*sin(a)+v[w]*cos(a)
 return r
}
function world(v,c){
 return rotate(rotate(rotate(v,2,c.roll),0,c.tilt),1,c.turn).map((x,i)=>c[['x','y','z'][i]]+x*c.scale)
}
let worst=0,points=0
for(let j=1;j<=24;j++){
 const pose=n=>({turn:n*2.7,tilt:n*5.2,roll:-n*4.4,x:n*12,y:-n*16,z:n*9,scale:.25+(n%5)*.57})
 const flame=bed(0,{floorY:-174},pose(27-j))
 const layers=[model(pose(j),{spin:j*7.7,size:433+j*20}),model(pose(49-j),{spin:-j*11,size:916}),flame]
 linkFlameHeat(layers)
 const p=at(layers,12,64)
 for(const i of [0,1])for(let q=1;q<=61;q++){
   const l=layers[i]
   const rest=[sin(q)*284,sin(2.2*q)*177,cos(q)*310]
   const expected=world(rotate(rest.map(x=>x*l.set.size/900),1,l.set.spin),l.com)
   const [base]=p[row(p,64+10*i)+2]
   const local=matPoint(p.slice(base,base+3),rest)
   local[1]+=flame.set.floorY
   const actual=world(local,flame.com)
   worst=max(worst,hypot(...actual.map((x,k)=>x-expected[k])))
   points++
 }
}
assert(worst<.0015,worst)

const centred=[model(),bed(0,{intensity:1,wind:670,windAngle:90})]
linkFlameHeat(centred)
const p=at(centred,12)
const r=.49,life=centred[1].set.life,age=r*life/1.72
const drift=670*(age-.19*life*(1-exp(-age/(.19*life))))
const down=exposure(p,34,[0,600*r,drift])[0],up=exposure(p,34,[0,600*r,-drift])[0]
assert(down>.6&&up===0)
assert.deepEqual(exposure(p,34,[0,-120,0]),[0,0])
assert.deepEqual(exposure(p,34,[0,1200,0]),[0,0])
const hoop=[bed(0,{width:90,ringRadius:250}),model()]
linkFlameHeat(hoop)
const ring=at(hoop)
assert.deepEqual(exposure(ring,44,[0,0,0]),[0,0])
assert(exposure(ring,44,[250,0,0])[0]>.9)
assert.deepEqual(exposure(ring,44,[350,0,0]),[0,0])

// A cue is resolved by the stage before sampling. The forcing can be
// arbitrary, but its absolute clock must never inherit the shutter stamp.
let seen=0
const forcing=t=>{seen++;return (.5+.5*sin(t*24))*(t<4.2||t>5.1&&t<7.8?1:0)}
const history=flameTimeline(.218,29.97,.417,forcing)
const reference=Array.from({length:1201},(_,i)=>history(i/100))
const calls=seen
for(let i=1200;i>=0;i--){
 assert.deepEqual(history(i/100),reference[i])
 if(i>0)for(let k=4;k<8;k++)assert(reference[i][k]>=reference[i-1][k])
}
assert.equal(seen,calls)
assert.ok(calls<12*150)
assert.match(flameHeatWGSL,/dot\(p\(row\),strength\)/)
assert.match(flameHeatState(true),/rvTransfer=/)
assert.doesNotMatch(flameHeatState(false),/rvTransfer=/)
for(const invalid of [{flame:1},{flame:true,rise:1},{flame:true,inertia:0},{flame:true,inertia:31},{flame:true,phaseChange:1}])
 assert.throws(()=>compileFlameHeat(invalid),/heatSource/)
assert.throws(()=>compileFlameHeat({flame:true,phaseChange:true},{heat:'p'}),/fixed/)
for(const layers of [[model()],[model(),bed(),bed()],[model({}, {spin:'t'}),bed()],
 [model(),bed(0,{width:'p'})],[model(),bed(0,{ringRadius:300,frontSpeed:20})],
 [model(),bed(0,{ringRadius:300,ringTilt:10})],[model(),bed(0,{}, {turn:'T'})],
 [{...model({},{},{phaseChange:true}),wetSource:[]},bed()]])
 assert.throws(()=>linkFlameHeat(layers),/heatSource/)
assert.throws(()=>linkFlameHeat([model(),bed()],'',true),/offline/)

// Fixed receivers retain both the four intensity bins and their
// irreversible integrals. Split between ticks, cool and re-ignite.
assert.equal(compileFlameHeat({flame:true}).clock,'shot')
assert.throws(()=>compileFlameHeat({flame:true,clock:'other'}),/clock/)
const segments=(options)=>{
 const acts=options.map(({from=0,intensity=1,clock='sequence',fire={},control={},pose={},spec={},fade=0,reverse=false,extra=false},i)=>{
   const m=model(pose,{heat:.68,frost:1,...control},{phaseChange:true,clock,...spec})
   // Reordered keys in a procedural source must not break identity.
   m.given.scene=i%2?{u:1,v:2}:{v:2,u:1}
   const layers=[m,bed(0,{intensity,...fire})]
   if(extra)layers.push(model({x:440},{heat:.3},{clock:'sequence',inertia:.75}))
   if(reverse)layers.reverse()
   linkFlameHeat(layers)
   return {i,w:'acts['+i+'].',from,a0:from-fade/2,a1:from+fade/2,layers,receiver:m}
 })
 linkFlameSequences(acts)
 return acts
}
function reservoir(act,time,receiver=act.receiver,side=34){
 const rows=Array.from({length:NR},()=>[0,0,0,0])
 const [heat,dose]=writeFlameHeat(receiver.flameHeat,rows,side,act,time,30,()=>assert.fail('expected a numeric source'))
 const H=total(heat),D=total(dose)
 return {H,D,E:D+receiver.flameHeat.inertia*H}
}
const off=.4275,on=1.719
const chain=segments([{extra:true},{from:off,intensity:0,reverse:true,extra:true},{from:on,intensity:.5,extra:true}])
assert.equal(chain[2].receiver.flameHeat.first,0)
assert(!chain[1].heatJoin)
const trace=[]
for(const t of [3.8,on+.5,on,on-1e-6,1,off+1e-5,off,off/2,0]){
 const a=chain[t<off?0:t<on?1:2]
 const z=reservoir(a,t)
 const other=a.layers.find(l=>l!==a.receiver&&l.flameHeat)
 for(const [sample,tau] of [[z,.36],[reservoir(a,t,other,64),.75]]){
   const H=-expm1(-min(off,t)/tau)*exp(-max(0,t-off)/tau)-.5*expm1(-max(0,t-on)/tau)
   close(sample.H,H,1e-12)
   close(sample.E,min(t,off)+.5*max(0,t-on),1e-12)
 }
 trace.push({a,z,t})
}
for(const {a,z,t} of trace.reverse())assert.deepEqual(reservoir(a,t),z)
for(let i=1;i<trace.length;i++)assert(trace[i].z.D>=trace[i-1].z.D)
const dissolve=segments([{}, {from:2,intensity:0,fade:.8}])
assert.equal(dissolve[1].heatJoin,true)
for(const t of [1.6,1.6001,1.95,2,2.1,2.4]){
 const a=reservoir(dissolve[0],t)
 const b=reservoir(dissolve[1],t,dissolve[1].receiver,64)
 assert.deepEqual(a,b)
}
close(reservoir(dissolve[1],3).E,2,1/120)
const restart=segments([{},{from:1,clock:'shot',intensity:0},{from:2,intensity:0}])
assert.equal(restart[2].receiver.flameHeat.first,2)
assert.deepEqual(reservoir(restart[2],3),{H:0,D:0,E:0})
for(const update of [{pose:{x:1}},{control:{size:600}},{control:{spin:1}},{control:{wet:1}},
 {control:{heat:.4}},{control:{frost:.4}},{spec:{phaseChange:false}},{spec:{inertia:.5}},
 {control:{firstPart:'p'}},{fire:{height:710}},{fire:{wind:1}},{extra:true}])
 assert.throws(()=>segments([{}, {from:2,...update}]),/sequence/)

// Exercise the actual shot planner without starting a device.
const fixture=(x,extra={})=>({name:'model',set:{scene:'synthetic',count:100,spin:0,dust:0,x,
  heat:.68,frost:1,heatSource:{flame:true,phaseChange:true},...extra}})
const source={name:'flame',set:{intensity:'smooth(.1,.45,p)',x:-220,wind:0}}
const compile=world=>openStage({duration:5,acts:[{world}]},{},{plan:true})
const planned=await compile([fixture(-220),source,fixture(220)])
const receivers=planned.acts[0].layers.filter(l=>l.flameHeat)
assert.deepEqual(receivers.map(l=>l.flameHeat.index),[0,1])
assert.deepEqual(receivers.map(l=>l.flameHeat.matrix[0][3]),[0,440])
await assert.rejects(compile([fixture(0)]),/heatSource/)
await assert.rejects(compile([source,fixture(0,{frost:'p'})]),/phaseChange/)
await assert.rejects(compile([source,fixture(0,{wetSource:{}})]),/wetSource/)
await assert.rejects(compile([source,fixture(0,{spin:'t'})]),/heatSource/)
const cutPair=second=>openStage({duration:5,acts:[
 {world:[fixture(-220,{heatSource:{flame:true,phaseChange:true,clock:'sequence'}}),source]},
 {world:[fixture(-220,{heatSource:{flame:true,phaseChange:true,clock:'sequence'},...second}),
   {...source,set:{...source.set,intensity:0}}],camera:{turn:-20},from:2.245}]},{},{plan:true})
const linked=await cutPair({})
assert.equal(linked.acts[1].layers[0].flameHeat.first,0)
assert.equal(linked.acts[1].heatJoin,true)
await assert.rejects(cutPair({x:-100}),/sequence/)
await assert.rejects(cutPair({scene:'other'}),/sequence/)
await assert.rejects(cutPair({count:107}),/sequence/)
assert(!((await cutPair({heatSource:{flame:true,phaseChange:true,clock:'shot'}})).acts[1].heatJoin))

// Thermal continuity and the allocation of screen point IDs are independent.
// Compile only in-memory strokes. No projects, files or device are needed.
const home=fileURLToPath(new URL('../../',import.meta.url))
const sequence={flame:true,phaseChange:true,clock:'sequence'}
const vapor={from:0,rise:.04,hold:3,cooldown:1,attenuation:0,vapor:.25,phaseChange:true}
async function allocation(heatSource,{pointOrder,share=.75,travel={cut:true},second={},wet=1}={}){
 const video={size:[256,256],fps:30,hold:0,duration:3,pointOrder}
 const shot={source:{strokes:[{points:[[-100,0,0],[100,0,0]]}]},count:4096,environment:'torch',
   set:{spin:0,dust:0,wet,heat:1,heatSource},camera:'locked'}
 const shots=[{...shot,share:.25},{...shot,from:1.15,share,travel,...second}]
 const {report}=await compileParticleVideo(home,home,{video,shots})
 if(heatSource.clock==='sequence')assert.equal(report.timeline[1].flameHeat[0].first,0)
 return report.warnings.filter(w=>w.includes('point IDs'))
}
for(const pointOrder of ['balanced','random'])for(const spec of [sequence,vapor]){
 const warnings=await allocation(spec,{pointOrder})
 assert.equal(warnings.length,1)
 assert.match(warnings[0],spec===sequence?/heatSource.*sequence/:/vapor/)
 assert.equal((await allocation(spec,{pointOrder,travel:{seconds:.4}})).length,1)
 assert.deepEqual(await allocation(spec,{pointOrder,share:.25,second:{motion:{turn:15}}}),[])
}
assert.deepEqual(await allocation(sequence,{pointOrder:'balanced',share:.2500001}),[])
assert.deepEqual(await allocation(sequence,{pointOrder:'random',share:.250000001}),[])
assert.deepEqual(await allocation({...sequence,clock:'shot'}),[])
assert.deepEqual(await allocation({...vapor,from:2}),[])
assert.deepEqual(await allocation({...vapor,from:-20}),[])
assert.deepEqual(await allocation({...vapor,hold:.05,cooldown:.1}),[])
assert.deepEqual(await allocation(vapor,{wet:0}),[])
assert.deepEqual(await allocation(vapor,{second:{count:8192}}),[])
await assert.rejects(allocation(sequence,{second:{pointOrder:'balanced'}}),/pointOrder/)

// Two receivers of the same cloud can exchange places while all shares
// stay fixed. Conversely, changes behind a receiver need not reassign it.
for(const spec of [sequence,vapor]){
 const receiver=x=>({...fixture(x,{wet:1,heat:1,heatSource:spec}),share:.25})
 const a=receiver(-220),b=receiver(220),fire={...source,share:.5}
 const pairs=async (left,right)=>openStage({size:[256,256],duration:3,pointOrder:'balanced',
   acts:[{world:left},{world:right,from:1.15,travel:{cut:true}}]},{},{plan:true})
 const swapped=await pairs([a,fire,b],[b,fire,a])
 assert.equal(thermalPointWarnings(swapped,'balanced').length,2)
 const rain={name:'rain',share:.25}
 const stable=await pairs([a,fire,rain],[a,{...fire,share:.25},{...rain,share:.5}])
 assert.deepEqual(thermalPointWarnings(stable,'balanced'),[])
}

for(const phaseChange of [false,true]){
 const code=library.model.shaderFor([{heatSource:{flame:true,phaseChange}}])
 assert.equal(code.includes('rv_phase_change'),phaseChange)
 assert(code.includes('rv_flame_exposure'))
 assert(!library.model.shaderFor([{heatSource:{phaseChange}}]).includes('rv_flame_exposure'))
}
console.log('Flame heat CPU OK',{comparisons,pulses,points,worst,down,up,calls})
