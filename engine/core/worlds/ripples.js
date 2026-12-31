import {jetImpactWGSL,jetLinkControl} from '../jet-impact.js'
// Fixed XZ samples in a pool. At most four recent impacts and no history buffer.
// Positive rainLink selects a one-based range of stream IDs in the rain world.
const program=(timed,separate,globalTime,jetLinked=false)=>`
struct RvRipple{
  hit:vec2f,
  age:f32,
  since:f32,
  period:f32,
  flight:f32,
  speed:f32,
  power:f32,
}

// In linked mode reproduce rain's mass, cycle, hit, edge and intensity gate.
// During a falling phase the last ripple still belongs to the preceding event.
fn rv_ripple_event(j:u32,count:u32,seed:u32,extent:vec2f,time:f32,link:u32,P:u32)->RvRipple{
  let paired=link==0u && count==2u;
  let id=seed+j+max(link,1u)-1u;
  let mass=h(select(id,seed,paired),811u);
  let speed=clamp($speed,40.,4000.)*(.65+.65*mass);
  let gravity=clamp($gravity,100.,8000.);
  let height=clamp($height,50.,6000.);
  let impactSpeed=sqrt(speed*speed+2.*gravity*height);
  let flight=2.*height/(impactSpeed+speed);
  let wet=.36+.23*mass;
  ${timed?`var period=flight+wet;
  if(link==0u && $interval>0.){
    period=max(flight+.06,min(30.,$interval));
  }`:"let period=flight+wet;"}
  let start=select(.13+f32(j)/f32(count),.13,paired);
  let cycle=time/period+select(start,h(id,812u),link>0u);
  let age=fract(cycle)*period-flight;
  let since=select(age,age+period,age<0.);
  var hit=vec2f(0.);
  var gate=1.;
  if(link>0u){
    let turn=i32(floor(cycle))-select(0,1,age<0.);
    let rainEvent=id^(u32(turn)*2654435761u);
    let xz=vec2f(h(rainEvent,813u),h(rainEvent,814u))-.5;
    hit=xz*extent;
    let rainGate=sm((clamp($intensity,0.,1.)-.96*h(rainEvent,815u))*25.);
    gate=rainGate*sm((.5-max(abs(xz.x),abs(xz.y)))*10.);
  }else if(count>1u){
    let angle=2.*PI*f32(j)/f32(count)+.42*(h(seed,944u)-.5);
    hit=.158*extent*vec2f(cos(angle),sin(angle));
  }
  var power=gate*(.68+.32*mass);
  if(power>0. && $accent>0.){
    power*=1.+clamp($accent,0.,2.)*clamp(musica(${globalTime?"time-since":"rv_score_time(P,select(time,tt,link>0u)-since,since)"},0),0.,1.);
  }
  return RvRipple(hit,age,since,period,flight,impactSpeed,power);
}

// Surface height is a 2D divergence of a compact radial displacement.
// Its signed integral over an uncut packet vanishes. Evaluate the analytic
// gradient in the same pass for lighting. The regularized radius leaves the
// front exactly at waveSpeed * age and avoids division by zero at a source.
fn rv_ripple_wave(delta:vec2f,eventAge:f32,period:f32,power:f32,waveSpeed:f32,lambda:f32)->vec3f{
  let front=eventAge*waveSpeed;
  let r2=dot(delta,delta);
  if(power<=0. || r2>=front*front){return vec3f(0.);}
  let core=.43*lambda;
  let rho=sqrt(r2+core*core);
  let lag=sqrt(front*front+core*core)-rho;
  let inv=1./(2.35*lambda);
  let x=lag*inv;
  if(x<=0. || x>=1.){return vec3f(0.);}
  let k=2.*PI/lambda;
  let a=k*lag;
  let c=cos(a);
  let s=sin(a);
  let w=4.*x*(1.-x);
  let wp=4.*(1.-2.*x)*inv;
  let win=w*w*w;
  let dwin=3.*w*w*wp;
  let ddwin=6.*w*wp*wp-24.*w*w*inv*inv;
  let b=win*c;
  let db=dwin*c-k*win*s;
  let ddb=(ddwin-k*k*win)*c-2.*k*dwin*s;
  let m=r2/(rho*rho);
  let dm=2.*(1.-m)/rho;
  let v=(2.-1.5*m)/rho;
  let dv=-(v+1.5*dm)/rho;
  let fade=sm((period-eventAge)/(.25*period))*exp(-.48*eventAge);
  let strength=power*fade*sqrt(core/rho)/k;
  let lift=strength*(v*b-m*db);
  let dr=strength*((dv-.5*v/rho)*b+(.5*m/rho-v-dm)*db+m*ddb);
  return vec3f(lift,delta*(dr/rho));
}

${jetLinked?jetImpactWGSL:''}fn w_ripples(i:u32,P:u32)->R{
  var o:R;
  let intensity=clamp($intensity,0.,1.);
  if(intensity<=0.){return o;}
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let count=u32(clamp(floor($sources),1.,4.));
  let link=u32(clamp(floor($rainLink),0.,29.));
  let time=${globalTime?"select($clock,tt,link>0u)":"$clock"};
  let extent=vec2f(clamp($width,100.,9000.),clamp($depth,100.,8000.));
  let level=clamp($floorY,-3000.,3000.);
  let waveSpeed=clamp($waveSpeed,60.,2400.);
  let lambda=clamp($wavelength,32.,800.);
  let amplitude=min(.9*lambda,clamp($amplitude,0.,200.));
  let role=h(id,945u);
  let jet=link==0u && role<.027${jetLinked?' && $jetLink==0.':''};
  var q=(vec2f(h(id,946u),h(id,947u))-.5)*extent;
  var airborne=0.;
  var light=0.;
  let gainJet=${separate?"select($splash,$dropLight,role<.005 && $dropLight>=0.)":"$splash"};
  if(jet){
    if(gainJet<=0.){return o;}
    let slot=min(count-1u,u32(h(id,948u)*f32(count)));
    let e=rv_ripple_event(slot,count,seed,extent,time,link,P);
    let gravity=clamp($gravity,100.,8000.);
    let radius=clamp(.092*lambda,6.,19.);
    if(role<.005){
      if(e.age>=0.){return o;}
      let lag=h(id,949u);
      let t=max(-e.flight,e.age-.035*lag*lag);
      let blob=sfera(id,950u)*radius;
      q=e.hit+blob.xz*(1.-.72*lag);
      airborne=max(0.,-t*(e.speed+.5*gravity*t)+blob.y);
      light=.049*sm((e.flight+t)*11.)*sm(-e.age*48.)*(1.-.92*lag);
    }else{
      // Ballistic height relative to the moving surface. Once the jet lands
      // its light vanishes. The subsequent event starts after all jets land.
      let a=h(id,952u)*2.*PI;
      let petal=.5+.5*cos(a*(8.+f32(slot))+.41*f32(slot));
      let shape=(.36+.64*petal*petal)*(.7+.3*h(id,953u));
      let life=min(.78*e.period,2.*e.speed*(.125+.165*shape)/gravity);
      let t=e.since;
      if(t>=life){return o;}
      let outward=(.041+.08*h(id,954u))*e.speed;
      let radial=radius*.54+t*outward;
      q=e.hit+radial*vec2f(cos(a),sin(a));
      airborne=.5*gravity*t*(life-t);
      let fade=sm(t*29.)*sm((life-t)/(.27*life));
      light=.12*fade*(.32+.68*petal)*e.power;
    }
  }
  var field=vec3f(0.);
  ${jetLinked?'if($jetLink>0.){field=rv_jet_wave(q,time,waveSpeed,lambda,P);}else{':''}for(var j=0u;j<count;j++){
    let e=rv_ripple_event(j,count,seed,extent,time,link,P);
    field+=rv_ripple_wave(q-e.hit,e.since,e.period,e.power,waveSpeed,lambda);
  }${jetLinked?'}':''}
  field*=amplitude;
  o.p=vec3f(q.x,level+field.x+airborne,q.y);
  let norm=abs(q/extent);
  let edge=sm((.5-max(norm.x,norm.y))*13.);
  let gain=intensity*edge*1458000.*U*U/f32(NP)*min(3.,1./max(.01,p(P+1u).w));
  let grain=.73+1.31*pow(h(id,955u),4.);
  if(jet){
    let sparkle=light*gain*grain*clamp(gainJet,0.,2.)*f32(count)/3.;
    o.w=.79*sparkle;o.r=.5*sparkle;o.k=.32*sparkle;
    return o;
  }
  // Reflect long off-axis strips on moving slopes in world space.
  let angles=p(P+3u).xyz;
  let scale=p(P+1u).y;
  let eye=p(2u).xyz-p(P+2u).xyz-giro(o.p*scale,angles);
  let view=eye*inverseSqrt(max(1.e-8,dot(eye,eye)));
  let slope=field.yz;
  let area=sqrt(1.+dot(slope,slope));
  let n=giro(vec3f(-slope.x,1.,-slope.y)/area,angles)*select(1.,-1.,scale<0.);
  let facing=clamp(dot(n,view),0.,1.);
  let ray=reflect(-view,n);
  let a=ray.x+.35*ray.z-.18;
  let b=ray.y-.69;
  let c=ray.x-.49*ray.z+.32;
  let key=exp(-92.*a*a)*sm((ray.y+.35)*2.);
  let bar=exp(-166.*b*b);
  let side=exp(-31.*c*c);
  let fresnel=pow(1.-facing,3.);
  let crest=clamp(field.x/max(.001,.29*amplitude),0.,1.);
  let motion=sm(1.7*length(slope));
  let skin=gain*grain*sm(10.*facing)*min(3.,area*(.17+.83*facing))*(.35+.65*motion);
  o.w=skin*(.011+.52*key+.12*bar+.073*fresnel+.13*crest);
  o.r=skin*(.027+.15*key+.116*bar+.16*crest+.075*motion);
  o.k=skin*(.018+.48*side+.092*fresnel+.11*motion);
  return o;
}`

export default {
  name:'ripples',
  about:'A basin of interfering circular impulses. Drops strike the surface and throw a returning crown of spray. To follow rain instead, set rainLink to the first stream (1–29), match its fixed flight and field parameters and leave obstacles disabled.',
  camera:{distance:1810,lens:1350,tilt:29,turn:'-8+16*p',focus:1810},
  light:{exposure:1.26,glow:.26,whiteGlow:.055,pointShoulder:1},
  set:{
    seed:[19,'fixed source identity, integer 0–65535'],
    intensity:[1,'light, 0–1. When linked, match the constant rain intensity'],
    floorY:[-110,'resting level of the pool in local units, -3000 to 3000'],
    width:[1630,'impact field width along X, 100–9000'],
    depth:[1530,'impact field depth along Z, 100–8000'],
    height:[1110,'release height above the pool, 50–6000 units'],
    speed:[380,'initial downward speed, 40–4000 units/s'],
    gravity:[1540,'downward acceleration, 100–8000 units/s²'],
    sources:[3,'number of impact streams, integer 1–4. A pair falls together'],
    amplitude:[76,'wave strength in units, 0–200, capped at 0.9 wavelengths'],
    waveSpeed:[560,'radial speed of the leading edge, 60–2400 units/s'],
    wavelength:[131,'far-field crest spacing, 32–800 units'],
    clock:['T','standalone simulation and impulse time in seconds. Linked mode follows rain time'],
    splash:[.92,'light of independent drops and returning spray, 0–2'],
    accent:[.68,'extra kick strength retained from the instant of impact, 0–2'],
    rainLink:[0,'0 standalone, 1–29 first stream in a separate flat rain layer. Drops and spray come from rain'],
    interval:[0,'seconds between impacts per independent source, 0 automatic, up to 30. At least the flight time plus 60 ms. Linked rain always owns its cadence'],
    dropLight:[-1,'falling drop brightness, 0–2. Negative inherits splash'],
    jetLink:jetLinkControl
  },
  wgsl:program(true,true,false,true),
  shaderFor(sets,{slow=false}={}){
    const timed=sets.some(s=>(s.interval??0)!==0)
    const separate=sets.some(s=>(s.dropLight??-1)!==-1)
    const globalTime=!slow&&sets.every(s=>!s.rainLink||s.clock==='T')
    return program(timed,separate,globalTime,sets.some(s=>(s.jetLink??0)!==0))
  }
}

// Both layers sample the same event identities, without a shared buffer.
// Validate the fully expanded values, after presets, curves and bindings.
export function checkRippleLinks(layers,where){
  for(const pool of layers){
    if(pool.B.name!=='ripples'||pool.set.rainLink===0)continue
    const {rainLink,sources}=pool.set
    const fail=reason=>{throw Error(where+'ripples.rainLink: '+reason)}
    if(!Number.isInteger(rainLink)||rainLink<1||rainLink>29||
       !Number.isInteger(sources)||sources<1||sources>4)
      fail('use fixed rainLink 1..29 and sources 1..4')
    const candidates=layers.filter(l=>l.B.name==='rain')
    if(!candidates.length)fail('add a rain layer in the same act')
    const hits=['seed','intensity','floorY','width','depth','height','speed','gravity']
    const frame=['x','y','z','turn','tilt','roll','scale']
    const fixed=(a,b,key)=>Number.isFinite(a[key])&&a[key]===b[key]
    const matches=candidates.filter(r=>r.set.roofRadius===0&&r.set.sphereRadius===0&&
        hits.every(k=>fixed(pool.set,r.set,k))&&frame.every(k=>fixed(pool.com,r.com,k)))
    if(!matches.length)
      fail('use unobstructed rain with the same fixed seed, intensity, floorY, width, depth, height, speed, gravity and layer transform. Animate light for musical accents.')
    // A linked pool has always ignored its standalone clock. Share the
    // actual expression, including the integration state of a speed object.
    const clock=matches[0].set.clock
    if(matches.some(({set:{clock:c}})=>c!==clock &&
      !(clock?.speed!==undefined && c?.speed===clock.speed && (clock.from??0)===(c.from??0))))
      fail('ambiguous rain layers with different clocks. Give them different seeds.')
    pool.set.clock=clock
  }
}
