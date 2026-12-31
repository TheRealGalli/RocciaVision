// Grains on a simply supported square. The original research world named
// "chladni" has a different clock, shape and ABI and remains independent.
const nodalPlate={
  name:'nodalPlate',
  about:'A fixed bed of grains migrates towards the nodes of two superposed square-plate modes. Each downhill path has a finite duration. A centre-out pulse drives hops and glints. Fixed mode and geometry, no collision with other layers.',
  camera:{distance:1930,lens:1350,tilt:'61+16*p',turn:'-8+15*p',focus:1930},
  light:{exposure:1.28,glow:.24,whiteGlow:.04,pointShoulder:1},
  set:{
    seed:[109,'fixed grain identity, integer 0–65535'],
    clock:['T','absolute simulation seconds. Keep T for musical travel across camera cuts'],
    start:[0,'onset in simulation seconds, -900 to 900. With T, use the shot start to reset'],
    duration:[5.2,'seconds by which all grains have reached the nodal bands, .5–90'],
    side:[906,'square side in local XZ units, 120–3600'],
    floorY:[0,'rest level, -4000 to 4000 local units'],
    tiles:[3,'integer 1–8. Modes (tiles, tiles × harmonic) and the exchanged pair'],
    harmonic:[3,'2 for alternating diagonals or 3 for crosses and loops'],
    polarity:[1,'+1 adds the modes, -1 subtracts. At harmonic 3, +1 gives loops and -1 crosses'],
    band:[5,'maximum runout from a node in local units, 0–24. Capped at 8% of a cell'],
    stagger:[.42,'fraction of duration for the centre-out start, 0–.65'],
    flex:[12,'peak displacement of the plate, 0–60, capped at 10% of a cell'],
    frequency:[3,'visible oscillation cycles/s, 0–8. Keep below half the frame rate'],
    hop:[68,'contact-relative apex of a full .35 second jump, 0–240 units'],
    echo:[.62,'seconds for a pulse to reach a corner from the centre, 0–3'],
    pulse:[1,'hop and glint response to the travelling signal, 0–2'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    intensity:[1,'overall brightness, 0–3']
  },
  wgsl:`
// Unit cells with phases x,z from 0 to pi. Up to parity and the common
// sin(x) sin(z), the paired modes are
//   harmonic 2: cos(z) + sign cos(x)
//   harmonic 3: 4 cos²(z) - 1 + sign (4 cos²(x) - 1).
// Work in the original cell forever. A nearest-line test alone can
// direct a grain uphill. The slope along the closest grid normal
// decides whether to choose that edge or an interior branch instead.
fn rv_plate_node(q:vec2f,twice:bool,sg:f32)->vec2f{
  let c=cos(PI*q);
  let u=c*c;
  let hi=max(u.x,u.y);
  let lo=min(u.x,u.y);
  let edge=select(3.*hi+sg*lo>=2.25+.25*sg,2.*hi+sg*c.x*c.y>=1.,twice);
  if(edge){
    let targetEdge=step(vec2f(.5),q);
    return select(vec2f(q.x,targetEdge.y),vec2f(targetEdge.x,q.y),hi>lo);
  }
  if(twice || sg<0.){
    let flip=select((q.x-.5)*(q.y-.5)<0.,sg>0.,twice);
    let a=.5*(q.x+select(q.y,1.-q.y,flip));
    return vec2f(a,select(a,1.-a,flip));
  }
  // The rounded branch is a circle of squared radius 1/2 in cosine
  // coordinates. The centre has no preferred direction.
  if(hi+lo<1.e-12){return vec2f(.25,.5);}
  return acos(clamp(c*sqrt(.5/(hi+lo)),vec2f(-1.),vec2f(1.)))/PI;
}

fn rv_plate_mode(q:vec2f,twice:bool,sg:f32,parity:f32)->f32{
  let c=cos(PI*q);
  let s=sin(PI*q);
  let b=select(2.*(c.y*c.y+sg*c.x*c.x)-.5*(1.+sg),c.y+sg*c.x,twice);
  return parity*s.x*s.y*b;
}

fn rv_plate_ease(u:f32)->f32{
  // Evaluate the nearer end to avoid float cancellation near rest.
  let a=min(u,1.-u);
  let q=a*a*a*(10.+a*(6.*a-15.));
  return select(q,1.-q,u>.5);
}

fn rv_plate_pulse(P:u32,time:f32,delay:f32)->f32{
  let emitted=rv_score_time(P,time-delay,delay);
  // musica linearly interpolates two 60 Hz samples. Use the previous
  // interval so even a sharp unfiltered control cannot arrive early.
  let value=musica(emitted-1./60.,i32(clamp($track,0.,4.)));
  return clamp($pulse,0.,2.)*clamp(value,0.,1.);
}

fn w_nodalPlate(i:u32,P:u32)->R{
  var o:R;
  let id=i^(u32(clamp($seed,0.,65535.))*1664525u);
  let uv=vec2f(h(id,1270u),h(id,1271u));
  let tiles=floor(clamp($tiles,1.,8.));
  let side=clamp($side,120.,3600.);
  let cell=side/tiles;
  let ij=min(floor(tiles*uv),vec2f(tiles-1.));
  let src=tiles*uv-ij;
  let across=select(1.,-1.,fract(.5*(ij.x+ij.y))>.25);
  let twice=$harmonic<2.5;
  let parity=select(across,select(1.,-1.,fract(.5*ij.x)>.25),twice);
  let sg=select(-1.,1.,$polarity>=0.)*select(1.,across,twice);
  let node=rv_plate_node(src,twice,sg);
  let band=min(clamp($band,0.,24.),.08*cell);
  let grain=h(id,1272u);
  let gap=band*grain;
  let travel=node-src;
  let stepSize=max(0.,1.-gap/max(1.e-6,cell*length(travel)));
  let dst=src+stepSize*travel;

  let time=$clock;
  let t=time-clamp($start,-900.,900.);
  let rho=min(1.,1.41421356*length(uv-vec2f(.5)));
  let duration=clamp($duration,.5,90.);
  let stagger=clamp($stagger,0.,.65);
  let onset=duration*stagger*(.84*rho+.16*h(id,1273u));
  let span=duration*(1.-stagger);
  let u=clamp((t-onset)/span,0.,1.);
  let settled=rv_plate_ease(u);
  let q=mix(src,dst,settled);
  let delay=rho*clamp($echo,0.,3.);
  var flash=0.;
  if($pulse>0.){flash=rv_plate_pulse(P,time,delay);}
  var flight=0.;
  var wave=0.;
  if(u>0. && u<1.){
    // Equally spaced excitation windows, each at most .35 seconds.
    // The local mode and pressure at takeoff fix the departure speed.
    // During a hop the height is ballistic relative to the moving bed.
    let jumps=ceil(span/(.25+.1*h(id,1274u)));
    let dt=span/jumps;
    let j=floor(u*jumps);
    let age=u*jumps-j;
    let launch=mix(src,dst,rv_plate_ease(j/jumps));
    var pressure=0.;
    if($pulse>0.){pressure=rv_plate_pulse(P,time,delay+age*dt);}
    let drive=abs(rv_plate_mode(launch,twice,sg,parity));
    let air=sqrt(clamp(drive*(.54+.23*pressure)*(.72+.28*h(id,1275u)),0.,1.));
    let period=dt/.35;
    flight=4.*period*period*max(0.,age*(air-age));
    let phase=2.*PI*fract(t*clamp($frequency,0.,8.));
    let fade=sm(9.*u)*sm(9.*(1.-u));
    wave=fade*min(.1*cell,clamp($flex,0.,60.))*sin(phase)*rv_plate_mode(q,twice,sg,parity);
  }
  let xz=(ij+q-vec2f(.5*tiles))*cell;
  let pile=.56*band*settled*(1.-grain*grain)*h(id,1276u);
  let lift=wave+pile+flight*clamp($hop,0.,240.);
  o.p=vec3f(xz.x,clamp($floorY,-4000.,4000.)+lift,xz.y);

  // Approximate illuminated area from the length and thickness of the
  // branches. No culling or reseeding at a node or during the transfer.
  let lengthFactor=select(select(2.83,1.62,sg>0.),1.414,twice);
  let lines=2.*(tiles+1.)+lengthFactor*tiles;
  let cover=min(1.,lines*(2.*band+1.5)/side);
  let samples=f32(NP)*max(.005,p(P+1u).w);
  let eye=p(2u).xyz-p(P+2u).xyz;
  let lens=p(2u).w*p(P+1u).y*side;
  let area=lens*lens/max(64.,dot(eye,eye));
  let gain=clamp(area/samples,.016,.9)*clamp($intensity,0.,3.);
  let grainLight=.55+.65*h(id,1277u)+1.2*pow(h(id,1278u),10.);
  let fill=mix(.28,.65*sqrt(cover),settled);
  let light=gain*fill*grainLight*(.76+.31*uv.x+.11*uv.y+.42*flight+.42*flash);
  let hue=.13+.63*rho+.12*h(id,1279u);
  o.w=light*(.22+.25*flash+.33*flight);
  o.r=light*(1.-hue);
  o.k=light*hue;
  return o;
}`
}
export default nodalPlate

// Conservative local bounds for the whole trajectory, including sound.
export function plateEnvelope(settings={}){
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw TypeError('Expected nodalPlate settings')
  const fixed=(key,lo,hi)=>{
    const value=settings[key]===undefined?nodalPlate.set[key][0]:settings[key]
    if(!Number.isFinite(value))throw TypeError('nodalPlate.'+key+' needs a fixed number for bounds')
    return Math.max(lo,Math.min(value,hi))
  }
  const tiles=Math.floor(fixed('tiles',1,8)),side=fixed('side',120,3600)
  const floor=fixed('floorY',-4000,4000),band=Math.min(fixed('band',0,24),.08*side/tiles)
  const flex=Math.min(fixed('flex',0,60),.1*side/tiles)
  const half=side/2
  return {min:[-half,floor-flex,-half],max:[half,floor+flex+.56*band+fixed('hop',0,240),half],
    side,band,tiles,end:fixed('start',-900,900)+fixed('duration',.5,90),
    maxDelay:fixed('echo',0,3)+.35}
}
