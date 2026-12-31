// Test bodies orbit one fixed focus. Each slot fixes a, e, plane, apsis
// and initial mean anomaly. A trail samples that same orbit at earlier
// simulation times. Both exposure passes work without a trajectory cache.
const orbital = {
  name:'orbital',
  about:'Kepler ellipses about the layer origin. Bodies speed up at periapsis and keep the same face towards the focus. Narrow bands, inclined swarms and optional orbital trails. Keep elements fixed and animate clock. Musical light crosses the bands without moving any body. No collisions or mutual attraction.',
  camera:{distance:1870,lens:1350,tilt:32,turn:'-14+24*p',focus:1870},
  light:{exposure:1.24,glow:.24,whiteGlow:.04},
  set:{
    seed:[73,'fixed body identity, integer 0–65535'],
    bodies:[126,'number of orbiting bodies, integer 1–4096'],
    inner:[246,'lower bound for semi-major axes, 120–1800 local units'],
    outer:[511,'upper bound for semi-major axes, inner–2400. Set equal to inner for a shared period'],
    bands:[4,'evenly spaced bands of semi-major axes, integer 1–16 up to bodies'],
    fill:[.43,'filled fraction within each band, 0 at midline to 1 without gaps'],
    eccentricity:[.19,'shared eccentricity, 0 circular to .84 elliptical'],
    inclination:[4,'cone half-angle for orbital normals about +Y, 0 coplanar to 180 isotropic degrees'],
    apsis:[28,'periapsis in the XZ plane from +X towards -Z before inclination, degrees'],
    spread:[3,'random variation either side of apsis, 0–180 degrees'],
    retrograde:[0,'fraction with reversed travel in the same planes, 0–1'],
    gravity:[365,'central acceleration at 300 local units, 10–1200 local units/s². Keep constant'],
    radius:[10,'nominal body radius, 1.5–72 units with each radius capped at 12% of periapsis distance'],
    trail:[.29,'wake in simulation seconds, 0–2 up to 85% of one period. Zero keeps only bodies'],
    clock:['T','simulation seconds on the clip clock. Hold, scrub or integrate speed to change pace'],
    echo:[.57,'musical delay across the bands and into trails, 0–3 seconds'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    pulse:[1.04,'light response, 0–2'],
    intensity:[1,'overall brightness, 0–3']
  },
  wgsl:`
// Solve E - e sin(E) = M on [-pi,pi]. Three Halley steps suffice for
// e <= .84. At M = 0 choose E = 0 exactly. Returns cos(E), sin(E).
fn rv_orbital_kepler(m:f32,e:f32)->vec2f{
  var a=m+.82*e*sign(m);
  for(var k=0u;k<3u;k++){
    let b=e*sin(a);
    let d=1.-e*cos(a);
    let f=(a-m)-b;
    a-=f*d/(d*d-.5*f*b);
  }
  return vec2f(cos(a),sin(a));
}
fn w_orbital(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let count=u32(clamp($bodies,1.,4096.));
  let slot=i%count;
  let key=(slot*2654435761u)^seed;
  let bands=min(count,u32(clamp($bands,1.,16.)));
  let band=slot%bands;
  let members=1u+(count-1u-band)/bands;
  let rank=(f32(slot/bands)+h(key,1101u))/f32(members);
  let lane=(f32(band)+.5+clamp($fill,0.,1.)*(rank-.5))/f32(bands);
  let inner=clamp($inner,120.,1800.);
  let outer=clamp($outer,inner,2400.);
  let axis=inner+(outer-inner)*lane;
  let e=clamp($eccentricity,0.,.84);
  let radius=min(.12*axis*(1.-e),clamp($radius,1.5,72.)*(.66+.68*h(key,1102u)));

  // mu = g(300)*300². A uniform mean anomaly gives equal areas in
  // equal times. Reduce turns before adding the small wake offset.
  let mu=90000.*clamp($gravity,10.,1200.);
  let motion=sqrt(mu/(axis*axis*axis));
  let rate=motion/(2.*PI);
  let sense=select(1.,-1.,$retrograde>=1. || h(key,1103u)<$retrograde);
  let wake=min(clamp($trail,0.,2.),.85/rate);
  let sampleU=clamp((h(id,1104u)-.34)/.66,0.,1.);
  let elapsed=fract($clock*rate)-wake*sampleU*rate;
  let mean=2.*PI*(fract(.5+h(key,1105u)+sense*elapsed)-.5);
  let cs=rv_orbital_kepler(mean,e);
  let ellipse=vec2f(cs.x-e,sqrt(1.-e*e)*cs.y);
  let distanceRatio=1.-e*cs.x;

  // Uniform solid angle inside the selected cone. Tilt about a horizontal
  // line of nodes. With zero inclination the node has no effect on apsis.
  let peri=($apsis+clamp($spread,0.,180.)*(2.*h(key,1106u)-1.))*PI/180.;
  let c=cos(peri);
  let s=sin(peri);
  let baseOrbit=vec3f(c*ellipse.x-s*ellipse.y,0.,-s*ellipse.x-c*ellipse.y);
  let azimuth=2.*PI*h(key,1107u);
  let node=vec3f(cos(azimuth),0.,-sin(azimuth));
  let up=vec3f(0.,1.,0.);
  let ct=1.-h(key,1108u)*(1.-cos(clamp($inclination,0.,180.)*PI/180.));
  let st=sqrt(max(0.,1.-ct*ct));
  let plane=ct*up+st*cross(node,up);
  let centre=axis*(ct*baseOrbit+st*cross(node,baseOrbit)+(1.-ct)*dot(node,baseOrbit)*node);
  let radial=normalize(centre);
  let along=cross(plane,radial);
  let grain=sfera(id,1109u);
  let normal=grain.x*radial+grain.y*plane+grain.z*along;
  let speed=axis*motion*sqrt((1.+e*cs.x)/distanceRatio);
  let run=wake*speed;
  let neck=sm(sampleU*run/(1.6*radius));
  let width=.32*(1.-.78*sampleU);
  o.p=centre+radius*normal*mix(1.,width,neck);

  // A single small sphere can put a million samples on a few pixels.
  // Concentrate its radiance on fixed labels to stay above the frame
  // accumulator's 1/2048 quantization. Every label keeps its position.
  // Density is independent of the view, current anomaly and musical pulse.
  let share=max(.005,p(P+1u).w);
  let span=wake*axis*motion/radius;
  let nominal=.34+.66/(1.+.62*span);
  let perBody=share*f32(NP)/f32(count);
  let lit=min(1.,max(32.,140.*U*U*radius*radius/nominal)/perBody);
  if(h(id,1112u)>lit){return o;}

  // The travelling pulse only controls light. At trail=0 the same
  // points return to the rigid body, including their musical phase.
  var beat=0.;
  if($pulse>0.){
    let front=select(0.,lane,outer>inner);
    // Periapsis speeds cannot make the delayed score run backwards.
    let tailPhase=sm(sampleU*span/1.6);
    let delay=clamp($echo,0.,3.)*mix(front,1.,.5*tailPhase*sampleU);
    let t=rv_score_time(P,tt-delay,delay);
    beat=clamp($pulse,0.,2.)*clamp(musica(t,i32(clamp($track,0.,4.))),0.,1.);
  }
  let cam=p(2u);
  let scale=p(P+1u).y;
  let angles=p(P+3u).xyz;
  let eye=cam.xyz-p(P+2u).xyz-giro(o.p*scale,angles);
  let inv=1./max(64.,dot(eye,eye));
  let view=eye*sqrt(inv);
  let n=giro(normal,angles)*select(1.,-1.,scale<0.);
  let facing=clamp(dot(view,n),0.,1.);
  let rim=(1.-facing)*(1.-facing);
  let sun=max(0.,-grain.x);
  let flux=2./(1.+distanceRatio*distanceRatio);
  // Projected areas per sample of a sphere and a tapered ribbon.
  let pixels=cam.w*scale;
  let area=pixels*pixels*inv/(perBody*lit);
  let fraction=.34+.66/(1.+.62*run/radius);
  let body=min(3.,4.*PI*area*radius*radius/fraction)*facing;
  let skin=body*(.17+.59*flux*sun+.19*rim);
  let strip=min(1.,area*2.*width*radius*run/.66);
  let tail=strip*(.34+.16*flux)*(1.-sm(sampleU));
  let light=mix(skin,tail,neck)*clamp($intensity,0.,3.);
  let tint=.66*lane+.34*h(key,1111u);
  o.w=light*(.19+.23*sun*(1.-neck)+.46*beat);
  o.r=light*(1.-.82*tint)*(.78+.36*beat);
  o.k=light*(.08+.91*tint)*(.72+.55*beat);
  return o;
}`
}
export default orbital

// Analytic local bounds for layout and camera planning before rendering.
// Ignore common layer transforms. Leave clearance for numerical roundoff.
export function orbitalEnvelope(set={}){
  if(!set||typeof set!=='object'||Array.isArray(set))throw TypeError('Expected orbital settings')
  const fixed=(key,lo,hi)=>{
    const value=set[key]===undefined?orbital.set[key][0]:set[key]
    if(!Number.isFinite(value))throw TypeError('orbital.'+key+' needs a fixed number for bounds')
    return Math.max(lo,Math.min(value,hi))
  }
  const bodies=Math.floor(fixed('bodies',1,4096))
  const bands=Math.floor(fixed('bands',1,Math.min(16,bodies)))
  const inner=fixed('inner',120,1800)
  const outer=fixed('outer',inner,2400)
  const gap=.5*(1-fixed('fill',0,1))*(outer-inner)/bands
  const axisMin=inner+gap,axisMax=outer-gap
  const e=fixed('eccentricity',0,.84)
  const maxRadius=1.34*fixed('radius',1.5,72)
  const radius=a=>Math.min(.12*a*(1-e),maxRadius)
  const mu=90000*fixed('gravity',10,1200)
  const period=a=>2*Math.PI*Math.sqrt(a**3/mu)
  return {
    mu,axisMin,axisMax,
    clearRadius:axisMin*(1-e)-radius(axisMin),
    outerRadius:axisMax*(1+e)+radius(axisMax),
    periodMin:period(axisMin),periodMax:period(axisMax),
    speedMax:Math.sqrt(mu*(1+e)/(axisMin*(1-e)))
  }
}
