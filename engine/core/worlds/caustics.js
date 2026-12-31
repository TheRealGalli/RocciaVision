// Orthographic illumination along local -Y. A uniform incoming flux
// is focused by the actual ray map. No brightness boost at a fold.
const tau=2*Math.PI
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))
const modes=[[1,0,1],[1.31,1.24,.62],[1.75,-.91,.38]]
const controls={
  seed:[149,'fixed surface phases and ray identities, integer 0–65535'],
  clock:['T','wave clock in seconds. Use T for slow motion and consecutive shots'],
  width:[1240,'illuminated span along X, 150–5000 local units'],
  depth:[1180,'illuminated span along Z, 150–5000 local units'],
  floorY:[-222,'horizontal receiving plane, -3000 to 3000'],
  height:[444,'still water depth above the floor, 80–2400'],
  wavelength:[190,'length of the primary wave, 72–960'],
  amplitude:[14,'maximum combined wave height above still water, 0–120, capped at .105 wavelengths and .35 water depth'],
  gravity:[1120,'gravity in local units per second squared, 0–3500. Keep fixed during a shot'],
  heading:[19,'direction of the main wave in degrees from +X toward +Z'],
  crossing:[1,'relative strength of the two crossing wave trains, 0–1.35. Zero gives parallel bands'],
  ior:[1.333,'refractive index below the interface, 1–1.65. At 1 there is no bending'],
  extinction:[.57,'optical thickness per 1000 local units, 0–4. Zero suppresses the volumetric light'],
  rays:[1,'visibility along the submerged rays, 0–3'],
  skin:[1,'visibility of reflected light on the surface, 0–3'],
  intensity:[1,'incident flux multiplier, 0–2'],
  echo:[.46,'time in seconds for the musical light to sweep across X, 0–3'],
  track:[0,'world signal 0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
  pulse:[.55,'musical modulation of incoming light, 0–2']
}

export const causticPresets={
  waterLight:{name:'caustics',about:'Luce rifratta in acqua / crossed caustics',
    set:{width:1240,depth:1180,floorY:-222,height:444,wavelength:190,amplitude:14,crossing:1}},
  broadLight:{name:'caustics',about:'Onde larghe e raggi profondi / long waves and deep shafts',
    set:{floorY:-300,height:600,wavelength:290,amplitude:23,crossing:.38,rays:1.75,skin:.52}},
  lightBands:{name:'caustics',about:'Fasce parallele sul fondale / parallel underwater bands',
    set:{floorY:-222,height:444,wavelength:153,amplitude:8,crossing:0,heading:90,rays:.42,skin:.33}}
}

function geometry(s){
  const read=(k,lo,hi)=>{
    const v=s[k]===undefined?controls[k][0]:s[k]
    if(!Number.isFinite(v))throw TypeError('caustics.'+k+' requires a fixed number for bounds')
    return clamp(v,lo,hi)
  }
  const height=read('height',80,2400),wavelength=read('wavelength',72,960)
  return {height,wavelength,crossing:read('crossing',0,1.35),
    amplitude:Math.min(.105*wavelength,.35*height,read('amplitude',0,120)),
    width:read('width',150,5000),depth:read('depth',150,5000),
    floorY:read('floorY',-3000,3000),ior:read('ior',1,1.65)}
}

// A point at any phase is contained in the input rectangle dilated by
// offset. The deflection angle theta - asin(sin(theta)/ior) increases with
// the slope. Bound height and gradient independently, then intersect -Y.
export function causticBounds(set={}){
  if(!set||typeof set!=='object'||Array.isArray(set))throw TypeError('Expected caustics settings')
  const {height,wavelength,crossing,amplitude,width,depth,floorY,ior}=geometry(set)
  const slope=modes.reduce((sum,[f,,w],j)=>sum+f*w*(j?crossing:1),0)*
    (tau/wavelength)*amplitude/(1+crossing)
  const c=1/Math.hypot(1,slope),eta=1/ior
  const ct=Math.sqrt(1-eta*eta*(1-c*c))
  const b=c*(1-eta*eta)/(ct+eta*c)
  const offset=(height+amplitude)*b*slope/(eta+b)
  const level=floorY+height,x=width/2+offset,z=depth/2+offset
  const mid=(height+amplitude)/2
  return {min:[-x,floorY,-z],max:[x,level+amplitude,z],center:[0,floorY+mid,0],
    radius:Math.hypot(Math.hypot(width/2,depth/2)+offset,mid),
    offset,slope,level,amplitude}
}

// Same integer hash as h in base.wgsl. Use it once per mode per sheet.
function phaseSeed(i,k){
  let a=Math.imul(i,374761393)^Math.imul(k,668265263)
  a=Math.imul(a^(a>>>15),2246822519)
  a=Math.imul(a^(a>>>13),3266489917)
  return Math.fround((a^(a>>>16))>>>0)/4294967296
}

// P+82..84 are free for this world (fewer than 24 scalar controls).
// P+87..91 remain available for the time maps. Interpolate the sine and
// cosine coefficients across the shutter, never a wrapped angle.
function sheet(rows,s,{P}){
  const {height,wavelength,crossing,amplitude}=geometry(s)
  const heading=s.heading*Math.PI/180
  const gravity=clamp(s.gravity,0,3500)
  const seed=clamp(Math.floor(s.seed),0,65535)
  for(const [j,[frequency,direction,weight]] of modes.entries()){
    const k=tau*frequency/wavelength
    const a=amplitude*weight*(j?crossing:1)/(1+crossing)
    const w=Math.sqrt(gravity*k*Math.tanh(k*height))
    const phase=tau*phaseSeed(seed,2860+j)-s.clock*w
    rows[P+82+j]=[k*Math.cos(heading+direction),k*Math.sin(heading+direction),
      a*Math.cos(phase),a*Math.sin(phase)]
  }
}

export default {
  name:'caustics',
  about:'A parallel beam refracted by three free surface waves. Point density focuses the light on a horizontal floor. Keep the wave parameters fixed and animate clock. A musical sweep changes the incoming flux. No model collisions or coupling to ripples.',
  camera:{distance:2590,lens:1350,tilt:38,turn:'-9+18*p',focus:2590},
  light:{exposure:1.24,glow:.23,whiteGlow:.04,pointShoulder:1},
  set:controls,sheet,
  wgsl:`
// m = (kx, kz, A cos(phi), A sin(phi)). Height and its exact gradient.
fn rv_caustic_mode(q:vec2f,m:vec4f)->vec3f{
  let phase=dot(m.xy,q);
  let co=cos(phase);
  let si=sin(phase);
  return vec3f(m.z*si+m.w*co,m.xy*(m.z*co-m.w*si));
}
fn w_caustics(i:u32,P:u32)->R{
  var o:R;
  let id=i^(u32(clamp(floor($seed),0.,65535.))*1664525u);
  let uv=vec2f(h(id,2863u),h(id,2864u))-.5;
  let q=uv*clamp(vec2f($width,$depth),vec2f(150.),vec2f(5000.));
  let wave=rv_caustic_mode(q,p(P+82u))+rv_caustic_mode(q,p(P+83u))+rv_caustic_mode(q,p(P+84u));
  let bottom=clamp($floorY,-3000.,3000.);
  let column=clamp($height,80.,2400.)+wave.x;

  // Snell for a vertical incident ray. The rationalized form gives
  // exactly zero lateral bending when the two media have equal indices.
  let eta=1./clamp($ior,1.,1.65);
  let c=inverseSqrt(1.+dot(wave.yz,wave.yz));
  let ct=sqrt(max(0.,1.-eta*eta*(1.-c*c)));
  let bend=c*(1.-eta*eta)/(ct+eta*c);
  let path=column/(eta+bend);
  let shift=wave.yz*(path*bend);
  let rs=(eta*c-ct)/(eta*c+ct);
  let rp=(eta*ct-c)/(eta*ct+c);
  let reflected=.5*(rs*rs+rp*rp);
  let tauWater=.001*clamp($extinction,0.,4.)*path;

  // Fixed roles preserve the same addresses through a change in light.
  // Divide by the sampling probability. With unit visibility the expected
  // surface, volume and floor contributions sum to one per incident ray.
  let role=h(id,2865u);
  var f=1.;
  var weight=0.;
  var tint=vec3f(.21,.70,.09);
  if(role<.07){
    f=0.;
    weight=clamp($skin,0.,3.)*reflected/.07;
    tint=vec3f(.67,.24,.09);
  }else if(role<.23){
    f=h(id,2866u);
    weight=clamp($rays,0.,3.)*(1.-reflected)*exp(-tauWater*f)*tauWater/.16;
    tint=vec3f(.30,.33,.37);
  }else{
    weight=(1.-reflected)*exp(-tauWater)/.77;
  }
  o.p=vec3f(q.x+f*shift.x,bottom+(1.-f)*column,q.y+f*shift.y);
  let edge=sm((.5-max(abs(uv.x),abs(uv.y)))*13.);
  var flux=clamp($intensity,0.,2.);
  if($pulse>0.){
    let delay=clamp($echo,0.,3.)*(uv.x+.5);
    let song=rv_score_time(P,tt-delay,delay);
    let hit=clamp(musica(song,i32(clamp($track,0.,4.))),0.,1.);
    flux*=1.+clamp($pulse,0.,2.)*hit;
  }
  let gain=flux*edge*1458000.*U*U/f32(NP)*min(3.,1./max(.01,p(P+1u).w));
  let energy=.077*gain*weight*tint;
  o.w=energy.x;o.r=energy.y;o.k=energy.z;
  return o;
}`
}
