// Local Y is up. Deterministic phase, not time stepping: all particles can
// be reconstructed at any shutter sample. No simulation history or textures.
// Isolate the original bed program, including its exact arithmetic,
// when no act requests an annular source. Live acts can select either.
const header=only=>`(i:u32,P:u32)->R {
    var o:R;
    let fuel=clamp($intensity,0.,1.);
    let floorY=clamp($floorY,-10000.,10000.);
    o.p=vec3f(0.,floorY,0.);
    if(fuel<=0.){return o;}
    let seed=u32(clamp($seed,0.,65535.))*1664525u;
    let id=i^seed;
${only?'    if($sparksOnly>=.5 && h(id,910u)>=.018){return o;}\n':''}    let width=clamp($width,30.,3000.);
    let height=clamp($height,40.,4000.)*(.44+.56*fuel);
    let shear=clamp($turbulence,0.,2.);
    let life=clamp($life,.2,8.);
    let time=$phase;
    let az=$windAngle*PI/180.;
    let flow=vec2f(cos(az),sin(az))*clamp($wind,-2000.,2000.);
    let beat=clamp($beat,0.,1.);
`
// Opt-in inertial embers. This path is absent from ordinary bed and ring
// programs. Per unit lifetime u, tau v' + v = wind + B exp(-u/(q tau)) - g tau.
// Wind, launch and hot lift velocities are scaled by the lifetime. The
// effective gravity uses the emitter height and the lifetime squared.
const transport=`// 1 - (1-exp(-x))/x, including the limit at launch.
fn flame_lag(x:f32,decay:f32)->f32{
  if(x<.12){return x*(.5-x*(1./6.-x*(1./24.-x/120.)));}
  return 1.-(1.-decay)/x;
}
fn flame_ember(P:u32,id:u32,j:u32,span:f32,trail:f32,u:f32,base:vec3f,
               jet:vec2f,flow:vec2f,height:f32,impulse:f32,gain:f32)->R{
  var o:R;
  // Change the launch only when this portion of the trail has faded.
  let turnNumber=floor($phase/span+h(j,914u)-trail*.045);
  let key=j^(bitcast<u32>(i32(turnNumber))*2654435761u);
  let tau=clamp($emberDrag,.02,3.)*(.62+.76*h(key,947u))/span;
  let q=2.3/clamp($cooling,.6,1.6);
  let x=u/tau;
  let temp=exp(-x/q);
  let drift=u*flame_lag(x,exp(-x));
  let glide=u-drift;
  let drive=q/(q-1.)*(drift-u*flame_lag(x/q,temp));
  let turn=.9*clamp($turbulence,0.,2.)*(h(key,948u)-.5);
  let launch=(.36+1.23*h(key,916u))*(jet*cos(turn)+vec2f(-jet.y,jet.x)*sin(turn));
  let xz=launch*glide+flow*(span*drift);
  let kick=clamp(impulse,0.,1.);
  let lift=1.24+h(key,918u)+.39*kick;
  let y=height*(lift*glide+(2.08+.45*kick)*drive-3.34*tau*drift);
  let spray=sfera(id,919u)*(.55+1.55*trail);
  o.p=base+vec3f(xz.x+spray.x,max(0.,y+spray.y),xz.y+spray.z);
  let fade=sm(32.*u)*sm(3.2*(1.-u))*(1.-.91*trail)*sm(24.*y/height);
  let hot=min(1.,temp*(.9+.2*kick))*(1.-.35*trail);
  o.c=vec3f(1.,.11+.69*hot,.017+.33*hot*hot);
  o.o=gain*clamp($sparks,0.,1.)*fade*temp*(.13+.66*pow(h(key,921u),4.))*(1.+kick);
  o.h=1.;
  return o;
}
`
const bed=drag=>`    let fill=clamp(width*height/275900.,.045,4.);
    let share=min(3.,1./max(p(P+1u).w,.01));
    let gain=clamp($emission,0.,3.)*fuel*share*1458000.*U*U/f32(NP);
    o.h=1.;
    if(h(id,910u)<.018){
      // A family of points samples one moving ember at short successive
      // delays. Linear drag damps the radial launch and entrains the wind.
      let j=seed+u32(h(id,911u)*117.);
      let span=life*(.48+.38*h(j,912u));
      let trail=h(id,913u);
      let u=fract(time/span+h(j,914u)-trail*.045);
      let age=u*span;
${drag?`      if($emberDrag>0.){
        // The entire trail samples the launch rather than the passing head.
        let elapsed=age+.045*trail*span;
        let pulse=beat*musica(rv_flame_time(P,tt-elapsed,elapsed,0.),0);
        let azimuth=h(j,915u)*2.*PI;
        let jet=width*vec2f(cos(azimuth),sin(azimuth));
        let root=jet*(.32*sqrt(h(j,917u)));
        return flame_ember(P,id,j,span,trail,u,vec3f(root.x,floorY,root.y),jet,flow,height,pulse,gain);
      }
`:''}      let kick=beat*musica(rv_flame_time(P,tt-age,age,0.),0);
      let a=h(j,915u)*2.*PI;
      let drag=.29*span;
      let glide=drag*(1.-exp(-age/drag));
      let launch=width*(.36+1.23*h(j,916u))/span;
      let radial=width*.32*sqrt(h(j,917u))+launch*glide;
      let xz=vec2f(cos(a),sin(a))*radial+flow*(age-glide);
      let upSpeed=1.28+1.22*h(j,918u)+.17*kick;
      let y=height*u*(upSpeed-1.21*u);
      o.p=vec3f(xz.x,floorY+y,xz.y)+sfera(id,919u)*(.55+1.55*trail);
      let fade=sm(32.*u)*sm(3.2*(1.-u))*(1.-.91*trail);
      let hot=(1.-u)*(.84-.4*trail);
      o.c=vec3f(1.,.11+.69*hot,.017+.33*hot*hot);
      o.o=gain*clamp($sparks,0.,1.)*fade*(.065+.36*pow(h(j,921u),4.))*(1.+kick);
      return o;
    }
    let count=u32(clamp(floor($tongues),1.,20.));
    let branch=min(count-1u,u32(h(id,922u)*f32(count)));
    let j=seed+branch*727u;
    let centre=branch==0u;
    let a=2.*PI*(f32(branch)/f32(max(1u,count-1u))+.14*h(j,923u));
    let axis=vec2f(cos(a),sin(a));
    let radius=select(.24+.12*h(j,924u),0.,centre);
    let span=life*(.89+.24*h(j,925u))*(.92+.16*h(id,926u));
    let u=fract(h(id,927u)+time/span);
    let age=u*span;
    let kick=beat*musica(rv_flame_time(P,tt-age,age,0.),0);
    // Retarded phase anchors the rise and contraction of a tongue to the
    // issuing parcel. Only its centreline is shared; depth remains volumetric.
    let lag=(time-.86*age)/life;
    let offset=6.28*h(j,928u);
    let oscillation=sin(7.5*lag+offset)+.44*sin(15.7*lag+2.7*offset);
    let reach=select(.62+.31*h(j,929u),1.,centre);
    let rise=u*1.72;
    let lift=height*(.84+.16*reach);
    let y=lift*rise*(1.+.07*kick);
    let narrowing=1.-.79*sm(rise*.87);
    let drift=flow*(age-.19*life*(1.-exp(-age/(.19*life))));
    let sway=vec2f(sin(6.9*lag+offset),cos(5.2*lag+offset))*shear;
    let centreline=axis*(radius*narrowing)+(.17*sway+.083*axis*oscillation*shear)*sm(1.38*rise);
    let azimuth=h(id,930u)*2.*PI+.84*shear*rise;
    let rad=sqrt(h(id,931u));
    let spread=select(.256,.42,centre)+.24/f32(count);
    let broadening=.43*sm((rise-.76)*1.46);
    let r=rad*(spread*narrowing+broadening);
    let local=centreline+r*vec2f(cos(azimuth),sin(azimuth));
    let domain=vec3f(local.x*3.1,rise*2.85-time*2.55/life,local.y*3.1+f32(seed%149u));
    let field=nd(domain);
    let fold=nd(2.07*domain+vec3f(13.,.84*rise,7.));
    let eddy=vec2f(field.z,-field.x)+.31*vec2f(fold.z,-fold.x);
    let bend=width*shear*sm(4.*u)*(.056+.055*u);
    let xz=width*local+drift+bend*eddy;
    o.p=vec3f(xz.x,floorY+y,xz.y);`
const wave=`// Both fronts take the shorter arc. The opposite point receives the wave
// only once. The ignition gate lives in phase seconds and the kick in score
// seconds. Use phase speed 1 to lock the kick to the parcel for its lifetime.
fn flame_wave(P:u32,turn:f32,radius:f32,birth:f32,elapsedPhase:f32)->vec2f{
  let origin=clamp($frontAngle,-360.,360.)/360.;
  let fraction=2.*abs(fract(turn-origin+.5)-.5);
  let arcLength=PI*radius*fraction;
  let speed=clamp($frontSpeed,0.,20000.);
  var gate=1.;
  if(speed>0.){
    let elapsed=birth-clamp($frontStart,-900.,900.)-arcLength/max(1.,speed);
    let duration=clamp($burnTime,0.,900.);
    gate=sm(elapsed/.075);
    if(duration>0.){gate*=sm((duration+.095-elapsed)/.095);}
  }
  let waveSpeed=clamp($pulseSpeed,0.,20000.);
  var kick=0.;
  if(gate>0. && $beat>0.){
    let delay=select(0.,arcLength/max(1.,waveSpeed),waveSpeed>0.);
    let loss=select(0.,clamp($pulseLoss,0.,12.)*fraction,waveSpeed>0.);
    kick=exp(-loss)*musica(rv_flame_time(P,tt-elapsedPhase-delay,elapsedPhase,delay),0);
  }
  return vec2f(gate,kick);
}
`
const ring=drag=>`    // Uniform area on an annulus. A tilted source still emits into local +Y.
    // The azimuth is a material label shared by fire, smoke and kick waves.
    let radius=clamp($ringRadius,1.,3000.);
    let band=min(.5*width,.68*radius);
    let spark=h(id,910u)<.018;
    let j=select(id,seed+u32(h(id,911u)*117.),spark);
    let turn=h(j,915u);
    let a=turn*2.*PI;
    let tilt=clamp($ringTilt,-90.,90.)*PI/180.;
    let axis=vec3f(cos(a),sin(a)*sin(tilt),sin(a)*cos(tilt));
    let inner=radius-band;
    let rr=sqrt(inner*inner+4.*radius*band*h(j,917u));
    let rad=min(1.,abs(rr-radius)/band);
    let base=rr*axis;
    let count=clamp(floor($tongues),1.,20.);
    let lobe=count*a+2.*PI*h(seed,923u);
    let span=life*select(.98+.08*cos(lobe)+.15*(h(id,926u)-.5),.48+.38*h(j,912u),spark);
    let trail=select(0.,h(id,913u),spark);
    let u=fract(time/span+h(j,914u)-trail*.045);
    let age=u*span;
    // All points on a spark trail refer to the same launch, even as the
    // head crosses an ignition edge. History is analytical and seekable.
    let elapsed=age+.045*trail*span;
    let birth=time-elapsed;
    let wave=flame_wave(P,turn,radius,birth,elapsed);
    if(wave.x<=0.){return o;}
    let kick=beat*wave.y;
    let fill=clamp((2.*radius+band)*height/275900.,.045,4.);
    let share=min(3.,1./max(p(P+1u).w,.01));
    let gain=clamp($emission,0.,3.)*fuel*share*1458000.*U*U/f32(NP)*wave.x;
    o.h=1.;
    if(spark){
${drag?`      if($emberDrag>0.){
        let jet=axis.xz*(.15*height+.35*band);
        return flame_ember(P,id,j,span,trail,u,base+vec3f(0.,floorY,0.),jet,flow,height,kick,gain);
      }
`:''}      let drag=.29*span;
      let glide=drag*(1.-exp(-age/drag));
      let launch=(.15*height+.35*band)*(.36+1.23*h(j,916u))/span;
      let xz=base.xz+axis.xz*(launch*glide)+flow*(age-glide);
      let upSpeed=1.28+1.22*h(j,918u)+.17*kick;
      let y=height*u*(upSpeed-1.21*u);
      o.p=vec3f(xz.x,floorY+base.y+y,xz.y)+sfera(id,919u)*(.55+1.55*trail);
      let fade=sm(32.*u)*sm(3.2*(1.-u))*(1.-.91*trail);
      let hot=(1.-u)*(.84-.4*trail);
      o.c=vec3f(1.,.11+.69*hot,.017+.33*hot*hot);
      o.o=gain*clamp($sparks,0.,1.)*fade*(.065+.36*pow(h(j,921u),4.))*(1.+kick);
      return o;
    }
    // A continuous periodic field avoids seams at turns 0 and 1. Lift is
    // decided at birth. Wind drag and turbulence vanish at the source.
    let lag=birth/life;
    let phase=lobe+.62*sin(2.4*lag-2.*a);
    let oscillation=sin(7.5*lag+phase)+.44*sin(15.7*lag-2.*phase);
    let reach=.75+.25*cos(phase);
    let rise=1.72*u;
    let y=height*(.84+.16*reach)*rise*(1.+.07*kick);
    let drift=flow*(age-.19*life*(1.-exp(-age/(.19*life))));
    let narrowing=sm(.87*rise);
    let plume=radius*(1.-.17*narrowing)+(rr-radius)*(1.-.79*narrowing);
    let azimuth=h(id,930u)*2.*PI;
    let hazeRadius=(.8*band+.09*height)*sm((rise-.73)*1.6)*sqrt(h(id,931u));
    let centreline=axis.xz*plume+hazeRadius*vec2f(cos(azimuth),sin(azimuth));
    let scale=max(64.,min(1.7*band,.55*height));
    let domain=vec3f(base.x,base.y+y-.8*height*time/life,base.z)/scale+vec3f(0.,0.,f32(seed%149u));
    let field=nd(domain);
    let fold=nd(2.07*domain+vec3f(13.,.84*rise,7.));
    let eddy=vec2f(field.z,-field.x)+.31*vec2f(fold.z,-fold.x);
    let bend=(.13*band+.027*height)*shear*sm(3.2*rise);
    let xz=centreline+drift+bend*eddy;
    o.p=vec3f(xz.x,floorY+base.y+y,xz.y);`
const heat=`

    // Heat and opacity follow the same parcel. The cool, entrained gas
    // expands into soft grey-blue eddies above the hot ribbons.
    let rate=clamp($cooling,.6,1.6);
    let textureHeat=.27*(field.w-.5)+.095*(fold.w-.5);
    let core=1.-sm(rad*.94);
    let heat=.91+.16*core+.074*oscillation+textureHeat+.14*kick
             -.28*rad*rad-.84*rate*rise/((.88+.12*fuel)*reach);
    let hot=sm((heat-.06)*1.22);
    let burning=sm((heat+.04)*5.3);
    let rim=exp(-19.*(rad-.74)*(rad-.74));
    let light=(.105+.14*hot+.083*rim)*(.64+.55*field.w);
    let flame=mix(vec3f(1.,.042,.002),vec3f(1.,.49,.018),sm(hot*1.66));
    let colour=mix(flame,vec3f(1.,.89,.53),sm((hot-.55)*2.22));
    let haze=clamp($smoke,0.,1.)*sm(3.2*rise)*(.19+.81*sm((field.w+.35*fold.w-.38)*1.8));
    let gas=vec3f(.29,.34,.43)*haze*.094;
    let visible=sm(30.*u)*sm((1.-u)*4.2);
    // Store flux separately from chroma. Extinguished parcels must also
    // vanish in the depth prepass and when mixing with another world.
    let energyRGB=mix(gas,colour*light,burning);
    let strength=max(energyRGB.r,max(energyRGB.g,energyRGB.b));
    o.c=energyRGB/max(strength,1e-8);
    o.o=gain*visible*fill*strength;
    return o;
  }`
const program=(name,body,only)=>'fn '+name+header(only)+body+heat
const mixed=transport+wave+program('flame_bed',bed(true),true)+'\n'+program('flame_ring',ring(true),true)+`
fn w_flame(i:u32,P:u32)->R {
  if($ringRadius>0.){return flame_ring(i,P);}
  return flame_bed(i,P);
}`

export default {
  name:'flame',color:true,
  about:'Three-dimensional tongues of fire with a hot core, cooling smoke and arcing embers. Set ringRadius to ignite an annular band in both directions. Use phase to scrub time and turn, tilt, roll to orient the emitter.',
  camera:{distance:1750,lens:1510,turn:0,tilt:4,focus:1750},
  light:{exposure:1.13,glow:.24,whiteGlow:.08,tone:.9,pointShoulder:1},
  set:{
    seed:[41,'stable emitter identity, integer 0–65535'],
    intensity:[.95,'fuel, 0 extinguished to 1 full flame'],
    floorY:[-365,'local Y of the fire bed in scene units'],
    width:[445,'diameter of the fire bed or full ring thickness, 30–3000 scene units'],
    height:[620,'nominal luminous height, 40–4000 scene units, smoke continues higher'],
    wind:[46,'signed wind velocity along windAngle, scene units per second'],
    windAngle:[0,'local wind heading in degrees from +X towards +Z'],
    life:[1.65,'typical lifetime in seconds including smoke, 0.2–8'],
    phase:[{speed:1},'elapsed seconds, use an integrated speed, a fixed time or a reversing curve'],
    tongues:[6,'central jet and surrounding tongues or number of ring lobes, integer 1–20'],
    turbulence:[1,'coherent lateral eddies, 0–2'],
    smoke:[.46,'cool plume visibility, 0–1'],
    sparks:[.68,'visibility of ballistic embers, 0–1'],
    cooling:[1,'cooling rate, 0.6–1.6'],
    beat:[.52,'delayed kick response, 0–1, use 0 for purely phase-driven motion'],
    emission:[1,'light multiplier, 0–3'],
    ringRadius:[0,'0 keeps the fire bed. Otherwise fixed ring radius 1–3000 scene units. Width is the full band thickness, capped at 1.36 radii.'],
    ringTilt:[0,'ring only, −90 to 90 degrees, +Z tilts toward +Y. Flame still rises in local Y.'],
    frontAngle:[0,'ring only, both fronts start here. Degrees −360 to 360 from +X toward +Z before tilt.'],
    frontSpeed:[0,'ring only, 0 prelit, 1–20000 scene units per phase second along either arc'],
    frontStart:[0,'ring only with frontSpeed, phase seconds of ignition, −900 to 900'],
    burnTime:[0,'ring only with frontSpeed, phase seconds before each sector dies down, 0 stays lit, up to 900'],
    pulseSpeed:[0,'ring only, kick speed in scene units per second of score, 0 simultaneous, 1–20000'],
    pulseLoss:[.7,'ring only with pulseSpeed, attenuation exponent over half a turn, 0–12'],
    emberDrag:[0,'0 for original sparks. Positive mean drag time in phase seconds, .02–3. Each launch carries a cooling lift and a single musical impulse. Try .28.'],
    sparksOnly:[0,'1 keeps only the existing sparks, hiding fire and smoke. Switches at 0.5. Keep intensity and sparks positive. Incompatible with heatSource.flame.']
  },
  wgsl:mixed,
  shaderFor(sets){
    const drag=sets.some(s=>(s.emberDrag??0)!==0)
    const only=sets.some(s=>(s.sparksOnly??0)!==0)
    if(sets.every(s=>(s.ringRadius??0)===0))return (drag?transport:'')+program('w_flame',bed(drag),only)
    if(sets.every(s=>typeof s.ringRadius==='number'&&s.ringRadius>0))return (drag?transport:'')+wave+program('w_flame',ring(drag),only)
    return mixed
  }
}
