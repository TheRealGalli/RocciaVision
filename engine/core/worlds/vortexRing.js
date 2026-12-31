// Leapfrogging coaxial rings in the moving frame. The exchange follows
// a prescribed ellipse in a volume coordinate
// x=(r²-R²)/(2R), so r dr dy dtheta = R dx dy dtheta. Each circular core
// in x,y can translate and shear without changing the volume of its torus.
const vortexRing={
  name:'vortexRing',
  about:'Two co-rotating smoke rings take turns slipping through each other. A single core can also roll in place. Musical pressure crosses the material in both directions. Analytic transport conserves volume and the sum of squared centre radii at fixed settings. No diffusion or collision with a model.',
  camera:{distance:1750,lens:1350,tilt:32,turn:'-12+22*p',focus:1750},
  light:{exposure:1.28,glow:.26,whiteGlow:.055,pointShoulder:1},
  set:{
    seed:[97,'fixed tracer and strand identities, integer 0–65535'],
    clock:['T','simulation seconds. Seek or reverse with clock. Keep all geometry settings fixed'],
    pair:[1,'1 for leapfrogging rings or 0 for a single recirculating core'],
    radius:[315,'reference major radius in the XZ plane, 60–1800 local units'],
    core:[47,'core radius in volume coordinates, 2–600 units. Capped to keep a central hole and separation'],
    gap:[155,'maximum distance of each ring from the moving midplane, 12–1800 units'],
    exchange:[.48,'relative swing in squared radius of each ring, .12–.72'],
    period:[4.8,'seconds for two passes, .8–60. One ring overtakes the other every half period'],
    phase:[0,'initial exchange phase in degrees. At 0 the rings are apart, at 90 one passes through the other'],
    rise:[0,'common axial speed along Y, -900 to 900 units/s. The whole pair drifts by rise times clock'],
    circulation:[.88,'signed turns/s near the core centre, -3 to 3. Positive rolls up the inside, slower outside'],
    swirl:[16,'transport around the Y axis in degrees/s, -180 to 180'],
    folds:[.46,'shared bending of the torus in multiples of the core radius, 0–2'],
    strands:[10,'material filaments in each core, integer 1–64. Diffuse tracers travel with them'],
    echo:[.62,'travel time in seconds to the opposite side of the loop, 0–3'],
    pulse:[.92,'travelling lift and light response, 0–2. Use worldMotion on track for smooth pressure'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    intensity:[1,'overall brightness, 0–3']
  },
  wgsl:`
fn w_vortexRing(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let time=$clock;
  let pair=$pair>=.5;
  let second=pair && h(id,1190u)<.5;
  let side=select(1.,-1.,second);
  let radius=clamp($radius,60.,1800.);
  let gap=select(0.,clamp($gap,12.,1800.),pair);
  let swing=select(0.,.5*radius*clamp($exchange,.12,.72),pair);
  // The centres follow opposite points of an ellipse. In x,y their
  // minimum separation is twice the smaller semi-axis. The same shear
  // is applied to both at any given azimuth, preserving this clearance.
  let room=.90*(.5*radius-swing);
  let limit=select(room,min(room,.88*min(gap,swing)),pair);
  let core=min(clamp($core,2.,600.),limit);
  let phi=2.*PI*fract(time/clamp($period,.8,60.)+fract($phase/360.));
  let cx=side*swing*sin(phi);
  let cy=side*gap*cos(phi);

  // Dye filaments embedded in the rolling fluid. Their angular winding
  // depends on a fixed material label. No per-frame particle respawn.
  let station=2.*PI*h(id,1191u);
  let angle=station+2.*PI*fract(time*(clamp($swirl,-180.,180.)/360.));
  let count=u32(clamp($strands,1.,64.));
  let n=min(count-1u,u32(h(id,1192u)*f32(count)));
  let key=(n+select(0u,64u,second))^seed;
  let dye=h(id,1193u);
  let haze=dye<.46;
  // Keep the middle of each filament on one material shell even late
  // in a sequence. Its flanks stretch into the haze at different rates.
  let spread=sm((.78-dye)/.12);
  let shell=(f32(n)+.5+.32*spread*gauss(id,1194u))/f32(count);
  let rho2=select(clamp(shell,.001,1.),h(id,1197u),haze);
  let stripe=2.*PI*h(key,1198u)+.79*sin(3.*station+2.*PI*h(key,1199u))+.18*gauss(id,1200u);
  let az=select(stripe,2.*PI*h(id,1203u),haze);
  // A finite central rate and an inverse-radius outer tangential speed.
  // The twist depends on radius alone, so it preserves cross-section area.
  let spin=clamp($circulation,-3.,3.);
  let turn=az-2.*PI*fract(time*(spin/(1.+2.8*rho2)));
  let rho=core*sqrt(rho2);
  let x=cx+rho*cos(turn);
  let y=cy+rho*sin(turn);
  let r=sqrt(radius*(radius+2.*x));

  // Two travelling folds meet a score wave carried on the material.
  // Delay is a smooth periodic function of the emitted tracer label.
  var beat=0.;
  if($pulse>0.){
    let delay=clamp(.5-.5*cos(station),0.,1.)*clamp($echo,0.,3.);
    let song=rv_score_time(P,time-delay,delay);
    beat=clamp($pulse,0.,2.)*clamp(musica(song,i32(clamp($track,0.,4.))),0.,1.);
  }
  let wave=2.*PI*(h(seed,1204u)+fract(time*.12*spin));
  let bend=.65*sin(3.*station-wave)+.35*sin(5.*station+2.*wave);
  let lift=core*(clamp($folds,0.,2.)*bend+.48*beat);
  let centre=time*clamp($rise,-900.,900.);
  o.p=vec3f(r*cos(angle),centre+y+lift,-r*sin(angle));

  // Normalise at the layer origin. Keep a fixed subset of illuminated
  // labels on very small rings to avoid accumulator quantisation.
  let rings=select(1.,2.,pair);
  let samples=f32(NP)*max(.005,p(P+1u).w);
  let lit=min(1.,max(256.,224.*U*U*rings*radius*core)/samples);
  if(h(id,1205u)>lit){return o;}
  let cam=p(2u);
  let eye=cam.xyz-p(P+2u).xyz;
  let lens=cam.w*p(P+1u).y;
  let area=4.*PI*rings*radius*core*lens*lens/max(64.,dot(eye,eye));
  let gain=min(.9,area/(samples*lit))*clamp($intensity,0.,3.);
  let grain=.75+.52*h(id,1206u);
  let rim=.5+.5*sin(turn);
  let light=gain*grain*(1.-.44*rho2)*(.40+.17*rim+.31*beat)*select(.86,1.,haze);
  let hue=select(.16,.76,second)+.16*h(key,1207u);
  o.w=light*(.20+.16*rim+.09*beat);
  o.r=light*(1.-hue);
  o.k=light*hue;
  return o;
}`
}
export default vortexRing

// Local bounds before layer scale, orientation and translation. Add
// rise*clock to the vertical bounds at the time of interest.
export function vortexEnvelope(set={}){
  if(!set||typeof set!=='object'||Array.isArray(set))throw TypeError('Expected vortexRing settings')
  const fixed=(key,lo,hi)=>{
    const value=set[key]===undefined?vortexRing.set[key][0]:set[key]
    if(!Number.isFinite(value))throw TypeError('vortexRing.'+key+' needs a fixed number for bounds')
    return Math.max(lo,Math.min(value,hi))
  }
  const pair=fixed('pair',0,1)>=.5
  const radius=fixed('radius',60,1800)
  const swing=pair ? .5*radius*fixed('exchange',.12,.72) : 0
  const gap=pair?fixed('gap',12,1800):0
  const room=.9*(.5*radius-swing)
  const limit=pair?Math.min(room,.88*Math.min(gap,swing)):room
  const core=Math.min(fixed('core',2,600),limit)
  const thickness=2*(swing+core)
  const halfHeight=gap+core*(1+fixed('folds',0,2)+.48*fixed('pulse',0,2))
  return {
    core,clearRadius:Math.sqrt(radius*(radius-thickness)),
    outerRadius:Math.sqrt(radius*(radius+thickness)),
    halfHeight,rise:fixed('rise',-900,900),volumePerRing:2*Math.PI**2*radius*core**2
  }
}
