const pressure=`// Fixed circular press in the original bed. The surface height is evaluated
// *after* advecting the grains, so sideways slip never moves the cavity.
fn rv_dust_ease(t:f32)->f32{
  let u=clamp(t,0.,1.);
  let v=min(u,1.-u);
  let y=v*v*v*(10.+v*(6.*v-15.));
  return select(y,1.-y,u>.5);
}
fn rv_dust_press(P:u32,origin:vec3f,id:u32,size:f32,radius:f32,ridge:f32)->R{
  var o:R;
  o.p=origin;
  var shade=1.;
  let R0=clamp($pressRadius,.1,4800.);
  let D=clamp($pressDepth,0.,.24*R0);
  let center=vec2f($pressX,$pressZ);
  let offset=origin.xz-center;
  let m=1.-dot(offset,offset)/(3.24*R0*R0);
  let dt=$clock-$pressAt;
  if(m>0. && dt>0. && D>0.){
    let onset=clamp($pressTime,.04,10.);
    let hold=clamp($pressHold,0.,60.);
    let rise=rv_dust_ease(dt/onset);
    let release=rv_dust_ease((dt-onset-hold)/clamp($pressRelease,.04,10.));
    let ratio=rise-release+clamp($pressMemory,0.,1.)*release;
    let d=D*ratio;

    // Limit shear by friction and geometry. With D/R0 <= .24 the radial
    // stretch is >= 1-.36*32/49. Slip costs at most another .144.
    let slip=clamp(vec2f($pressSlipX,$pressSlipZ),vec2f(-4800.),vec2f(4800.));
    let cap=min(.15*R0,clamp($pressFriction,0.,2.)*D);
    let drag=slip*min(1.,cap/max(1e-8,length(slip)));
    let pos=origin.xz+(m*m*m*ratio)*((1.5*D/R0)*offset+drag);

    // In s = squared radius the bowl integrates to 1/4. The rim has
    // width 2.24 and integral 1/140 before scaling. A full, unclipped
    // bed with pressRim=1 returns exactly the displaced surface volume.
    let r=(pos-center)/R0;
    let s=dot(r,r);
    let a=max(0.,1.-s);
    let q=clamp((s-1.)/2.24,0.,1.);
    let g=q*(1.-q);
    let rim=clamp($pressRim,0.,1.)*(35./2.24);
    let hollow=a*a*a;
    let raised=rim*g*g*g;
    let slope=(2.*d/R0)*(3.*a*a+rim*(3./2.24)*g*g*(1.-2.*q));
    let side=dot(r,vec2f(.6,.8))*slope;
    shade=clamp(1.+ratio*(.25*raised-.28*hollow)-.92*side,.42,1.58);
    o.p=vec3f(pos.x,origin.y+d*(raised-hollow),pos.y);
  }
  let edge=.1+.9*sm(4.*(1.-radius));
  let share=min(3.,1./max(.01,p(P+1u).w));
  let gain=share*clamp($intensity,0.,1.)*clamp($bright,0.,4.);
  let glint=pow(h(id,1046u),14.);
  let floorLight=.042*clamp($bed,0.,1.);
  let light=gain*edge*floorLight*(.54+.5*size+1.6*glint)*shade;
  o.w=light*(.21+.37*glint);
  o.r=light*(.38+.56*ridge);
  o.k=light*(.18+.54*(1.-ridge));
  return o;
}
`

function shader(withPress){
  return `${withPress?pressure:''}
// Integral of v/V = 1-exp(-t/tau). Avoid cancellation near lift-off.
fn rv_dust_drag(t:f32,tau:f32)->f32{
  let x=t/tau;
  if(x<.08){return t*x*(.5-x*(1./6.-x*(1./24.-x/120.)));}
  return t-tau*(1.-exp(-x));
}
fn w_dustBed(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp($seed,0.,65535.));
  let id=i^(seed*1664525u);
  let wind=clamp($wind,-800.,800.);
  let side=select(1.,-1.,wind<0.);
  let radius=sqrt(h(id,1041u));
  let az=2.*PI*h(id,1042u);
  let x=radius*cos(az);
  let z=radius*sin(az);
  let width=clamp($width,120.,4800.);
  let depth=clamp($depth,80.,3600.);
  let level=clamp($floorY,-4000.,4000.);
  let origin=vec3f(.5*width*x*side,level,.5*depth*z);

  // Neighbours share the large folds. The finest particles stay up longest.
  let phase=2.*PI*h(seed,1043u);
  let fold=5.*x+3.1*z+phase;
  let ridge=.5+.24*sin(fold)+.17*sin(9.*z-2.*x+phase)+.09*cos(13.*x+5.6*z);
  let size=h(id,1044u);${withPress?"\n  if($pressRadius>0.){return rv_dust_press(P,origin,id,size,radius,ridge);}":""}
  let grain=.58+.81*size;
  let tau=grain*clamp($response,.06,.6);
  let terminal=grain*clamp($settle,40.,700.);
  let flight=clamp($flight,.6,6.);
  let life=flight*(1.-.68*size*size)*(.45+.55*ridge);
  let sweep=clamp($sweep,.2,12.);
  let period=sweep+flight+clamp($rest,0.,12.);
  let passes=floor(clamp($passes,0.,64.));
  let elapsed=$clock-$gustAt;
  let cycle=floor(max(0.,elapsed)/period);
  let index=select(cycle,min(cycle,passes-1.),passes>0.);
  let back=fract(.5*index)>.25;
  let front=.5+.455*x+.03*sin(5.2*z+phase)+.03*(h(id,1045u)-.5);
  let localLaunch=index*period+sweep*select(front,1.-front,back);
  let age=elapsed-localLaunch;
  let finish=.94*life;
  let stepX=wind*rv_dust_drag(finish-.03*life,tau);
  let far=origin+vec3f(stepX,0.,0.);
  o.p=select(origin,far,(age>=life)!=back);
  var air=0.;
  var kick=0.;
  if(age>0. && age<life){
    // Sample a single instant on the score for this entire flight.
    // Reversing the transport therefore follows the same air parcel.
    if($pulse>0.){
      // Transport starts at the gust origin. The score stays on the
      // absolute timeline, even when a camera opens on a new deposit.
      let song=rv_score_time(P,$gustAt+localLaunch,age);
      kick=clamp($pulse,0.,2.)*clamp(musica(song,0),0.,1.);
    }
    // Ease both velocities to zero over the last 12% of the flight.
    // Integral of 1-smoothstep ends at 1/2, hence finish = .94*life.
    let u=age/life;
    let s=clamp((u-.88)/.12,0.,1.);
    let t=min(finish,age-.12*life*s*s*s*(1.-.5*s));
    // Let the horizontal gust engage over 6% of the flight. Its smooth
    // onset costs .03*life of drag time and avoids a step in acceleration.
    let b0=clamp(u/.06,0.,1.);
    let driftTime=select(t-.03*life,.06*life*b0*b0*b0*(1.-.5*b0),u<.06);
    let drift=wind*rv_dust_drag(driftTime,tau);
    let rise=.23*life;
    let drop=rv_dust_drag(finish-rise,tau);
    let crest=terminal*drop;
    var height=0.;
    if(t<rise){
      // Rest at the bed and at the apex. Match downward acceleration
      // -terminal/tau where the pressure impulse gives way to settling.
      let a=t/rise;
      let b=1.-a;
      let load=.5*rise*rise/(tau*drop);
      height=crest*a*a*a*(10.+a*(6.*a-15.)-load*b*b);
    }else{
      height=terminal*max(0.,drop-rv_dust_drag(t-rise,tau));
    }
    let dx=select(drift,stepX-drift,back);
    let direction=select(side,-side,back);
    let roll=fold+2.*PI*(.9+.3*size)*u+.53*sin(7.*z+phase);
    let curl=clamp($curl,0.,2.)*sm(life/.85);
    let lift=height*(1.+.42*kick);
    // Offset proportional to height keeps the sheet above its own bed.
    let eddy=lift*curl*vec3f(.23*direction*sin(roll),.18*cos(roll),.19*sin(roll+3.*z));
    o.p=origin+(vec3f(dx,lift,0.)+eddy);
    air=sm(10.*u)*sm(6.*(1.-u));
  }
  let edge=.1+.9*sm(4.*(1.-radius));
  let share=min(3.,1./max(.01,p(P+1u).w));
  let gain=share*clamp($intensity,0.,1.)*clamp($bright,0.,4.);
  let glint=pow(h(id,1046u),14.);
  let floorLight=.042*clamp($bed,0.,1.);
  let cloudLight=.0475+.03*ridge+.0475*kick;
  let light=gain*edge*mix(floorLight,cloudLight,air)*(.54+.5*size+1.6*glint);
  o.w=light*(.21+.37*glint+.16*air);
  o.r=light*(.38+.56*ridge);
  o.k=light*(.18+.54*(1.-ridge));
  return o;
}`
}
const gust=shader(false),mixed=shader(true)

// A material label alternates between two fixed sites on the ground.
// The front lifts the same grains on each pass. No recycling at the edges.
const dust={
  name:'dustBed',
  about:'A gust peels a layer of fine dust off a plane. Suspended grains roll in the wind and settle under drag. A return gust brings each point back to its own site. Keep the bed and air settings fixed. Kick sampled at lift-off affects the flight, never the landing site. Set pressRadius above zero for one local indentation instead of wind transport.',
  camera:{distance:1820,lens:1370,tilt:13,turn:'-14+22*p',focus:1820,y:-92},
  light:{exposure:1.32,glow:.23,whiteGlow:.055,pointShoulder:1},
  set:{
    seed:[83,'fixed grain and front identities, integer 0–65535'],
    clock:['T','simulation seconds, T keeps moving through shots. Set pulse to 0 for silent scrubbing'],
    width:[1180,'initial bed width along X, 120–4800 units'],
    depth:[790,'initial bed depth along Z, 80–3600 units'],
    floorY:[-275,'local plane height, -4000 to 4000 units'],
    sweep:[1.6,'seconds for a front to cross the bed, .2–12'],
    flight:[2.7,'maximum seconds aloft per grain, .6–6'],
    rest:[.18,'additional pause between passes in seconds, 0–12'],
    passes:[0,'gusts before permanent rest, integer 1–64 or 0 to keep alternating'],
    wind:[165,'first gust velocity along X, -800 to 800 units/s. Zero still allows vertical lift'],
    response:[.18,'reference relaxation time under air drag, .06–.6 seconds'],
    settle:[290,'reference downward terminal velocity, 40–700 units/s. Higher values raise the crest at fixed flight time'],
    curl:[.96,'rolling eddies in the lifted sheet, 0–2'],
    pulse:[.9,'kick pressure at lift-off, 0–2'],
    intensity:[1,'visibility of the whole deposit and cloud, 0–1'],
    bed:[.35,'light of resting grains, 0–1'],
    bright:[1,'overall light multiplier, 0–4'],
    pressRadius:[0,'0 keeps the gust. Positive selects a fixed circular press instead. Cavity radius .1–4800. Keep the rim within the bed out to 1.8 radii'],
    pressDepth:[36,'maximum indentation below floorY, capped at .24 times pressRadius'],
    pressX:[0,'stationary centre of the impression along local X'],
    pressZ:[0,'stationary centre of the impression along local Z'],
    pressAt:[.375,'first contact in absolute simulation seconds on clock'],
    pressTime:[.235,'time to full indentation, .04–10 seconds'],
    pressHold:[.15,'time under full load, 0–60 seconds'],
    pressRelease:[.36,'unloading time, .04–10 seconds'],
    pressMemory:[.74,'fraction of the deformation retained after unloading, 0–1'],
    pressRim:[.8,'fraction of the displaced volume in the raised rim, 0–1'],
    pressSlipX:[0,'tangential drag requested along local X, −4800 to 4800 units'],
    pressSlipZ:[0,'tangential drag requested along local Z, −4800 to 4800 units'],
    pressFriction:[.45,'0–2. Carried slip is capped at friction times depth and .15 times radius'],
    gustAt:[0,'first gust in simulation seconds on clock. With T, use T-t to start on shot entry']
  },
  wgsl:mixed,
  shaderFor(sets){
    return sets.every(s=>(s.pressRadius??0)===0)?gust:mixed
  }
}
export default dust

// Local, static geometry. The outer disk test is sufficient, not necessary
// for containment. Outside that guarantee, allow motion past the bed edge.
export function dustPressBounds(settings={}){
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw TypeError('Expected dustBed settings')
  const fixed=(key,lo=-Infinity,hi=Infinity)=>{
    const value=settings[key]===undefined?dust.set[key][0]:settings[key]
    if(!Number.isFinite(value))throw TypeError('dustBed.'+key+' needs a fixed number for bounds')
    return Math.max(lo,Math.min(value,hi))
  }
  if(fixed('pressRadius')<=0)throw RangeError('dustBed needs positive pressRadius for a fixed impression')
  const radius=fixed('pressRadius',.1,4800),outerRadius=1.8*radius
  const depth=fixed('pressDepth',0,.24*radius),height=depth*fixed('pressRim',0,1)*35/(64*2.24)
  const x=fixed('pressX'),z=fixed('pressZ'),floor=fixed('floorY',-4000,4000)
  const X=fixed('width',120,4800)/2,Z=fixed('depth',80,3600)/2
  const reach=Math.hypot(x/X,z/Z)+outerRadius/Math.min(X,Z)
  const contained=reach<=1,t=Math.max(0,Math.min(1,4*(1-reach)))
  const sx=fixed('pressSlipX',-4800,4800),sz=fixed('pressSlipZ',-4800,4800)
  const cap=Math.min(.15*radius,fixed('pressFriction',0,2)*depth)
  const carry=Math.min(1,cap/Math.max(1e-8,Math.hypot(sx,sz)))
  const slip=[sx*carry,sz*carry]
  // Peak of r(1-r²)³ occurs at r=1/sqrt(7) on the support disk.
  const margin=contained?0:1.5*depth*1.8/Math.sqrt(7)*(6/7)**3+Math.hypot(...slip)
  const start=fixed('pressAt'),loaded=start+fixed('pressTime',.04,10)
  const release=loaded+fixed('pressHold',0,60),end=release+fixed('pressRelease',.04,10)
  return {min:[-X-margin,floor-depth,-Z-margin],max:[X+margin,floor+height,Z+margin],
    center:[x,floor,z],radius,outerRadius,depth,height,slip,contained,
    minEdgeLight:.1+.9*t*t*(3-2*t),residual:depth*fixed('pressMemory',0,1),
    maxSphereRadius:depth?radius*radius/(6*depth):null,start,loaded,release,end}
}
