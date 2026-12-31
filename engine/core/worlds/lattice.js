// One permanent tile and local address for every sample. The four edges of
// each slab close onto the neighbouring edges to form a connected net.
// All impulses are retimed in material space, before folding the floor.
export default {
  name:'lattice',
  about:'A musical checkerboard of rigid slabs. Pull the same points into elastic wires, a diagonal mesh or a twisted tunnel. Rotate the net with tilt:90 to use it as a backdrop.',
  camera:{distance:1750,lens:1350,tilt:24,turn:-12},
  light:{exposure:1.45,glow:.26,whiteGlow:.04},
  set:{
    cols:[16,'fixed column count 2–128'],
    rows:[24,'fixed row count 2–128'],
    spacing:[140,'tile pitch, 16–600 scene units'],
    gap:[.075,'gap as a fraction of pitch, 0–0.8'],
    checker:[.8,'alternating tile contrast 0–1'],
    net:[0,'0 solid tiles, 1 elastic wire net'],
    diagonal:[0,'0 square net, 1 add diagonal braces'],
    sag:[.2,'string deflection in cell lengths, 0–1.5'],
    bend:[0,'fold around Z from -1 to 1. At 1 add y = -cols*spacing/(2*pi) for a centred tunnel'],
    twist:[0,'total longitudinal twist, radians -12 to 12'],
    wave:[1,'travelling impulse strength 0–3'],
    speed:[1380,'wave velocity 100–12000 units per second'],
    originX:[0,'wave source X on the unfolded floor'],
    originZ:[0,'wave source Z on the unfolded floor'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    unison:[.35,'independent synchronous lift of the entire floor, 0–3'],
    voice:[.4,'spectral relief 0–3, disable with 0'],
    drift:[0,'rolling swell even in silence, 0–2'],
    bright:[1,'light strength 0–5']
  },
  wgsl:`
// Smooth the leading edge and include a delayed rebound. Zero before impact.
fn latPulse(t:f32,k:i32)->f32 {
  return .28*musica(t,k)+.44*musica(t-.033,k)+.28*musica(t-.066,k)-.66*musica(t-.19,k);
}
fn w_lattice(i:u32,P:u32)->R {
  var o:R;
  let cells=clamp(round(vec2f($cols,$rows)),vec2f(2.),vec2f(128.));
  let pitch=clamp($spacing,16.,600.);
  let size=cells*pitch;
  let index=min(cells-1.,floor(vec2f(h(i,621u),h(i,622u))*cells));
  let centre=(index+.5-.5*cells)*pitch;
  let even=((u32(index.x)+u32(index.y))&1u)==0u;
  let wire=clamp($net,0.,1.);
  let raw=vec2f(h(i,623u),h(i,624u))-.5;
  let useX=abs(raw.x)>abs(raw.y);
  let edge=max(abs(raw.x),abs(raw.y));
  // Radial projection maps a uniform square onto its four borders evenly.
  let edgeUV=raw*(.5/max(.000001,edge));
  let u=select(edgeUV.x,edgeUV.y,useX);
  let diagonal=select(0.,clamp($diagonal,0.,1.),h(i,625u)<.36);
  let line=mix(edgeUV,vec2f(u,select(-u,u,even)),diagonal);
  let side=h(i,626u)<.16;
  let tile=select(raw,edgeUV,side)*(1.-clamp($gap,0.,.8));
  let uv=mix(tile,line,wire);
  let plane=centre+uv*pitch;
  // Rigid slabs sample at their centres. Every shared wire knot samples
  // the same field on either side of the join, even at full extension.
  let material=centre+uv*(pitch*wire);
  let bend=clamp($bend,-1.,1.);
  let source=vec2f($originX,$originZ);
  let delta=material-source;
  let axis=mix(delta.x,size.x/PI*sin(PI*delta.x/size.x),abs(bend));
  let distanceToSource=length(vec2f(axis,delta.y));
  let arrival=tt-distanceToSource/clamp($speed,100.,12000.);
  let channel=i32(clamp(round($track),0.,4.));
  let lift=clamp($unison,0.,3.)*latPulse(tt,channel);
  let crest=latPulse(arrival,channel)*clamp($wave,0.,3.)/(1.+distanceToSource*.00032);
  let vocal=clamp($voice,0.,3.)*voce(arrival,.08+.9*abs(axis)*2./size.x);
  let sway=clamp($drift,0.,2.)*sin(material.y*.007-tt*1.6+1.6*cos(material.x*4.*PI/size.x));
  let height=pitch*(.40*lift+.90*crest+.37*vocal+.62*sway);
  // A lifted wire is taut at the travelling crest. Deflection is zero
  // exactly at each vertex, including the ends of the diagonal braces.
  let bow=max(0.,1.-4.*u*u);
  let slack=clamp($sag,0.,1.5)*bow/(1.+2.*abs(crest));
  let thickness=select(0.,.17*h(i,627u),side);
  let relief=height-pitch*mix(thickness,slack,wire);
  var crossSection=vec2f(plane.x,relief);
  if(abs(bend)>.0001){
    let radius=size.x/(2.*PI*bend);
    let angle=plane.x/radius;
    crossSection=vec2f((radius-relief)*sin(angle),radius*(1.-cos(angle))+relief*cos(angle));
  }
  let pivot=bend*size.x/(2.*PI);
  let spin=clamp($twist,-12.,12.)*plane.y/size.y;
  let d=crossSection-vec2f(0.,pivot);
  let co=cos(spin);let si=sin(spin);
  o.p=vec3f(co*d.x-si*d.y,pivot+si*d.x+co*d.y,plane.y);
  let joint=sm((abs(u)-.43)*14.3);
  let shade=select(1.-.94*clamp($checker,0.,1.),1.,even);
  let face=select(.16*shade+.075*sm(22.*(edge-.45)),.047+.12*abs(crest),side);
  let thread=(.071+.18*joint)*(1.-.45*diagonal);
  let grain=.52+1.75*pow(h(i,628u),4.);
  let glint=sm(.54-plane.x/size.x-.45*plane.y/size.y);
  let w=mix(face,thread,wire)*(.62+.86*glint)*grain*clamp($bright,0.,5.);
  o.w=w*(.6+.38*abs(crest)+.23*vocal);
  o.r=w*(.35+.53*abs(crest));
  o.k=w*(.25*joint+.45*vocal);
  return o;
}`
}
