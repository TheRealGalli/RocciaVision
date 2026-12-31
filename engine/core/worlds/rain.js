import {reliefWGSL,contactRelief,responseRelief,guardRelief} from '../rain-contact.js'

// Build the plane-only program separately. The five flight coordinates
// become mutable only for a scene that can actually strike an obstacle.
const intersection=`// Inputs are the stream's original floor landing (xz), horizontal drift,
// ground Y, height above ground, initial falling speed, gravity, precomputed
// impact speed and flight. Center fixed in local XYZ for the entire flight.
// Output x: time relative to the original floor hit, y: state,
// z,w: time bounds. 0 miss; 1 bracketed; 2 unresolved; 3 starts inside.
// No loop or sampled trajectory. Radius <= 0 disables this obstacle.
fn rain_relative_at(offset:vec2f, drift:vec2f, h:f32, speedEnd:f32, g:f32, t:f32)->vec3f {
  let xz = offset + t*drift;
  return vec3f(xz.x, -t*(speedEnd+0.5*g*t)-h, xz.y);
}

// Stable near root for a segment with the end already inside the sphere.
fn rain_chord_entry(a:vec3f, b:vec3f, r:f32)->f32 {
  let v = b-a;
  let c = max(0.0,dot(a,a)-r*r);
  let u = -dot(a,v);
  let discr = max(0.0,u*u-dot(v,v)*c);
  return clamp(c/max(1e-25,u+sqrt(discr)),0.0,1.0);
}

fn rain_sphere(hit:vec2f, drift:vec2f, ground:f32, height:f32, speed:f32,
               g:f32, speedEnd:f32, flight:f32, center:vec3f, r:f32)->vec4f {
  let miss = vec4f(0.0);
  if (r<=0.0) { return miss; }
  let h = center.y-ground;
  let offset = hit-center.xz;
  // Practical f32 guard band, not an interval-arithmetic guarantee.
  let longest = max(max(height,r),max(abs(ground),abs(center.y)));
  let side = max(max(abs(offset),abs(hit)),abs(drift)*flight);
  let pad = 1.0e-6 * max(1.0,max(longest,max(side.x,side.y)));
  let big = r+pad;
  if (h+big<0.0 || h-big>height) { return miss; }
  let wind2 = dot(drift,drift);
  let nearT = clamp(-dot(offset,drift)/max(1e-25,wind2),-flight,0.0);
  let nearXZ = offset+nearT*drift;
  if (dot(nearXZ,nearXZ)>big*big) { return miss; }
  let spawn = vec3f(offset.x-flight*drift.x,height-h,offset.y-flight*drift.y);
  if (dot(spawn,spawn)<=r*r) { return vec4f(-flight,3.0,-flight,-flight); }

  // Clip against both horizontal faces of the bounding slab. Negative time.
  let high = min(height,h+big);
  let low = max(0.0,h-big);
  var ta = -2.0*high/(speedEnd+sqrt(speed*speed+2.0*g*(height-high)));
  var tb = -2.0*low /(speedEnd+sqrt(speed*speed+2.0*g*(height-low)));
  // A strong crosswind can spend much less time in the horizontal disk.
  if ((tb-ta)*(tb-ta)*wind2>4.0*big*big) {
    let halfSpan = big*inverseSqrt(wind2);
    ta = max(ta,nearT-halfSpan);
    tb = min(tb,nearT+halfSpan);
  }
  if (tb<ta) { return miss; }
  let a = rain_relative_at(offset,drift,h,speedEnd,g,ta);
  let b = rain_relative_at(offset,drift,h,speedEnd,g,tb);
  let v = b-a;
  let n = dot(v,v);
  let dt = tb-ta;
  let err = 0.125*g*dt*dt + pad;
  let outer = r+err;
  if (n<1e-18) {
    if (dot(a,a)>outer*outer) { return miss; }
    return vec4f(ta,2.0,ta,tb);
  }
  let invN = 1.0/n;
  let u = -dot(a,v)*invN;
  let m = clamp(u,0.0,1.0);
  let near = a+m*v;
  if (dot(near,near)>outer*outer) { return miss; }
  let foot = a+u*v;
  let d2 = dot(foot,foot);
  let w = sqrt(max(0.0,(outer*outer-d2)*invN));
  let lo = ta+dt*clamp(u-w,0.0,1.0);
  let inner = max(0.0,r-err);
  var hi = ta+dt*m;
  if (inner>0.0 && dot(near,near)<=inner*inner) {
    let smallW = sqrt(max(0.0,(inner*inner-d2)*invN));
    hi = ta+dt*clamp(u-smallW,0.0,1.0);
  } else {
    let q = rain_relative_at(offset,drift,h,speedEnd,g,hi);
    if (r<=pad || dot(q,q)>(r-pad)*(r-pad)) {
      return vec4f(hi,2.0,lo,ta+dt*clamp(u+w,0.0,1.0));
    }
  }
  // One analytic correction on a shorter chord. Keep both time bounds.
  let early = rain_relative_at(offset,drift,h,speedEnd,g,lo);
  let late = rain_relative_at(offset,drift,h,speedEnd,g,hi);
  if (dot(late,late)>r*r || hi<lo) { return vec4f(hi,2.0,ta,tb); }
  let t = mix(lo,hi,rain_chord_entry(early,late,r));
  // Optional high-accuracy path. The squared distance through order two
  // has an analytic near root. Discard any result outside the bracket.
  let q0 = rain_relative_at(offset,drift,h,speedEnd,g,t);
  let residual = dot(q0,q0)-r*r;
  if (abs(residual)>2.0*r*pad) {
    let v0 = vec3f(drift.x,-speedEnd-g*t,drift.y);
    let approach = -dot(q0,v0);
    let curvature = dot(v0,v0)-g*q0.y;
    let d = approach*approach-curvature*residual;
    if (approach>0.0 && d>=0.0) {
      let adjusted = t+residual/(approach+sqrt(d));
      if (adjusted>=lo && adjusted<=hi) {
        let q1 = rain_relative_at(offset,drift,h,speedEnd,g,adjusted);
        if (abs(dot(q1,q1)-r*r)<abs(residual)) {
          return vec4f(adjusted,1.0,lo,hi);
        }
      }
    }
  }
  return vec4f(t,1.0,lo,hi);
}

`
const contactBase=`  // The obstacle shortens the visible flight only. The seed, birth time,
  // floor hit and the entire next event keep their original phase.
`
const roofBase=`  let floorHeight=ground;
  var onSphere=false;
`
const contactSphere=`  let center=vec3f($sphereX,$sphereY,$sphereZ);
  let r=clamp($sphereRadius,0.,4000.);
  let floorHeight=ground;
  var onSphere=false;
  if(r>0.){
    let contact=rain_sphere(hit,drift,ground,height,speed,gravity,impactSpeed,flight,center,r);
    if(contact.y==3.){return o;}
    if(contact.y==1.){
      let cut=contact.x;
      onSphere=true;
      age=age-cut;
      if(age>=wet){return o;}
      hit=hit+cut*drift;
      ground=ground-cut*(impactSpeed+.5*gravity*cut);
      impactSpeed=impactSpeed+gravity*cut;
      flight=flight+cut;
    }
  }
`
// A roof is a horizontal disk or an axis-aligned rectangle. The lookup
// uses the parabola at roof height, including drift along both axes.
// Keep the original horizontal impact if the drop misses the footprint.
const roofFns=`
fn rain_under(q:vec2f,halfSize:vec2f)->bool {
  if(halfSize.y>0.){return all(abs(q)<=halfSize);}
  return dot(q,q)<=halfSize.x*halfSize.x;
}
fn rain_roof(hit:vec2f,drift:vec2f,ground:f32,top:f32,speed:f32,
             gravity:f32,impactSpeed:f32,roof:vec3f,halfSize:vec2f)->f32{
  if(halfSize.x<=0. || roof.y<=ground || roof.y>top){return 0.;}
  let speedAtRoof=sqrt(speed*speed+2.*gravity*(top-roof.y));
  let cut=-2.*(roof.y-ground)/(impactSpeed+speedAtRoof);
  return select(0.,cut,rain_under(hit+cut*drift-roof.xz,halfSize));
}
`
const contactRoof=`  let roof=vec3f($roofX,$roofY,$roofZ);
  let halfSize=clamp(vec2f($roofRadius,$roofDepth),vec2f(0.),vec2f(4500.));
  // After a sphere hit, only a roof above that contact can be first.
  let roofCut=rain_roof(hit,drift,ground,floorHeight+height,speed,gravity,impactSpeed,roof,halfSize);
  let onRoof=roofCut<0.;
  if(onRoof){
    onSphere=false;
    age=age-roofCut;
    if(age>=wet){return o;}
    hit=hit+roofCut*drift;
    ground=roof.y;
    impactSpeed=impactSpeed+gravity*roofCut;
    flight=max(0.,flight+roofCut);
  }
`
const roofEdge=`      if(onRoof && !rain_under(rainAt-roof.xz,halfSize)){return o;}
`
const response=`    if(onSphere){
      let impact=vec3f(hit.x,ground,hit.y);
      let radial=impact-center;
      let normal=radial*inverseSqrt(max(1.e-10,dot(radial,radial)));
      let t=max(0.,age-select(0.,lag,spray));
      let q=normal.y*normal-vec3f(0.,1.,0.);
      let sine=length(q);
      let phi=h(i,853u)*2.*PI;
      let e=vec3f(cos(phi),0.,sin(phi));
      let axis=select(e,q/max(.00001,sine),sine>.00001);
      let glintLight=.26*exp(-age*55.);
      if(spray){
        // A short ballistic rebound into the exterior half-space.
        let side=e-normal*dot(e,normal);
        let rebound=(87.+95.*h(i,857u))*side+normal*(.065+.055*mass)*impactSpeed;
        let delta=t*rebound-vec3f(0.,.5*gravity*t*t,0.);
        o.p=center+normal*r+delta;
        if(dot(normal,delta)<0. || o.p.y<floorHeight){return o;}
        o.w=light*(.28*exp(-t*18.)+glintLight);
      }else{
        // A small rolling bead on the meridian, never below the floor.
        let speedAlong=14.+68.*sine+43.*h(i,859u);
        let theta=min(acos(clamp(-normal.y,-1.,1.)),t*(speedAlong+t*gravity*.13)/max(1.,r));
        let path=normal*cos(theta)+axis*sin(theta);
        o.p=center+r*path;
        if(o.p.y<floorHeight){return o;}
        o.w=light*(glintLight+.069*sm((wet-t)/wet));
      }
      o.r=o.w*.65;o.k=o.w*.42;
      return o;
    }
`
const guard=`  if(r>0. && dot(o.p-center,o.p-center)<r*r){
    o.w=0.;o.r=0.;o.k=0.;
  }
`
const runoffFns=`
// Reserve a fixed fraction of point addresses for intercepted events.
// Rebuild each event from its original stream and turn. Interleave as
// many turns as needed for long drops. Primary flights keep their phase.
fn rain_runoff(i:u32,P:u32,id:u32,mass:f32,speed:f32,gravity:f32,height:f32,
               impactSpeed:f32,flight:f32,wet:f32,period:f32,cycle:f32,
               extent:vec2f,ground:f32,drift:vec2f)->R{
  var o:R;
  let roof=vec3f($roofX,$roofY,$roofZ);
  let halfSize=clamp(vec2f($roofRadius,$roofDepth),vec2f(0.),vec2f(4500.));
  let top=ground+height;
  if(halfSize.x<=0. || roof.y<=ground || roof.y>top){return o;}
  let speedAtRoof=sqrt(speed*speed+2.*gravity*(top-roof.y));
  let cut=-2.*(roof.y-ground)/(impactSpeed+speedAtRoof);
  let fall=sqrt(2.*(roof.y-ground)/gravity);
  let flow=clamp($runoff,120.,6000.);
  let hold=.055+.1*(1.-mass);
  let lanes=max(1.,ceil((length(halfSize)/flow+hold+fall+wet)/period));
  let lane=min(lanes-1.,floor(h(i,828u)*lanes));
  let now=floor(cycle);
  let elapsed=fract(cycle)*period-flight-cut;
  let latest=now-select(0.,1.,elapsed<0.);
  let turn=lane+lanes*floor((latest-lane)/lanes);
  let age=elapsed+(now-turn)*period;
  let runoffEvent=id^(u32(i32(turn))*2654435761u);
  let xz=vec2f(h(runoffEvent,813u),h(runoffEvent,814u))-.5;
  let q=xz*extent+cut*drift-roof.xz;
  if(!rain_under(q,halfSize)){return o;}

  // Radial flow over a slightly crowned cover. An exactly central
  // impact uses a direction shared by every point in the event.
  var dir=q;
  if(dot(dir,dir)<1e-12){
    let a=2.*PI*h(runoffEvent,831u);
    dir=vec2f(cos(a),sin(a));
  }
  var normal=dir*inverseSqrt(dot(dir,dir));
  var edge=halfSize.x*normal;
  if(halfSize.y>0.){
    let ratio=abs(dir)/halfSize;
    edge=dir/max(ratio.x,ratio.y);
    normal=select(vec2f(0.,sign(dir.y)),vec2f(sign(dir.x),0.),ratio.x>=ratio.y);
  }
  let slide=length(edge-q)/flow;
  let release=slide+hold;
  let touch=age-(release+fall);
  if(age<0. || touch>=wet){return o;}

  // Start at rest below the lip. Remove any inward normal component
  // from the wind so an upwind edge never sheds water under the roof.
  let tangent=drift-normal*min(0.,dot(normal,drift));
  let velocity=normal*(16.+14.*mass)+.35*tangent;
  let gate=sm((clamp($intensity,0.,1.)-.96*h(runoffEvent,815u))*25.);
  let field=sm((.5-max(abs(xz.x),abs(xz.y)))*10.);
  let power=gate*field*(.21+.79*mass)*(.58+1.6*pow(h(runoffEvent,816u),6.))*min(3.,lanes);
  let tail=h(i,817u)*h(i,817u);
  let lag=tail*min(clamp($trail,0.,.12),.45*fall);
  if(touch<lag){
    let t=max(0.,age-lag);
    let sheetAt=mix(q,edge,sm(t/max(1e-8,slide)));
    let air=clamp(t-release,0.,fall);
    let spot=roof.xz+sheetAt+.5*velocity*air*(air/fall);
    let y=max(ground,roof.y-.5*gravity*air*air);
    o.p=vec3f(spot.x,y,spot.y);
    let gain=power*sm(42.*t)*(1.-.82*tail);
    o.w=gain*.172;
    o.r=gain*.128;
    o.k=gain*.086;
  }else{
    // One new accent on the floor, sampled at the second contact.
    // Only the age of this ring (at most wet) needs inverse score time.
    let center=roof.xz+edge+.5*velocity*fall;
    let a=h(i,826u)*2.*PI;
    let radius=touch*(104.+45.*mass)/(1.+.95*touch);
    let point=center+radius*vec2f(cos(a),sin(a));
    if(rain_under(point-roof.xz,halfSize)){return o;}
    o.p=vec3f(point.x,ground,point.y);
    let gain=select($splash,$contactLight,$contactLight>=0.);
    let kick=musica(rv_score_time(P,tt-touch,touch),0);
    let light=power*clamp(gain,0.,1.)*(1.+clamp($accent,0.,2.)*kick)*sm((wet-touch)/(.85*wet));
    let ring=clamp($rings,0.,1.)*sm(90.*touch);
    o.w=light*(.13*exp(-touch*67.)+.059*ring);
    o.r=light*.042*ring;
    o.k=light*.153*ring;
  }
  return o;
}
`
const runoffBranch=`  if($runoff>0. && h(i,827u)<.24){
    return rain_runoff(i,P,id,mass,speed,gravity,height,impactSpeed,flight,wet,
                       period,cycle,extent,ground,drift);
  }
`
function program(sphere,roof,relief=false,runoff=false){
 const obstacle=sphere||roof||relief
 const bind=obstacle?'var':'let'
 const contact=(obstacle?contactBase:'')+(sphere?contactSphere:obstacle?roofBase:'')+(roof?contactRoof:'')+(relief?contactRelief:'')
 return (sphere?intersection:'')+(roof?roofFns:'')+(runoff?runoffFns:'')+(relief?reliefWGSL:'')+`fn w_rain(i:u32,P:u32)->R{
  var o:R;
  let streams=u32(clamp(floor($drops),32.,24000.));
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=seed+min(streams-1u,u32(h(i,810u)*f32(streams)));
  let mass=h(id,811u);
  let speed=clamp($speed,40.,4000.)*(.65+.65*mass);
  let gravity=clamp($gravity,100.,8000.);
  let height=clamp($height,50.,6000.);
  ${bind} impactSpeed=sqrt(speed*speed+2.*gravity*height);
  ${bind} flight=2.*height/(impactSpeed+speed);
  let wet=.36+.23*mass;
  let period=flight+wet;
  let cycle=$clock/period+h(id,812u);
  ${bind} age=fract(cycle)*period-flight;
  // A new landing site only when the previous ripples have gone dark.
  let rainEvent=id^(u32(i32(floor(cycle)))*2654435761u);
  let xz=vec2f(h(rainEvent,813u),h(rainEvent,814u))-.5;
  let extent=vec2f(clamp($width,100.,9000.),clamp($depth,100.,8000.));
  ${bind} hit=xz*extent;
  ${bind} ground=clamp($floorY,-3000.,3000.);
  let drift=vec2f(clamp($wind,-2400.,2400.),clamp($windZ,-2400.,2400.))*(1.12-.24*mass);
${runoff?runoffBranch:""}  let rainGate=sm((clamp($intensity,0.,1.)-.96*h(rainEvent,815u))*25.);
  let edge=sm((.5-max(abs(xz.x),abs(xz.y)))*10.);
  let glint=h(rainEvent,816u);
  let power=rainGate*edge*(.21+.79*mass)*(.58+1.6*pow(glint,6.));
  let ray=h(i,817u);
  let tail=ray*ray;
${contact}  let lag=tail*min(clamp($trail,0.,.12),.45*flight);
  let spray=h(i,818u)<.24;
  if(age<0. || (spray && age<lag)){
    // The head and the trail use the very same parabola, sampled at
    // different times. Y reaches contact exactly at local time zero.
    let t=max(-flight,age-lag);
    let rainAt=hit+t*drift;
    let y=max(0.,-t*(impactSpeed+.5*gravity*t));
    let radius=(.34+.87*mass)*sqrt(h(i,819u))*(1.-tail);
    let a=h(i,820u)*2.*PI;
    let spot=rainAt+radius*vec2f(cos(a),sin(a));
    o.p=vec3f(spot.x,ground+y,spot.y);
    let light=power*sm((flight+t)*10.)*(1.-.91*tail);
    o.w=light*.15;
    o.r=light*.078;
    o.k=light*(.045+.088*tail);
  }else{
    let gain=select($splash,$contactLight,!spray && $contactLight>=0.);
    let response=clamp(gain,0.,1.)*(1.+clamp($accent,0.,2.)*musica(rv_score_time(P,tt-age,age),0));
    let light=power*response;
${relief?responseRelief:""}${sphere?response:""}    if(spray){
      // A handful of coherent ballistic jets per impact. Fade each jet
      // before its second contact and never emit below the ground.
      let jet=rainEvent^(min(8u,u32(h(i,821u)*9.))*2246822519u);
      let a=h(jet,822u)*2.*PI;
      let t=max(0.,age-lag);
      let life=min(wet-.13,2.*impactSpeed*(.045+.095*h(jet,823u))/gravity);
      let rise=.5*gravity*t*max(0.,life-t);
      let velocity=vec2f(cos(a),sin(a))*(62.+130.*h(jet,824u))+.18*drift;
      let rainAt=hit+min(t,life)*velocity;
      o.p=vec3f(rainAt.x,ground+rise,rainAt.y);
      let w=light*sm((life-t)/(.42*life))*(1.-.54*tail);
      o.w=.21*w;
      o.r=.16*w;
      o.k=.04*w;
    }else{
      // Two circular wavefronts share a fixed centre on the XZ plane.
      let echo=h(i,825u)<.21;
      let t=max(0.,age-select(0.,.062,echo));
      let a=h(i,826u)*2.*PI;
      let radius=t*(104.+45.*mass)/(1.+.95*t);
      let rainAt=hit+vec2f(cos(a),sin(a))*radius;
${roof?roofEdge:""}      o.p=vec3f(rainAt.x,ground,rainAt.y);
      let w=light*sm((wet-age)/(.85*wet));
      let ripple=clamp($rings,0.,1.)*sm(90.*t)*select(1.,.52,echo);
      let flash=select(.075*exp(-age*87.),0.,echo);
      o.w=w*(flash+.047*ripple);
      o.r=w*.024*ripple;
      o.k=w*.108*ripple;
    }
  }
${sphere?guard:""}${relief?guardRelief:""}  return o;
}`
}
const full=program(true,true),sphereOnly=program(true,false)
const roofOnly=program(false,true),flat=program(false,false)
const mapped=[program(false,false,true),program(true,false,true),program(false,true,true),program(true,true,true)]

// A drop is a group of point samples, identified independently of screen
// neighbours. Reconstruct the whole flight backwards from a fixed impact.
export default {
  name:'rain',
  takes:['relief'],
  about:'Rain in depth. Weighted drops, wind streaks, ballistic spray and spreading rings on a horizontal plane, with optional fixed sphere and disk or rectangular roof. Optional runoff flows to the edge and falls to the floor. Vertical rain can strike one static model via relief. Animate intensity. Keep the flight parameters fixed within a take.',
  camera:{distance:1750,lens:1350,tilt:11,turn:7,focus:1750},
  light:{exposure:1.28,glow:.31,whiteGlow:.08},
  set:{
    seed:[19,'fixed identity, integer 0–65535'],
    intensity:[.67,'fraction of active rain streams, 0–1'],
    drops:[4900,'independent streams, integer 32–24000'],
    width:[2280,'width of impact field, 100–9000'],
    depth:[1960,'extent along Z, 100–8000'],
    height:[1620,'fall above ground, 50–6000'],
    floorY:[-415,'local contact plane Y, -3000 to 3000'],
    speed:[880,'initial descent, 40–4000 units/s'],
    gravity:[1540,'downward acceleration, 100–8000 units/s²'],
    wind:[170,'drift along X, -2400 to 2400 units/s'],
    windZ:[-36,'drift along Z, -2400 to 2400 units/s'],
    trail:[.032,'length of exposure in seconds, 0–0.12'],
    splash:[.72,'light of contact, spray and rings, 0–1'],
    rings:[.82,'surface ring light, 0–1'],
    accent:[.58,'kick light retained at the moment of contact, 0–2'],
    sphereX:[0,'fixed spherical obstacle centre X in local units'],
    sphereY:[0,'fixed spherical obstacle centre Y in local units'],
    sphereZ:[0,'fixed spherical obstacle centre Z in local units'],
    sphereRadius:[0,'0 disabled, otherwise radius up to 4000 local units'],
    roofX:[0,'horizontal shelter centre X in local units'],
    roofY:[360,'horizontal shelter height in local units'],
    roofZ:[0,'horizontal shelter centre Z in local units'],
    roofRadius:[0,'0 disabled, disk radius or rectangle half width up to 4500'],
    roofDepth:[0,'0 for disk, positive rectangle half depth up to 4500'],
    clock:['T','simulation seconds. A linked pool inherits this clock. For a held impact use accent:0 on both layers'],
    contactLight:[-1,'contact and rings independent of flying spray, 0–1. Negative inherits splash'],
    runoff:[0,'0 disabled. Mean flow speed on a fixed roof, 120–6000 units/s. The stream can fall a second time from the rim. Use 900 and a fixed intensity for steady flow. Incompatible with sphere, relief or rainLink.']
  },
  wgsl:mapped[3],
  liveWithRain:()=>program(true,true,true,true),
  shaderFor(sets){
    const sphere=sets.some(s=>(s.sphereRadius??0)!==0)
    const roof=sets.some(s=>(s.roofRadius??0)!==0)
    if(sets.some(s=>(s.runoff??0)!==0))return program(sphere,true,sets.some(s=>s.relief!=null),true)
    if(sets.some(s=>s.relief!=null))return mapped[Number(sphere)+2*Number(roof)]
    return sphere?(roof?full:sphereOnly):(roof?roofOnly:flat)
  }
}

// A runoff bead may outlive its original stream turn. Keep the stream,
// roof and wind fixed so that a turn always reconstructs the same path.
export function checkRunoff(layers,where=''){
  for(const rain of layers){
    if(rain.B.name!=='rain'||rain.set.runoff===0)continue
    const s=rain.set
    const fail=reason=>{throw Error(where+'rain.runoff: '+reason)}
    if(!Number.isFinite(s.runoff)||s.runoff<120||s.runoff>6000)
      fail('use 0 to disable or a fixed roof flow speed of 120..6000')
    if(s.sphereRadius!==0||rain.given?.relief!==undefined)
      fail('requires a roof and a floor without sphereRadius or relief')
    if(layers.some(l=>l.B.name==='ripples'&&l.set.rainLink!==0))
      fail('disable ripples.rainLink')
    for(const k of ['seed','drops','width','depth','height','speed','gravity',
                     'wind','windZ','floorY','roofX','roofY','roofZ','roofRadius','roofDepth']){
      if(!Number.isFinite(s[k]))fail('requires fixed '+k)
    }
    const floor=Math.min(3000,Math.max(-3000,s.floorY))
    const height=Math.min(6000,Math.max(50,s.height))
    if(!(s.roofRadius>0&&s.roofRadius<=4500&&s.roofDepth>=0&&s.roofDepth<=4500))
      fail('use 0 < roofRadius <= 4500 and 0 <= roofDepth <= 4500')
    if(!(s.roofY>floor&&s.roofY<=floor+height))
      fail('roofY must be above floorY and within the rain height')
  }
}
