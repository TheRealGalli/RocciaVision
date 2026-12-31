// A bank of pendulums on a common axle. Equal release angles make the
// finite-amplitude correction to the period identical for every length.
// For n swings in a given time the effective length is proportional to
// 1/n². A musical drive can vary the excursion at the same tuned rate.
export const pendulumPresets={
  wavePendulums:{name:'pendulums',about:'Onda di pendoli a lunghezze accordate / pendulum wave',
    set:{lanes:9,width:960,span:970,period:15,cycles:10,angle:26,idle:.84,sweep:.64}},
  mirrorPendulums:{name:'pendulums',about:'Due onde di pendoli dal centro / mirrored pendulum wave',
    set:{lanes:13,width:976,span:948,period:12,cycles:8,angle:27,mirror:1,idle:.82,
      radius:30,wire:1.55,sweep:.47,pulse:1.2}},
  bellPendulums:{name:'pendulums',about:'Grandi pendoli in fase con una spinta a cascata / ringing pendulums in unison',
    set:{lanes:5,width:850,span:912,period:11,cycles:7,angle:30,unison:1,idle:.35,
      radius:69,wire:3,sweep:-1.26,pulse:1.75}}
}

const pendulums={
  name:'pendulums',
  about:'Tuned pendulums on a fixed axle along X. Each bob swings in YZ on two taut wires. Integer cycles meet again after one period in free motion. The delayed drive modulates amplitude. Keep the rig fixed. No external collisions.',
  camera:{distance:2280,lens:1300,turn:48,tilt:11,focus:2280},
  light:{exposure:1.24,glow:.23,whiteGlow:.04,pointShoulder:1},
  set:{
    clock:['T','absolute physical seconds. Keep T for music across cuts'],
    seed:[317,'integer 0–65535 for stable particle identity'],
    lanes:[9,'number of bobs, integer 1–17'],
    width:[960,'distance along X between the outer pivots, 160–2800 local units'],
    span:[970,'longest pivot-to-centre distance, 240–3000 units'],
    pivotY:[455,'height of the fixed axle, −4000 to 4000 local units'],
    period:[15,'common return time, 9–60 physical seconds'],
    cycles:[10,'swings of the longest pendulum per period, integer 7–24. Others add one per lane'],
    mirror:[0,'1 pairs lanes symmetrically and starts the sweep at the centre, threshold .5'],
    unison:[0,'1 gives all bobs equal length and frequency, threshold .5'],
    angle:[26,'maximum excursion on either side of vertical, 0–36 degrees'],
    phase:[0,'initial phase in cycles, −1 to 1. Zero releases from the positive Z side'],
    sweep:[.64,'travel time of the musical drive across the row, −2 to 2 seconds. Negative reverses it'],
    idle:[.84,'free excursion as a fraction of angle, 0–1. Use 0 for score alone'],
    pulse:[1.3,'music gain, 0–2. At 2 a full signal fills the remaining excursion. Zero for free motion'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare. Causal smoothing over 8 score ticks at 60 Hz'],
    radius:[42,'bob radius, 3–140 units, limited by lane pitch and the shortest arm'],
    wire:[1.95,'wire radius, .4–12 units, limited to 9% of the bob radius'],
    intensity:[1,'overall light, 0–3']
  },
  wgsl:`
// Cubic B-spline on [0,8] score ticks. The eight nonnegative taps sum
// to one at every subframe. Fold adjacent taps into one linear read.
fn rv_pendulum_taps(age:vec4f)->vec4f{
  let d=abs(age*.5-vec4f(2.));
  let edge=vec4f(2.)-d;
  return select(edge*edge*edge,vec4f(4.)+d*d*(3.*d-vec4f(6.)),d<vec4f(1.))/12.;
}
fn rv_pendulum_pair(tick:f32,a:f32,b:f32,tr:i32)->f32{
  if(tick<0.){return 0.;}
  if(tick==0.){return a*musica(0.,tr);}
  let weight=a+b;
  return weight*musica((tick-1.+a/weight)/60.,tr);
}
fn rv_pendulum_drive(P:u32,delay:f32)->f32{
  let gain=.5*clamp($pulse,0.,2.);
  if(gain<=0.){return 0.;}
  let scoreTick=rv_score_time(P,tt-delay,delay)*60.;
  let tick=floor(scoreTick);
  let age=vec4f(fract(scoreTick))+vec4f(0.,2.,4.,6.);
  let a=rv_pendulum_taps(age);
  let b=rv_pendulum_taps(age+vec4f(1.));
  let tr=i32(clamp($track,0.,4.));
  let response=rv_pendulum_pair(tick,a.x,b.x,tr)+rv_pendulum_pair(tick-2.,a.y,b.y,tr)
              +rv_pendulum_pair(tick-4.,a.z,b.z,tr)+rv_pendulum_pair(tick-6.,a.w,b.w,tr);
  return gain*clamp(response,0.,1.);
}

// Seventh-order periodic expansion of theta'' + (g/L) sin(theta)=0
// about the release angle A. The phase uses the tuned frequency. The
// correction vanishes exactly at the turning points and the nadir.
fn rv_pendulum_angle(A:f32,cycles:f32)->f32{
  let c=cos(2.*PI*fract(cycles));
  let v=c*c;
  let a=A*A;
  let third=1./48.;
  let fifth=23./15360.-v/1280.;
  let seventh=593./5160960.+v*(-37./344064.+v/28672.);
  return A*c*(1.+(1.-v)*a*(third+a*(fifth+a*seventh)));
}

fn w_pendulums(i:u32,P:u32)->R{
  var o:R;
  let intensity=clamp($intensity,0.,3.);
  if(intensity<=0.){return o;}
  let id=i^(u32(clamp($seed,0.,65535.))*1664525u);
  let lanes=floor(clamp($lanes,1.,17.));
  let lane=min(lanes-1.,floor(h(id,1611u)*lanes));
  let steps=lanes-1.;
  let spacing=clamp($width,160.,2800.)/max(1.,steps);
  let pivotY=clamp($pivotY,-4000.,4000.);
  let pivot=vec3f((lane-.5*steps)*spacing,pivotY,0.);
  let mirrored=$mirror>=.5;
  let rank=select(lane,floor(abs(lane-.5*steps)),mirrored);
  let last=select(steps,floor(.5*steps),mirrored);
  let base=floor(clamp($cycles,7.,24.));
  let together=$unison>=.5;
  let count=base+select(rank,0.,together);
  let shortest=base/(base+select(last,0.,together));
  let span=clamp($span,240.,3000.);
  let ratio=base/count;
  let arm=span*ratio*ratio;
  let clearance=select(140.,.4*spacing,steps>0.);
  let radius=min(clamp($radius,3.,140.),min(clearance,.17*span*shortest*shortest));
  let fork=.70*radius;
  let side=select(-1.,1.,h(id,1612u)<.5);
  let part=h(id,1613u);
  let s=h(id,1614u);
  let azimuth=2.*PI*h(id,1615u);
  let radial=vec3f(0.,cos(azimuth),sin(azimuth));
  let spark=pow(h(id,1616u),10.);
  let key=vec3f(-.36,.74,.565);
  let share=min(3.,1./max(.01,p(P+1u).w));
  let unit=U*U*share/f32(NP);
  let axis=vec3f(1.,0.,0.);
  if(part<.12){
    // Axle and flanged bearings have a common axis. Their samples never
    // inherit motion or light from the score.
    let beam=part<.06;
    let spanX=steps*spacing+2.32*radius;
    let edge=smoothstep(.57,.84,abs(2.*s-1.));
    let hub=pivot+(side*fork+.36*radius*(s-.5))*axis;
    let origin=select(hub,vec3f((s-.5)*spanX,pivotY,0.),beam);
    let tube=select(.276+.086*edge,.14,beam);
    o.p=origin+tube*radius*radial;
    let coverage=select(.52*lanes*radius*radius,.28*radius*spanX,beam);
    let gain=clamp(coverage*unit/.06,.004,3.)*intensity;
    let shine=pow(max(0.,dot(radial,key)),12.);
    let power=gain*(.12+.83*shine+.12*spark+select(.12*edge,0.,beam));
    o.w=.34*power;
    o.r=.29*power;
    o.k=.14*power;
    return o;
  }
  let sweep=clamp($sweep,-2.,2.);
  let u=rank/max(1.,last);
  let delay=select(0.,abs(sweep)*select(u,1.-u,sweep<0.),last>0.);
  let drive=rv_pendulum_drive(P,delay);
  let release=clamp($angle,0.,36.)*(PI/180.)*mix(clamp($idle,0.,1.),1.,drive);
  let phase=fract($clock/clamp($period,9.,60.))*count+clamp($phase,-1.,1.);
  let angle=rv_pendulum_angle(release,phase);
  let down=vec3f(0.,-cos(angle),sin(angle));
  let tangent=vec3f(0.,down.z,-down.y);
  if(part<.50){
    // The pair of wires converges inside the bob. The whole segment
    // and its circular cross-section rotate rigidly about the axle.
    let run=arm-.93*radius;
    let dx=side*(.18*radius-fork);
    let across=normalize(run*axis-dx*down);
    let wire=min(clamp($wire,.4,12.),.09*radius);
    let normal=cos(azimuth)*across+sin(azimuth)*tangent;
    o.p=pivot+(side*fork+s*dx)*axis+s*run*down+wire*normal;
    let gain=clamp(4.*lanes*run*wire*unit/.38,.005,3.)*intensity;
    let shine=pow(max(0.,dot(key,normal)),6.);
    let power=gain*(.24+.52*shine+.21*spark)*(1.+.42*drive);
    o.w=power*(.35+.19*shine);
    o.r=power*(.42-.19*u);
    o.k=power*(.12+.19*u);
    return o;
  }

  // Surface and inner samples share the rigid frame. Two narrow collars
  // and a band of warm metal rotate with the bob. The key stays fixed.
  let latitude=2.*s-1.;
  let belt=sqrt(max(0.,1.-latitude*latitude));
  let normal=latitude*down+belt*(cos(azimuth)*axis+sin(azimuth)*tangent);
  let shell=select(.94*pow(h(id,1617u),1./3.),1.,part>.57);
  o.p=pivot+arm*down+radius*shell*normal;
  let stripe=1.-smoothstep(.055,.096,abs(latitude));
  let collar=1.-smoothstep(.013,.032,abs(abs(latitude)-.78));
  let lit=max(0.,dot(key,normal));
  let gleam=pow(lit,16.);
  let rim=pow(max(0.,dot(normal,vec3f(.86,.14,-.49))),8.);
  let gain=clamp(PI*radius*radius*lanes*unit/.50,.005,3.)*intensity;
  let power=gain*(.13+.34*lit+.39*rim+.14*spark)*(1.+.65*drive);
  let warmth=clamp(.17+.49*u+.60*stripe,.05,.97);
  o.w=power*(.14+.26*collar)+gain*(.56*gleam+.08*rim);
  o.r=power*(1.-warmth);
  o.k=power*warmth*(1.+.36*stripe);
  return o;
}`
}
export default pendulums

// Mirror the shader clamps and the layout before any layer transform.
// The eight taps are in score time, after inversion of the physical
// delay, so only sweep enters the slow-motion history requirement.
function layout(set,visit){
  if(!set||typeof set!=='object'||Array.isArray(set))throw TypeError('Expected pendulums settings')
  const fixed=(key,lo,hi)=>{
    const value=set[key]===undefined?pendulums.set[key][0]:set[key]
    if(!Number.isFinite(value))throw TypeError('pendulums.'+key+' needs a fixed number for bounds')
    return Math.max(lo,Math.min(value,hi))
  }
  // The GPU receives f32 uniforms before it tests discrete boundaries.
  const discrete=(key,lo,hi)=>Math.fround(fixed(key,lo,hi))
  const n=Math.floor(discrete('lanes',1,17)),steps=n-1,mirror=discrete('mirror',0,1)>=.5
  const last=mirror?Math.floor(steps/2):steps,sweep=fixed('sweep',-2,2)
  const delay=last>0?Math.abs(sweep):0
  if(!visit)return delay
  const unison=discrete('unison',0,1)>=.5,base=Math.floor(discrete('cycles',7,24))
  const period=fixed('period',9,60),span=fixed('span',240,3000)
  const spacing=fixed('width',160,2800)/Math.max(1,steps),pivotY=fixed('pivotY',-4000,4000)
  const shortest=span*(base/(base+(unison?0:last)))**2
  const radius=Math.min(fixed('radius',3,140),steps>0?.4*spacing:140,.17*shortest)
  const wire=Math.min(fixed('wire',.4,12),.09*radius)
  const idle=fixed('idle',0,1),drive=fixed('pulse',0,2)/2
  const angle=fixed('angle',0,36)*Math.PI/180*(idle+(1-idle)*drive)
  for(let lane=0;lane<n;lane++){
    const rank=mirror?Math.floor(Math.abs(lane-.5*steps)):lane
    const cycles=base+(unison?0:rank),length=span*(base/cycles)**2
    const u=rank/Math.max(1,last),start=delay*(sweep<0?1-u:u)
    const pivot=[(lane-.5*steps)*spacing,pivotY,0]
    visit({pivot,length,cycles,frequency:cycles/period,start,radius,wire,excursion:length*Math.sin(angle)})
  }
  return delay
}
export function pendulumDelay(set={}){return layout(set)}
export function pendulumBounds(set={}){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],lanes=[]
  const maxDelay=layout(set,line=>{
    const {pivot:[x,y],length,radius:r,excursion:z}=line
    min[0]=Math.min(min[0],x-1.16*r)
    max[0]=Math.max(max[0],x+1.16*r)
    min[1]=Math.min(min[1],y-length-r)
    max[1]=Math.max(max[1],y+.362*r)
    min[2]=Math.min(min[2],-z-r)
    max[2]=Math.max(max[2],z+r)
    lanes.push(line)
  })
  const center=min.map((v,k)=>(v+max[k])*.5)
  return {min,max,center,radius:Math.hypot(...max.map((v,k)=>v-center[k])),maxDelay,lanes}
}
