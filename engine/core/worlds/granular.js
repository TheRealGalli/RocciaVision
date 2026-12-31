// Fixed material labels in [0,1] index equal volumes, never screen neighbours.
// The same point drains, falls, rolls out along one sloping shell, then sleeps.
// No recurrent state, storage buffers, loops, textures, or per-frame spawning.
export default {
  name:'granular',
  about:'One measured pour from a tapered hopper. Grains cross a throat, fall onto a growing flat-topped cone and cascade to permanent resting sites. Scrub or reverse flowTime. Hold geometry and duration fixed during each transfer.',
  camera:{distance:1750,lens:1510,tilt:9,turn:20,focus:1750},
  light:{exposure:1.28,glow:.17,whiteGlow:.025},
  set:{
    seed:[57,'fixed grain identity, integer 0–65535'],
    radius:[355,'outer radius of the finished pile, 60–1200 units'],
    mouth:[.098,'outlet radius / finished pile radius, 0.045–0.32'],
    funnel:[.92,'upper rim radius / finished pile radius, 0.7–1.6'],
    angle:[34,'slope of the deposit from horizontal, 15–47 degrees'],
    floorY:[-382,'local floor height, -2500 to 2500'],
    gap:[480,'outlet above floor, 100–3500 units, with minimum clearance above the final pile'],
    duration:[8,'seconds to empty the upper chamber, 2–90'],
    gravity:[1600,'acceleration in free flight, 80–6000 units/s²'],
    slide:[.91,'seconds for the last shell to settle, 0.02–3'],
    avalanche:[.82,'sector-dependent surges along the slope, 0–1'],
    twist:[.68,'azimuthal deflection during draining and spreading, -3 to 3 radians'],
    pulse:[.65,'delayed kick illuminates the moving front, 0–2'],
    bright:[.96,'overall gain, 0–4'],
    flowTime:[{speed:1},'simulation seconds, use integrated speed to vary tempo or a fixed value to seek']
  },
  wgsl:`fn w_granular(i:u32,P:u32)->R{
  var o:R;
  let id=i^(u32(clamp($seed,0.,65535.))*1664525u);
  let q=h(id,961u);
  let rho=sqrt(h(id,962u));
  let az=2.*PI*h(id,963u);
  let radius=clamp($radius,60.,1200.);
  let mouth=clamp($mouth,.045,.32);
  let funnel=clamp($funnel,.7,1.6);
  let slope=tan(clamp($angle,15.,47.)*PI/180.);
  let floorY=clamp($floorY,-2500.,2500.);
  let gap=max(clamp($gap,100.,3500.),slope*radius*(1.-mouth)+.12*radius);
  let duration=clamp($duration,2.,90.);
  let gravity=clamp($gravity,80.,6000.);
  let twist=clamp($twist,-3.,3.);
  let clock=max(0.,$flowTime);
  let released=clamp(clock/duration,0.,1.);
  let dt=clock-q*duration;
  let m3=mouth*mouth*mouth;
  let bulk=slope*radius*(1.-m3);
  let neck=mouth*radius;
  var radial=rho*neck;
  var y=gap;
  var phi=az;
  var coat=0.;
  var shade=1.;
  var glow=0.;
  var moving=0.;
  if(dt<0.){
    // Integrate pi*r(y)^2 in the upper frustum, then invert that cubic
    // volume coordinate. Its first derivative fixes the throat velocity.
    let f3=funnel*funnel*funnel;
    let v=max(0.,q-released);
    let r=clamp(pow(mix(m3,f3,v),1./3.),mouth,funnel);
    let u=(r-mouth)/(funnel-mouth);
    let hopper=bulk/(funnel*funnel+mouth*funnel+mouth*mouth);
    y=gap+u*hopper;
    radial=rho*radius*r;
    phi=az-twist*u*u;
    let wall=exp(-19.*(1.-rho));
    let cap=exp(-21.*(1.-q));
    let rim=exp(-45.*u);
    shade=.58+.42*cos(phi-.48);
    coat=.012+.16*wall+.099*cap+.067*rim;
  }else{
    // At material label q the lower volume is q times the whole.
    // The outlet disc lands on a flat crown of the same radius.
    let shell=radius*clamp(pow(mix(m3,1.,q),1./3.),mouth,1.);
    let crown=(shell-neck)*slope;
    let v0=bulk/(3.*mouth*mouth*duration);
    let fallGap=gap-crown;
    let flight=2.*fallGap/(v0+sqrt(v0*v0+2.*gravity*fallGap));
    if(dt<flight){
      y=gap-dt*(v0+.5*gravity*dt);
      moving=1.;
      coat=.081+.035*(1.-dt/flight);
      shade=.65+.35*cos(phi-.48);
    }else{
      let age=dt-flight;
      let fraction=(shell-neck)/(radius-neck);
      let settle=clamp($slide,.02,3.)*sqrt(max(.001,fraction));
      let u=clamp(age/settle,0.,1.);
      let s=sm(u);
      let strength=.96*clamp($avalanche,0.,1.);
      // A monotone pulse with fixed endpoints. Phase is coherent across
      // sectors, so neighbouring grains surge together rather than jitter.
      let phase=4.*az+9.*fraction;
      let front=clamp(s+strength*(sin(phase)-sin(phase+2.*PI*s))/(2.*PI),0.,1.);
      let progress=select(front,1.,u>=1.);
      radial=rho*mix(neck,shell,progress);
      phi=az+twist*progress*fraction;
      y=slope*max(0.,shell-max(neck,radial));
      moving=4.*u*(1.-u);
      let skin=exp(-22.*max(0.,released-q));
      let runout=exp(-23.*(1.-rho));
      coat=.013+.21*skin+.037*runout+.096*moving;
      shade=mix(.65+.35*cos(phi-.48),.85,1.-sm((radial-neck)/max(1.,.04*radius)));
      glow=exp(-age*18.);
    }
  }
  let xz=radial*vec2f(cos(phi),sin(phi));
  o.p=vec3f(xz.x,floorY+max(0.,y),xz.y);
  // Sound changes illumination only. The geometric clock is independent.
  let delay=(max(0.,gap-y)+radial)/1520.;
  let kick=clamp($pulse,0.,2.)*musica(tt-delay,0);
  let mineral=h(id,964u);
  let sparkle=pow(h(id,965u),13.);
  let gain=clamp($bright,0.,4.)*min(3.,1./max(.01,p(P+1u).w));
  let light=gain*coat*shade*(.57+1.64*sparkle+.43*mineral)*(1.+moving*kick+.64*glow);
  o.w=light*(.34+.42*sparkle);
  o.r=light*(.39+.65*mineral);
  o.k=light*(.07+.39*(1.-mineral)+.38*glow);
  return o;
}`
}
