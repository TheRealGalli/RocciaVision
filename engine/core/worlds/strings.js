// Fixed ends, one transverse polarization per string. Four image paths
// give one round trip. Both ends are nodes even when the signal is a
// single brief attack. A second trip decays before the delay line ends.
export const stringPresets={
  harpStrings:{name:'strings',about:'Arpa di particelle con onde riflesse / harp with travelling plucks',
    set:{lanes:9,span:1040,width:800,fan:.18,slope:.21,depth:156,pluck:.34,sweep:.32}},
  braidString:{name:'strings',about:'Una corda con tre trefoli avvolti / single braided string',
    set:{lanes:1,span:1140,radius:5,weave:31,twists:5.5,amplitude:135,pluck:.27,speed:1620,
      damping:.68,sweep:0,idle:.68,period:1.75}},
  fanStrings:{name:'strings',about:'Ventaglio di corde pizzicate in sequenza / fan of resonating strings',
    set:{lanes:15,span:1020,fan:.9,width:880,slope:0,depth:190,sweep:.48,radius:2.4,weave:2.3,
      twists:12,pluck:.62,speed:2200,damping:.93,amplitude:49,period:1.26}}
}

const strings={
  name:'strings',
  about:'Taut strings with anchored tips. A transverse pluck travels along each axis and changes sign at each end. Two damped round trips. Keep layout and propagation fixed during a wave.',
  camera:{distance:2180,lens:1300,turn:'-14+30*p',tilt:6,focus:2180},
  light:{exposure:1.26,glow:.26,whiteGlow:.04,pointShoulder:1},
  set:{
    clock:['T','absolute physical seconds. Keep T for musical plucks across cuts'],
    seed:[203,'integer 0–65535, fixed string, fibre and pin identities'],
    lanes:[9,'number of strings, integer 1–24'],
    span:[1040,'central separation between lower and upper pins in Y, 160–3200 units'],
    width:[800,'span of the upper pins across X, 0–2800 units'],
    fan:[.18,'0 for vertical strings, 1 for a shared lower pin, 0–1'],
    slope:[.21,'signed height variation of upper pins as a fraction of span, −.55 to .55'],
    depth:[156,'curvature of the row of upper pins in Z, 0–1800 units'],
    radius:[3.2,'radius of each fibre in local units, .5–20'],
    weave:[4,'distance between fibre centres and the axis, 0–100 units'],
    twists:[9,'signed turns of the braid along each string, −36 to 36'],
    pluck:[.34,'source position as a fraction of axial length from the lower pin, .08–.92'],
    speed:[1920,'wave speed along the resting string, 240–9000 units per second'],
    damping:[.78,'exponential attenuation per string length, .25–3'],
    sweep:[.32,'delay across the bank, −2 to 2 seconds. Negative sweeps from the right'],
    amplitude:[68,'unit pluck displacement, 0–360. The combined wave stays within .36 string lengths'],
    pulse:[1,'travelling music gain, 0–2. Zero to use idle alone'],
    idle:[.55,'repeated pluck without music, 0–1. Use 0 for score alone'],
    period:[1.53,'interval between idle plucks in physical seconds, .35–12'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    pegs:[.85,'brightness of the end fittings, 0–1'],
    intensity:[1,'whole instrument light, 0–3']
  },
  wgsl:`
// Delays include the time taken to reach this string in a sweep.
// Read the preceding sample interval to avoid linear interpolation into
// a future attack. The tick is in video time after undoing time warps.
fn rv_string_score(P:u32,delay:f32,laneTrack:i32)->f32{
  let emitted=rv_score_time(P,tt-delay,delay);
  return clamp(musica(emitted-1./60.,laneTrack),0.,1.);
}

fn rv_string_trip(P:u32,paths:vec4f,travel:f32,waitTime:f32,
                  loss:f32,hit:f32,idleGain:f32)->f32{
  let lag=paths*travel+vec4f(waitTime);
  var drive=vec4f(0.);
  if(hit>0.){
    let laneTrack=i32(clamp($track,0.,4.));
    drive=hit*vec4f(rv_string_score(P,lag.x,laneTrack),rv_string_score(P,lag.y,laneTrack),
                    rv_string_score(P,lag.z,laneTrack),rv_string_score(P,lag.w,laneTrack));
  }
  if(idleGain>0.){
    // Compact pluck with zero slope and acceleration at both ends.
    let gap=clamp($period,.35,12.);
    let age=max(vec4f(0.),vec4f($clock)-lag);
    let elapsed=fract(age/gap)*gap;
    let u0=min(vec4f(1.),elapsed/min(.21,.48*gap));
    let bell=4.*u0*(vec4f(1.)-u0);
    drive+=idleGain*bell*bell*bell;
  }
  let taper=smoothstep(vec4f(0.),vec4f(1.),vec4f(4.)-paths);
  let sampleWave=drive*exp(-loss*paths)*taper;
  return (sampleWave.x-sampleWave.y)+(sampleWave.w-sampleWave.z);
}

fn w_strings(i:u32,P:u32)->R{
  var o:R;
  let intensity=clamp($intensity,0.,3.);
  if(intensity<=0.){return o;}
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let lanes=floor(clamp($lanes,1.,24.));
  let lane=min(lanes-1.,floor(lanes*h(id,1301u)));
  let index=lane/max(1.,lanes-1.);
  let q=select(0.,2.*index-1.,lanes>1.);
  let sideX=.5*q*clamp($width,0.,2800.);
  let bowZ=select(0.,(.5-q*q)*clamp($depth,0.,1800.),lanes>1.);
  let root=1.-clamp($fan,0.,1.);
  let span=clamp($span,160.,3200.);
  let bottom=vec3f(root*sideX,-.5*span,root*bowZ);
  let top=vec3f(sideX,(.5+q*clamp($slope,-.55,.55))*span,bowZ);
  let axis=top-bottom;
  let len=length(axis);
  let along=axis/len;
  let across=normalize(vec3f(along.y,-along.x,0.));
  let front=cross(across,along);
  let lineID=seed+u32(lane)*1537u;
  let thick=clamp($radius,.5,20.);
  let s=h(id,1302u);
  let angle=2.*PI*h(id,1303u);
  let radial=cos(angle)*across+sin(angle)*front;
  let share=min(3.,1./max(.01,p(P+1u).w));
  let screen=lanes*len*(2.+5.*thick)*U*U/f32(NP);
  let gain=clamp(screen*share,.007,3.)*intensity;
  let glint=pow(h(id,1304u),9.);
  if(h(id,1305u)<.09){
    // Stationary ferrules have a rounded pin, two ridges and a neck.
    let upper=h(id,1306u)>.5;
    let contact=select(bottom,top,upper);
    let peg=min(.06*len,13.+3.*thick);
    let ridge=exp(-abs(s-.23)*51.)+exp(-abs(s-.81)*53.);
    let shell=.29+.13*sqrt(s)+.14*ridge;
    let signY=select(-1.,1.,upper);
    o.p=contact+peg*(s*signY*along+shell*radial);
    let shine=pow(max(0.,dot(radial,vec3f(-.48,.36,.8))),9.);
    let light=gain*clamp($pegs,0.,1.)*(.09+.72*shine+.62*ridge+.23*glint);
    o.w=.094*light;
    o.r=.16*light;
    o.k=.072*light;
    return o;
  }

  let sourceAt=clamp($pluck,.08,.92);
  let reach=abs(s-sourceAt);
  // Direct, reflected at the lower pin, reflected at the upper pin,
  // then reflected at both pins. At either end opposite signs cancel.
  let paths=vec4f(reach,s+sourceAt,2.-s-sourceAt,2.-reach);
  let travel=len/clamp($speed,240.,9000.);
  let sweep=clamp($sweep,-2.,2.);
  let waitTime=select(0.,abs(sweep)*select(index,1.-index,sweep<0.),lanes>1.);
  let loss=clamp($damping,.25,3.);
  let hit=clamp($pulse,0.,2.);
  let idleGain=clamp($idle,0.,1.);
  let first=rv_string_trip(P,paths,travel,waitTime,loss,hit,idleGain);
  let second=rv_string_trip(P,paths+vec4f(2.),travel,waitTime,loss,hit,idleGain);
  let wave=select(first+second,0.,s==0. || s==1.);
  // Each pair of like-signed path lengths sums to two. Their combined
  // attenuation is at most 1+exp(-2*loss), also at the second repeat.
  let pair=1.+exp(-2.*loss);
  let maxWave=pair*pair*max(1.,hit+idleGain);
  let amp=min(clamp($amplitude,0.,360.),.36*len/maxWave);
  let polar=.18+1.24*(h(lineID,1307u)-.5);
  let shift=amp*wave*(cos(polar)*across+sin(polar)*front);

  // The three fibres are material labels. They converge at each pin.
  let strand=min(2.,floor(3.*h(id,1308u)));
  let turns=s*clamp($twists,-36.,36.)+strand/3.+h(lineID,1309u);
  let phase=2.*PI*fract(turns);
  let wound=clamp($weave,0.,100.)*(cos(phase)*across+sin(phase)*front);
  let fibre=thick*(.48+.52*sqrt(h(id,1310u)))*radial;
  let tip=sm(22.*min(s,1.-s));
  o.p=mix(bottom,top,s)+shift+tip*(wound+fibre);
  let crest=min(1.,abs(wave));
  let key=.5+.5*dot(radial,vec3f(-.48,.36,.8));
  let power=gain*(.57+.39*key+.75*glint)*(1.+.47*crest);
  let tint=clamp(.24+.27*index+.18*strand+.1*wave,.04,.96);
  o.w=power*(.047+.11*glint+.13*crest+.09*pow(max(0.,key),10.));
  o.r=power*(1.-tint)*.39;
  o.k=power*tint*.41;
  return o;
}`
}
export default strings

// CPU mirrors for history retention and framing. At a fixed time each
// centre-line sample moves in a plane normal to its string, even when
// the two pins differ in X, Y and Z. All coordinates here are local.
function layout(set,visit){
  if(!set||typeof set!=='object'||Array.isArray(set))throw TypeError('Expected strings settings')
  const fixed=(key,lo,hi)=>{
    const value=set[key]===undefined?strings.set[key][0]:set[key]
    if(!Number.isFinite(value))throw TypeError('strings.'+key+' needs a fixed number for bounds')
    return Math.max(lo,Math.min(value,hi))
  }
  const n=Math.floor(fixed('lanes',1,24))
  const span=fixed('span',160,3200),width=fixed('width',0,2800)
  const depth=fixed('depth',0,1800),root=1-fixed('fan',0,1)
  const slope=fixed('slope',-.55,.55),speed=fixed('speed',240,9000),sweep=fixed('sweep',-2,2)
  let delay=0
  for(let lane=0;lane<n;lane++){
    const u=n>1?lane/(n-1):0,q=n>1?2*u-1:0
    const x=.5*q*width,z=n>1?(.5-q*q)*depth:0
    const from=[root*x,-.5*span,root*z],to=[x,(.5+q*slope)*span,z]
    const axis=to.map((v,k)=>v-from[k]),length=Math.hypot(...axis),travel=length/speed
    const start=n>1?Math.abs(sweep)*(sweep<0?1-u:u):0
    delay=Math.max(delay,start+4*travel)
    if(visit)visit({from,to,length,start,travel},fixed)
  }
  return delay
}

// The extra music interpolation tick is subtracted in score seconds
// after mapping the path delay back through any slow-motion envelope.
export function stringsDelay(set={}){return layout(set)}
export function stringsBounds(set={}){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  const lanes=[]
  const maxDelay=layout(set,(line,fixed)=>{
    const {from,to,length}=line
    const r=fixed('radius',.5,20),loss=fixed('damping',.25,3)
    const drive=fixed('pulse',0,2)+fixed('idle',0,1)
    const gain=(1+Math.exp(-2*loss))**2
    const excursion=Math.min(fixed('amplitude',0,360)*drive*gain,.36*length)
    const tube=excursion+fixed('weave',0,100)+r
    const peg=fixed('pegs',0,1)>0?Math.min(.06*length,13+3*r):0
    for(let k=0;k<3;k++){
      const tangent=Math.min(1,Math.abs(to[k]-from[k])/length)
      const normal=Math.sqrt(1-tangent*tangent)
      const margin=Math.max(tube*normal,peg*(tangent+.7*normal))
      min[k]=Math.min(min[k],Math.min(from[k],to[k])-margin)
      max[k]=Math.max(max[k],Math.max(from[k],to[k])+margin)
    }
    lanes.push({...line,excursion})
  })
  const center=min.map((v,k)=>(v+max[k])*.5)
  return {min,max,center,radius:Math.hypot(...max.map((v,k)=>v-center[k])),maxDelay,lanes}
}
