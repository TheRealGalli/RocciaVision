import {historyWGSL} from './world-history.js'

// One shot, one previously resolved absolute cue. The music clock and
// camera progress are unchanged. Units are seconds in the clip, not beats.
const g=x=>x*(1-x)**3*(1+3*x)
const dg=x=>(1-x)**2*(1-3*x)*(1+5*x)
const ddg=x=>-12*x*(1-x)*(3-5*x)
const curvature=Math.max(...[-1,1].map(s=>Math.abs(ddg((8+s*Math.sqrt(19))/15))))
const speedPeak=64/125
function invert(y,a){
 // The inverse lies below both y/(1-a) and y+a*max(g).
 let x=Math.min(1,y/(1-a),y+a*(16/81))
 for(let i=0;i<6;i++)x-=(x-a*g(x)-y)/(1-a*dg(x))
 return Math.min(1,Math.max(y,x))
}
export function motionClock({from=0,seconds,cue,before=1.5,after=1.5,rate=.32,recovery=1.36,acceleration=6,fps=30}={}){
 const snap=typeof cue==='number'?cue:cue?.snap
 const none=cue?.source==='none'||cue==null
 if(![from,seconds,before,after,rate,recovery,acceleration,fps].every(Number.isFinite)||
    from<0||seconds<=0||seconds>900.0000001||before<0||after<0||rate<0||rate>1||recovery<1||acceleration<=0||fps<=0)
   throw RangeError('Check clip seconds, nonnegative shoulders, rate 0..1, recovery >=1 and positive acceleration and fps')
 if(!none&&(!Number.isFinite(snap)||snap<from||snap>from+seconds))
   throw RangeError('Supply the selected absolute cue.snap inside this shot')
 const center=none?0:snap-from
 const L=Math.min(center,before)
 const R=none||snap===from+seconds?0:Math.min(Math.max(0,seconds-center),after)
 // A single common magnitude makes the two velocities meet at the cue.
 // The 0.1 lower speed bound also conditions the fixed-cost inverse.
 const alpha=none?0:Math.min(.9,1-rate,(recovery-1)/speedPeak,acceleration*Math.min(L,R)/curvature)
 const enabled=alpha>0
 const width=d=>d<0?L:R
 function offset(d){
   if(!enabled)return 0
   const x=Math.abs(d)/width(d)
   return x>=1?0:-alpha*d*(1-x)**3*(1+3*x)
 }
 function realDelta(d){
   if(!enabled||d===0)return d
   const w=width(d),y=Math.abs(d)/w
   if(y>=1)return d
   return Math.sign(d)*w*invert(y,alpha)
 }
 const local=t=>t+offset(t-center)
 const absolute=T=>enabled?T+offset(T-snap):T
 const inverse=S=>enabled?S+(realDelta(S-snap)-(S-snap)):S
 function speed(t){
   if(!enabled)return 1
   const d=t-center,x=Math.abs(d)/width(d)
   return x>=1?1:1-alpha*dg(x)
 }
 function accel(t){
   if(!enabled)return 0
   const d=t-center,w=width(d),x=Math.abs(d)/w
   return x>=1?0:-alpha*Math.sign(d)*ddg(x)/w
 }
 // Delay is elapsed *simulation seconds*. Reverse the entire accumulated
 // path once, not separately for travel, age and secondary response.
 function songTime(T,delay){
   if(!(Number.isFinite(delay)&&delay>=0))throw RangeError('Delay is nonnegative simulation seconds')
   if(!enabled||!delay)return T-delay
   const d=T-snap
   return T+Math.min(0,realDelta(d+offset(d)-delay)-d)
 }
 const slowSpan=enabled?(L+R)/3:0
 const measurements={
   minimum:1-alpha,maximum:1+speedPeak*alpha,
   maxAcceleration:enabled?alpha*curvature/Math.min(L,R):0,
   maxAdvance:alpha*L*16/81,maxDelay:alpha*R*16/81,
   slowSpan,slowFrames:enabled?Math.ceil((snap+R/3)*fps-1e-8)-Math.floor((snap-L/3)*fps+1e-8)-1:0
 }
 const notes=[]
 if(!enabled)notes.push(none?'No cue selected':'No room or zero depth')
 else {
   if(measurements.minimum>rate+1e-10)notes.push('Depth reduced to respect speed, recovery or acceleration')
   if(measurements.slowFrames<3)notes.push('Fewer than three frames slower than real time')
 }
 return {enabled,from,seconds,snap:none?null:snap,center,L,R,alpha,
    uniform:[center,L,R,alpha],absoluteUniform:[none?0:snap,L,R,alpha],
    measurements,notes,local,absolute,inverse,speed,accel,songTime}
}

// A protected part of the 64 slots for each participating world.
// The last four controls (row P+91) are unused by the participating worlds.
// Models and all other worlds retain their complete parameter capacity.
const clocks=Object.freeze({
  rain:'clock',ripples:'clock',bubbles:'clock',plume:'clock',
  flame:'phase',ferrofluid:'phase',arc:'phase',
  wind:'driftTime',snow:'driftTime',granular:'flowTime',fabric:'clock',crystal:'clock',dustBed:'clock',orbital:'clock',vortexRing:'clock',jet:'clock',nodalPlate:'clock',strings:'clock',caustics:'clock',pendulums:'clock'
})
// Only these delays are tied to the simulation clock below. Flame derives
// its score time separately from the age of an emitted parcel.
const scoreClocks=Object.freeze({
  rain:'T',ripples:'T',bubbles:'T',plume:'T',fabric:'T',wind:'t',crystal:'t',dustBed:'T',orbital:'T',vortexRing:'T',jet:'T',nodalPlate:'T',strings:'T',caustics:'T',pendulums:'T'
})
function nativeClock(value,base,from){
  if(typeof value==='string')return value.trim()===base
  const speed=value?.speed
  const unit=speed===1||(typeof speed==='string'&&/^1(?:\.0+)?$/.test(speed.trim()))
  return unit&&(value.from??0)===(base==='T'?from:0)
}
// Recover a parcel's birth time for positive constant phase speeds.
// The instantaneous derivative cannot reconstruct a held or reversed path.
function phaseRate(phase){
  if(phase==='t'||phase==='T')return 1
  const speed=phase?.speed
  const v=typeof speed==='number'?speed:
    typeof speed==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(speed.trim())?Number(speed):0
  return v>=1e-4&&v<=1e4?v:0
}
export function checkSlowMotion(spec,hasCue){
 if(!spec||typeof spec!=='object'||Array.isArray(spec)||
    Object.keys(spec).some(k=>!['before','after','rate','at'].includes(k)))
   throw Error('slowMotion expects {rate?,before?,after?,at?}')
 const {at=.5,rate=.32,before=1.5,after=1.5}=spec
 if(![at,rate,before,after].every(Number.isFinite)||at<=0||at>=1||before<=0||after<=0||rate<.1||rate>1)
   throw Error('Use 0 < at < 1, positive before/after in seconds and rate .1..1')
 if(hasCue&&spec.at!==undefined)throw Error('Use cue.at when a shot has a cue')
 return {at,rate,before,after}
}
export function planSlowMotion(spec,act,fps){
 const {from,to,cue,layers}=act
 const seconds=to-from
 const {at,rate,before,after}=checkSlowMotion(spec,!!cue)
 const selected=cue??(from+at*seconds)
 const clock=motionClock({from,seconds,cue:selected,before,after,rate,fps})
 const names=[]
 for(const [index,layer] of layers.entries()){
   const id=layer.B.name
   if(!Object.hasOwn(clocks,id))continue
   const key=clocks[id]
   if(!Object.hasOwn(layer.set,key)||Object.keys(layer.set).length>(id==='flame'?56:60))
     throw Error('slowMotion needs a protected clock row on '+id)
   if(clock.enabled){
     layer.timeKey=key
     if(id==='flame'){
       layer.phaseRate=phaseRate(layer.set.phase)
       if(!layer.phaseRate)clock.notes.push('Layer '+index+' flame.phase is not a constant forward rate. Its beat uses the original age delay. Set beat to 0 to scrub silently.')
     }
     // The inverse assumes a unit clock with the world's usual origin.
     // Switching to it mid-shot can jump from a held or offset score time.
     if(Object.hasOwn(scoreClocks,id)&&!nativeClock(layer.set[key],scoreClocks[id],from)){
       layer.rawScoreTime=true
       clock.notes.push('Layer '+index+' '+id+'.'+key+' uses a custom clock. Musical delays keep their original timing throughout the shot.')
     }
   }
   names.push(id)
 }
 if(!names.length)throw Error('slowMotion needs a physical particle environment')
 const report={worlds:names,at:clock.snap,enabled:clock.enabled,...clock.measurements}
 return {...clock,report}
}
export const slowShader=(history=0)=>`
// Constant parameter row: (cue LOCAL seconds, left support seconds,
// right support seconds, depth 0..0.9). Local input is p(P).x. Keep
// the same constants on both shutter sheets for this layer.
// No extra resources. No load or math required by shaders that omit it.
fn slow_offset(d:f32, c:vec4f)->f32 {
  let w=select(c.y,c.z,d>=0.);
  if(c.w<=0. || abs(d)>=w){return 0.;}
  let x=abs(d)/w;
  let v=1.-x;
  return -c.w*d*v*v*v*(1.+3.*x);
}
fn slow_local(t:f32, c:vec4f)->f32 {
  return t+slow_offset(t-c.x,c);
}
fn slow_real_delta(d:f32, c:vec4f)->f32 {
  let w=select(c.y,c.z,d>=0.);
  let a=c.w;
  if(a<=0. || d==0. || abs(d)>=w){return d;}
  let y=abs(d)/w;
  var x=min(1.,min(y/(1.-a),y+a*(16./81.)));
  for(var i=0u;i<4u;i=i+1u){
    let h=1.-x;
    let q=a*h*h;
    let f=x*(1.-q*h*(1.+3.*x))-y;
    let v=1.-q*(1.-3.*x)*(1.+5.*x);
    x=x-f/v;
  }
  return sign(d)*w*clamp(x,y,1.);
}
// now is tt in video seconds. delay is total nonnegative travel time
// in the simulation. The result is a clip time, as required by musica().
// In particular a zero delay must sample the current music immediately.
fn slow_song(now:f32, t:f32, delay:f32, c:vec4f)->f32 {
  if(c.w<=0. || delay<=0.){return now-max(0.,delay);}
  let d=t-c.x;
  let shifted=d+slow_offset(d,c)-delay;
  return now+min(0.,slow_real_delta(shifted,c)-d);
}

fn rv_score_time(P:u32,raw:f32,delay:f32)->f32{
  ${history?historyWGSL(history):'let c=p(P+91u);'}
  if(c.w==0.){return raw;}
  let t=p(P).x;
  let d=t-c.x;
  // Both ends of the signal path are outside the ramp. Keep the
  // native expression, including its rounding and authored phase.
  if(d<=-c.y || (d>=c.z && (d-delay>=c.z || d-delay<=-c.y))){return raw;}
  return slow_song(tt,t,delay,c);
}
// age is measured in phase seconds. Propagation along a ring, on the
// other hand, is specified in score seconds and precedes emission.
fn rv_flame_time(P:u32,raw:f32,age:f32,propagation:f32)->f32{
  let rate=p(P+90u).x;
  if(rate<=0.){return raw;}
  let sim=age/rate;
  return rv_score_time(P,tt-sim,sim)-propagation;
}
`
export const slowWGSL=slowShader()
export const regularWGSL='fn rv_score_time(P:u32,raw:f32,delay:f32)->f32{return raw;}\n'+
  'fn rv_flame_time(P:u32,raw:f32,age:f32,propagation:f32)->f32{return raw;}\n'
