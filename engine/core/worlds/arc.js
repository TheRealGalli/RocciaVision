// Fixed particle identities, a shared polylined centre and anchored forks.
// Time rotates the displacement coefficients, never the hash addresses.
export default {
 name:'arc',
 about:'A branching electrical discharge between vertical contacts. White core, main-colour filaments and a second-colour corona. Kick pressure travels up the channel and out to the tips.',
 camera:{distance:1750,lens:1270,turn:'-14+28*p',tilt:5,focus:1750},
 light:{exposure:1.24,tone:1,glow:.48,whiteGlow:.085},
 set:{
  intensity:[.95,'brightness of the whole discharge and contacts, 0–1'],
  seed:[88,'fixed identity, integer 0–65535'],
  span:[1080,'distance between contact tips along Y, 100–4000'],
  branches:[9,'number of side channels with smaller forks, 0–24, fractional values fade the next one in'],
  reach:[290,'length of lateral channels, 0–1000'],
  filaments:[4,'central channel and fine parallel strands, integer 1–8'],
  bend:[.9,'large-scale deflection, 0–2'],
  roughness:[.85,'small angular bends on the discharge, 0–2'],
  depth:[1,'spread of channels along Z, 0–1.5'],
  width:[3.8,'core radius in local units, 0.5–24'],
  corona:[1.05,'coloured halo light, 0–2'],
  second:[.68,'fraction of halo and fork light in the second colour, 0–1'],
  phase:[{speed:'1.22+.32*energy'},'integrated motion in radians, use a number to hold the shape'],
  pulse:[1,'local response to kick along each path, 0–2'],
  speed:[1760,'speed of the kick front in local units per second, 200–6000'],
  electrodes:[1,'paired contact tips and collars, 0–1'],
  strikeAt:[-1,'seconds from video start for a single travelling discharge, negative for continuous audio'],
  strikeDecay:[.27,'duration of the passing front in seconds, 0.06–10']
 },
 wgsl:`
fn arc_noise(s:f32, cells:f32, key:u32, phi:f32)->vec2f {
 let x=s*cells;
 let bucket=u32(floor(x));
 let a=key+bucket;
 let b=a+1u;
 let q=fract(x);
 let d=mix(vec2f(h(a,802u),h(a,803u)),vec2f(h(b,802u),h(b,803u)),q)-vec2f(.5);
 let e=mix(vec2f(h(a,804u),h(a,805u)),vec2f(h(b,804u),h(b,805u)),q)-vec2f(.5);
 return d*(1.12+.78*cos(phi))+e*(1.28*sin(phi));
}
fn arc_spine(s:f32, key:u32, phi:f32, bend:f32, rough:f32)->vec2f {
 let waist=4.*s*(1.-s);
 let bow=arc_noise(s,5.,key,phi*.61)*.159;
 let elbow=arc_noise(s,13.,key+511u,phi*.95)*.081;
 let grain=arc_noise(s,39.,key+911u,phi*1.41)*.036+arc_noise(s,107.,key+1231u,phi*2.15)*.014;
 return waist*(bend*(bow+elbow)+rough*grain);
}
fn arc_twig(s:f32, key:u32, phi:f32, axis:vec3f, rough:f32)->vec3f {
 let jog=arc_noise(s,7.,key,phi*.87)*.19+arc_noise(s,23.,key+87u,phi*1.78)*.075;
 let offset=vec3f(jog.x,jog.y,jog.x*.61-jog.y*.32);
 return axis*s+rough*sm(4.*s)*offset;
}
fn w_arc(i:u32,P:u32)->R {
 var o:R;
 let amp=clamp($intensity,0.,1.);
 let seed=u32(clamp(floor($seed),0.,65535.))*1664525u;
 let id=i^seed;
 let kind=h(id,811u);
 let s=h(id,812u);
 let gap=clamp($span,100.,4000.);
 let phi=$phase;
 let width=clamp($width,.5,24.);
 let gain=amp*clamp(1.46e6*U*U/f32(NP),.24,1.35)*min(3.,1./max(.01,p(P+1u).w));
 let hue=clamp($second,0.,1.);
 let rough=clamp($roughness,0.,2.);
 let bend=clamp($bend,0.,2.);
 let depth=clamp($depth,0.,1.5);
 let speed=clamp($speed,200.,6000.);
 let pulse=clamp($pulse,0.,2.);
 if(kind<.095){
  // Rounded pole against a pair of fluted metal collars, fixed to the tips.
  let signY=select(-1.,1.,h(id,813u)>.5);
  let angle=h(id,814u)*2.*PI;
  let unit=min(gap*.053,58.);
  let ridge=exp(-abs(s-.55)*63.)+exp(-abs(s-.86)*63.);
  let radius=unit*(.43*sqrt(s)+.17*sm((s-.3)*26.)+.11*ridge);
  o.p=vec3f(radius*cos(angle),signY*(gap*.5+unit*s),radius*sin(angle));
  let hot=exp(-s*10.);
  let keyLight=pow(max(0.,cos(angle-2.02)),10.);
  let energy=gain*clamp($electrodes,0.,1.);
  o.w=energy*(.008+.125*keyLight+.095*hot+.043*ridge);
  o.r=energy*(.019+.21*hot+.109*ridge);
  o.k=energy*.054*hue*s;
  return o;
 }
 let spray=sfera(id,815u);
 let scatter=h(id,817u);
 let halo=sm((scatter-.49)*3.);
 var travel=gap*s;
 var strength=1.;
 var thickness=width;
 var white=.034;
 var dye=.043;
 var spot=vec3f(0.);
 if(kind<.51){
  let offset=arc_spine(s,seed,phi,bend,rough);
  let lanes=clamp(floor($filaments),1.,8.);
  let lane=min(7u,u32(8.*h(id,819u)));
  let fine=lane>0u&&f32(lane)<lanes;
  let wire=seed+lane*1511u;
  let wave=arc_noise(s,10.,wire,phi*1.31);
  let envelope=4.*s*(1.-s);
  let delta=select(vec2f(0.),wave*min(11.*width,.044*gap)*envelope,fine);
  let centre=offset*gap+delta;
  spot=vec3f(centre.x,(s-.5)*gap,centre.y*depth);
  thickness*=sm(48.*s)*sm(48.*(1.-s));
  if(fine){
   thickness*=.49;
   white*=.27;
   dye*=1.33;
  }
 }else{
  // Fixed slots let the next branch fade in without moving existing roots.
  let slot=min(23u,u32(h(id,820u)*24.));
  let key=seed+slot*2221u+701u;
  let reach=clamp($reach,0.,1000.);
  strength=sm($branches-f32(slot))*sm(reach/12.);
  let root=.13+.74*fract(.57+h(seed,821u)+f32(slot)*.618034);
  let angle=2.*PI*(h(key,822u)+.17)+.18*sin(phi*.61+f32(slot));
  let az=vec3f(cos(angle),.19+.57*h(key,823u),sin(angle));
  let run=reach*(.52+.48*h(key,824u));
  let start=arc_spine(root,seed,phi,bend,rough);
  let origin=vec3f(start.x*gap,(root-.5)*gap,start.y*gap);
  let fork=h(id,825u)<.24;
  let t=select(s,.36+.31*h(key,826u),fork);
  let axis=normalize(az);
  var twig=arc_twig(t,key,phi,axis,rough);
  travel=gap*root+run*t;
  if(fork){
   let side=select(-1.,1.,h(key,827u)<.5);
   let turn=angle+side*1.12;
   let branchAxis=normalize(vec3f(cos(turn),-.53,sin(turn)));
   twig+=.39*arc_twig(s,key+823u,phi,branchAxis,rough);
   travel+=.39*run*s;
  }
  spot=origin+run*twig;
  spot.z*=depth;
  thickness*=select(.72,.39,fork)*(1.-.62*s)*sm(30.*s);
  strength*=sm((1.-s)*3.2)*(.91-.37*s);
  white=.016;
  dye=.074;
 }
 var beat=0.;
 var flash=1.;
 if($strikeAt>=0.){
  // Absolute time, including the subframe sample. Avoid interpolation
  // across a step in the 60 Hz table and forbid light before arrival.
  let age=(tt-$strikeAt)-travel/speed;
  let duration=clamp($strikeDecay,.06,10.);
  if(age<=0. || age>=duration){return o;}
  let rise=min(.035,.2*duration);
  flash=sm(age/rise)*sm((duration-age)/(duration-rise));
  beat=pulse*flash;
 }else{
  beat=pulse*clamp(musica(tt-travel/speed,0),0.,1.);
 }
 let corona=clamp($corona,0.,2.);
 let radius=thickness*(.18+scatter*scatter*1.54+halo*scatter*9.)*(1.+beat*.19);
 o.p=spot+spray*radius;
 let grain=.54+.92*h(id,831u);
 let energy=gain*strength*grain*(1.+.41*beat)*flash;
 let bright=energy*mix(1.,corona,halo);
 let colour=hue*mix(.08,.95,halo);
 let tint=select(colour,max(colour,.65*hue),kind>=.51);
 o.w=bright*white*(1.-.98*halo);
 o.r=bright*dye*(1.-tint);
 o.k=bright*dye*tint;
 return o;
}`
}
