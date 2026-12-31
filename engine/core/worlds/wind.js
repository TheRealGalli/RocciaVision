// Each material parcel carries a complete blade. A closed-form drag response
// needs no frame history, including when seeking into a musical accent.
// A motion-filtered kick already includes the drag response.
const program=motion=>`// Distance integral and velocity of the periodic solution to tau*v' + v = cos(phi).
fn wind_drag(phi:f32,omega:f32,tau:f32)->vec2f{
  let d=omega*tau;
  let c=cos(phi);
  let s=sin(phi);
  return vec2f((s-d*c)/omega,c+d*s)/(1.+d*d);
}
fn w_wind(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let count=u32(clamp($leaves,6.,480.));
  let slot=min(count-1u,u32(h(id,851u)*f32(count)));
  let key=(slot*2654435761u)^seed;
  let gate=sm((clamp($intensity,0.,1.)-.92*h(key,852u))/.08);
  if(gate<=0.){return o;}

  let clock=$driftTime;
  let speedX=clamp($wind,-1200.,1200.);
  let fall=clamp($fall,0.,1000.);
  let gust=clamp($gust,0.,3.);
  let rollAir=clamp($vortex,0.,2.);
  let tau=clamp($response,.04,1.2)*(.65+.7*h(key,853u));
  let x0=h(key,854u)-.5;
  let y0=h(key,855u)-.5;
  let z0=h(key,856u)-.5;
  let travel=select(.5+x0,.5-x0,speedX<0.);
  let phase=1.6*clock-4.7*travel+1.2*z0;
  let longWave=wind_drag(phase,1.6,tau);
  let shortWave=wind_drag(3.*phase+.3,4.8,tau);
  // A pair in quadrature makes bounded rolls in the YZ plane.
  let omega=1.9+.45*z0;
  let spin=omega*clock+2.*PI*h(key,857u)-2.4*travel;
  let orbit=wind_drag(spin,omega,tau);
  let radial=wind_drag(spin+.5*PI,omega,tau);
  let swirl=rollAir*(90.+130.*h(key,858u));

  // Read the score at simulation time, with a causal, staggered lift.
  var beat=0.;
  if($pulse>0.){
    let t=rv_score_time(P,tt-p(P).x+clock-.32*travel-.18*tau,.32*travel+.18*tau);
    let kick=${motion?'musica(t,0)':'.25*musica(t-.02,0)+.45*musica(t-.075,0)+.30*musica(t-.15,0)'};
    beat=clamp($pulse,0.,2.)*clamp(kick,0.,1.);
  }
  let width=clamp($width,300.,9000.);
  let height=clamp($height,300.,6000.);
  let depth=clamp($depth,100.,6000.);
  let dx=speedX*clock+gust*(155.*longWave.x+70.*shortWave.x);
  let dy=-fall*clock+swirl*orbit.x+gust*53.*longWave.x+48.*beat;
  let dz=swirl*radial.x;
  let x=fract(.5+x0+dx/width)-.5;
  let y=fract(.5+y0+dy/height)-.5;
  let edge=sm((.5-abs(x))*10.)*sm((.5-abs(y))*9.);
  let centre=vec3f(width*x,height*y,depth*z0+dz);

  // The frame has no pole singularity as the relative velocity crosses zero.
  let vx=speedX+gust*(155.*longWave.y+70.*shortWave.y);
  let vy=-fall+swirl*orbit.y+gust*53.*longWave.y;
  let vz=swirl*radial.y;
  let yaw=.65*(h(key,859u)-.5)+atan2(vz,180.+abs(vx));
  let pitch=.45*(h(key,860u)-.5)+atan2(vy,170.+abs(vx))+.26*beat;
  let tangent=vec3f(cos(yaw)*cos(pitch),sin(pitch),sin(yaw)*cos(pitch));
  let side0=vec3f(-cos(yaw)*sin(pitch),cos(pitch),-sin(yaw)*sin(pitch));
  let activity=sm((abs(speedX)+fall+180.*gust+140.*rollAir)/210.);
  let shake=clamp($flutter,0.,2.)*activity;
  let flutterPhase=clock*(3.7+2.2*h(key,861u))+6.28*h(key,862u);
  let flick=shake*sin(flutterPhase-.8*tau);
  let roll=2.*PI*h(key,863u)+.85*flick+.43*rollAir*orbit.y+.35*beat;
  let side=ruota(side0,tangent,roll);
  let face=cross(tangent,side);

  // A circular midrib preserves arc length. Lateral sections flex around
  // its local tangent. The two skins join at their tapered edges.
  let nominal=clamp($size,8.,240.);
  let span=nominal*(.68+.62*h(key,864u));
  let chord=.15+.11*h(key,865u);
  let bend=clamp(.65+.23*flick+.14*gust*longWave.y+.21*beat,.12,1.55);
  let twist=.53*shake*cos(flutterPhase)+.19*beat;
  let u=h(id,866u);
  let v=2.*h(id,867u)-1.;
  let a=bend*(u-.5);
  let axis=tangent*cos(a)+face*sin(a);
  let crosswise=ruota(side,axis,twist*(u-.5));
  let n=cross(axis,crosswise);
  let spine=(tangent*sin(a)+face*(1.-cos(a)))/bend;
  let shape=4.*u*(1.-u);
  let skin=select(-1.,1.,h(id,868u)<.5);
  let ridge=1.-sm(abs(v)*13.);
  let section=.037*v*v+.008*ridge+skin*.007*(1.-v*v);
  o.p=centre+span*(spine+shape*(chord*v*crosswise+section*n));

  let vein=1.-sm(abs(fract(8.*u-1.6*abs(v)+.5)-.5)*16.);
  let rib=max(ridge,.52*vein);
  let sheen=.32+.68*abs(dot(n,vec3f(-.36,.8,.48)));
  let coverage=.22+.78*abs(n.z);
  let share=min(3.,1./max(.01,p(P+1u).w));
  let density=clamp(f32(count)*span*span/1084160.,.09,4.);
  let light=.085*clamp($bright,0.,4.)*gate*edge*share*density*sheen*coverage;
  let tone=h(key,869u);
  o.w=light*(.10+.75*rib+.14*beat);
  o.r=light*(1.-.86*tone);
  o.k=light*(.12+.83*tone);
  return o;
}`
export default {
  name:'wind',
  about:'Flexible leaves reveal travelling gusts and rolls of air. Each blade keeps its own drag, profile and veins while twisting in 3D. Hold field settings fixed and animate driftTime for changes of pace. Kick lifts a wave across the field.',
  camera:{distance:1750,lens:1350,tilt:3,turn:'-8+16*p',focus:1550},
  light:{exposure:1.32,glow:.26,whiteGlow:.08},
  set:{
    seed:[29,'fixed particle identity, integer 0–65535'],
    leaves:[140,'blade groups before density selection, integer 6–480'],
    intensity:[.88,'fraction of active blades, 0–1'],
    width:[2100,'horizontal travel in local units, 300–9000'],
    height:[1320,'vertical travel, 300–6000'],
    depth:[960,'initial depth along Z before rolls, 100–6000'],
    size:[88,'nominal blade length, 8–240'],
    driftTime:[{speed:1},'simulation seconds from act start, integrate speed to slow down, stop or reverse'],
    wind:[300,'steady horizontal wind, -1200 to 1200 units/s'],
    fall:[68,'downward settling speed, 0–1000 units/s'],
    gust:[1,'travelling gust strength, 0–3'],
    vortex:[1,'rolls about the wind axis, 0–2'],
    response:[.22,'mean drag relaxation time in seconds, .04–1.2'],
    flutter:[1,'blade roll, bend and twist, 0–2'],
    pulse:[.75,'delayed musical lift from the kick, 0–2'],
    bright:[1,'light multiplier, 0–4']
  },
  wgsl:program(false),
  motionWGSL:program(true)
}
