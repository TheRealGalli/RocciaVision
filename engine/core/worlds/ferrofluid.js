// Reversible magnetic relief on a finite pool. Every material point keeps
// its rest address. An analytic peak and its annular trough exchange equal
// volumes, including when a pole leans the tip off its axis.
export default {
  name:'ferrofluid',
  about:'A reflective liquid disk. One or two moving poles lift a hexagonal bed of spikes. Sound travels from the orbit centre, swells the peaks, then releases them. Field zero lays the surface to rest.',
  camera:{distance:1870,lens:1350,tilt:24,turn:-12,focus:1870},
  light:{exposure:1.28,glow:.24,whiteGlow:.055,tone:1},
  set:{
    intensity:[1,'light of the liquid, 0–3'],
    seed:[41,'fixed material identity, integer 0–65535'],
    level:[-105,'surface rest level on local Y'],
    radius:[540,'pool radius in scene units, 80–3500'],
    pitch:[137,'fixed distance between spikes, 32–800, capped at 0.9 pool radius'],
    height:[258,'peak lift in scene units, 0–3.5 times pitch'],
    sharpness:[.39,'0 broad domes, 1 narrow rounded tips'],
    field:[1,'strength of both poles, 0 flat to 1.5'],
    threshold:[.13,'onset pressure for peaks, 0–0.85'],
    originX:[0,'orbit centre X and impulse origin'],
    originZ:[0,'orbit centre Z and impulse origin'],
    reach:[278,'radius of influence of a pole, 32–5000'],
    orbit:[177,'distance of each pole from the centre, 0–5000'],
    phase:[{speed:.66},'azimuth in radians. A number holds the poles still'],
    secondPole:[.82,'relative strength of the opposing pole, 0–1'],
    pull:[.82,'lean of the peak towards its attracting poles, 0–1'],
    pulse:[.78,'response amplitude to the selected score track, 0–2'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    speed:[1220,'impulse speed in local units per second, 100–12000'],
    relax:[.31,'seconds of extra pulse memory including a soft recoil, 0.08–1.5'],
    polish:[.66,'soft to crisp reflections, 0–1'],
    cardAngle:[-43,'azimuth of the reflected strip lights in degrees'],
    edge:[1,'rounded outer lip, 0–1']
  },
  wgsl:`
// Staggered rows are the union of two rectangular grids. Each bump is
// supported strictly within its own hexagon. The nearest-centre tie has
// zero relief and zero slope on either side.
fn ferro_cell(q:vec2f,pitch:f32)->vec2f{
  let unit=vec2f(pitch,pitch*1.73205081);
  let a=round(q/unit)*unit;
  let b=(round(q/unit-.5)+.5)*unit;
  let da=q-a;
  let db=q-b;
  return select(a,b,dot(db,db)<dot(da,da));
}
// A finite causal filter of a 60 Hz track, plus a small signed recoil.
// No previous framebuffer or simulation state is needed on a seek.
fn ferro_sample(t:f32,k:i32)->f32{
  return sm(60.*t)*clamp(musica(t,k),0.,1.);
}
fn ferro_pulse(t:f32,k:i32,r:f32)->f32{
  if(t<=0.){return 0.;}
  return .11*ferro_sample(t,k)+.30*ferro_sample(t-.16*r,k)
         +.35*ferro_sample(t-.35*r,k)+.24*ferro_sample(t-.58*r,k)
         -.12*ferro_sample(t-r,k);
}
fn w_ferrofluid(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp(floor($seed),0.,65535.))*1664525u;
  let id=i^seed;
  let pool=clamp($radius,80.,3500.);
  let pitch=min(.9*pool,clamp($pitch,32.,800.));
  let azimuth=h(id,973u)*2.*PI;
  let rho=pool*sqrt(h(id,974u));
  let home=rho*vec2f(cos(azimuth),sin(azimuth));
  let lip=(rho/pool-.9375)*16.;
  let lipPower=clamp($edge,0.,1.);
  var q=home;
  var y=clamp($level,-10000.,10000.)-.028*pool*lipPower*sm(lip);
  var slope=home/max(.001,rho)*(-2.688*lipPower*max(0.,lip*(1.-lip)));
  var area=1.;
  var tip=0.;
  let centre=ferro_cell(home,pitch);
  let span=pitch*.477;
  let raw=(home-centre)/span;
  let radius2=dot(raw,raw);
  // Fade a complete cell as it approaches the rim, never clip its trough.
  let margin=sm((.9375*pool-length(centre)-span)/(.19*pitch));
  let lift=clamp($height,0.,3.5*pitch);
  if(radius2<1. && margin>0. && $field>0. && lift>0.){
    let pivot=clamp(vec2f($originX,$originZ),vec2f(-10000.),vec2f(10000.));
    let offset=clamp($orbit,0.,5000.)*vec2f(cos($phase),sin($phase));
    let reach=clamp($reach,32.,5000.);
    let da=(pivot+offset-centre)/reach;
    let db=(pivot-offset-centre)/reach;
    let wa=exp(-dot(da,da));
    let wb=clamp($secondPole,0.,1.)*exp(-dot(db,db));
    let pressure=wa+wb-wa*wb;
    let d=length(centre-pivot);
    var motion=0.;
    if($pulse>0.){
      let arrival=tt-d/clamp($speed,100.,12000.);
      let lag=clamp($relax,.08,1.5);
      motion=clamp($pulse,0.,2.)*ferro_pulse(arrival,i32(clamp(round($track),0.,4.)),lag);
    }
    let drive=clamp($field,0.,1.5)*pressure*(1.+motion/(1.+d/reach));
    let x=max(0.,drive-clamp($threshold,0.,.85));
    let amplitude=margin*x*x/(.26+x*x);
    // Concentrate the same samples under a rising tip. The Jacobian of
    // this radial map is positive and compensates the density in shading.
    let m=.62*amplitude*sm(lift/pitch);
    let b=1.-radius2;
    let factor=1.-m*b*b*b;
    let delta=raw*factor;
    let s=dot(delta,delta);
    let v=1.-s;
    let v2=v*v;
    let alpha=5.*clamp($sharpness,0.,1.);
    let inv=1./(1.+alpha*s);
    // Height is d/ds of s*(1-s)^3/(1+alpha*s). The primitive
    // vanishes at both ends, and d(area) in this disk is pi*span² ds.
    let poly=1.-4.*s-3.*alpha*s*s;
    let peak=v2*inv*inv*poly;
    let deriv=v*inv*inv*((-4.-6.*alpha*s)*v-2.*(1.+alpha)*inv*poly);
    let pull=da*wa+db*wb;
    let lean=pull*inverseSqrt(.15+dot(pull,pull))*(.32*amplitude*clamp($pull,0.,1.)*sm(lift/pitch));
    // The lean is a rank-one map with determinant >= 1 - .32 * 1.718.
    // Its odd term integrates to zero against the radial height.
    let det=1.-6.*v2*dot(lean,delta);
    let h0=lift*amplitude;
    q=home+span*(raw*(factor-1.)+lean*(v*v2));
    y+=h0*peak;
    slope=delta*(2.*h0*deriv/(det*span));
    area=factor*(factor+6.*m*radius2*b*b)*det;
    tip=amplitude*max(0.,peak);
  }
  o.p=vec3f(q.x,y,q.y);
  // Reflect the studio in world space even if the whole layer is rotated.
  let angles=p(P+3u).xyz;
  let scale=p(P+1u).y;
  let eye=p(2u).xyz-p(P+2u).xyz-giro(o.p*scale,angles);
  let view=eye*inverseSqrt(max(1.e-8,dot(eye,eye)));
  let lengthN=sqrt(1.+dot(slope,slope));
  let n=giro(vec3f(-slope.x,1.,-slope.y)/lengthN,angles)*select(1.,-1.,scale<0.);
  let facing=clamp(dot(n,view),0.,1.);
  let reflected=reflect(-view,n);
  let angle=$cardAngle*PI/180.;
  let tangent=vec3f(cos(angle),0.,-sin(angle));
  let horizontal=dot(reflected,tangent);
  let depth=dot(reflected,vec3f(sin(angle),0.,cos(angle)));
  let polish=clamp($polish,0.,1.);
  let strip=exp(-mix(9.,42.,polish)*horizontal*horizontal);
  let key=strip*sm(2.4*(depth-.12))*sm(3.2*(reflected.y+.36));
  let rim=strip*sm(2.4*(-depth-.08))*(.36+.64*sm((.79-abs(reflected.y))*5.));
  let bar=exp(-mix(20.,95.,polish)*pow(abs(reflected.y-.62),2.));
  let edgeLight=pow(1.-facing,3.);
  let cover=sm(facing*9.);
  let jac=area*lengthN;
  let projected=jac*mix(.19,1.,facing);
  let count=1458000.*U*U/f32(NP);
  let share=min(3.,1./max(.01,p(P+1u).w));
  let gain=clamp($intensity,0.,3.)*count*share*cover*min(5.,projected);
  o.w=gain*(.014+.47*key+.066*bar+.099*edgeLight+.06*tip);
  o.r=gain*(.022+.14*key+.082*tip+.055*bar);
  o.k=gain*(.011+.24*rim+.095*edgeLight);
  return o;
}`
}
