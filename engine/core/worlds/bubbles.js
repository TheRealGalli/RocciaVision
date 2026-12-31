// Fixed slots, analytical age. Particle ownership does not depend on frame order.
// The same samples trace a membrane, a collapsing lip and the ensuing spray.
export default {
  name:'bubbles',
  about:'Buoyant bubbles in a liquid. The rising membrane flattens with constant volume, opens at the free surface and forms a crown of spray and ripples. Keep motion controls fixed and animate intensity or clock. Pulse changes light only.',
  camera:{distance:1810,lens:1350,tilt:9,turn:'-8+16*p',focus:1810},
  light:{exposure:1.28,glow:.24,whiteGlow:.055,pointShoulder:1},
  set:{
    seed:[41,'fixed identity, integer 0–65535'],
    intensity:[.95,'brightness of the entire world, 0–1'],
    clock:['T','simulation time in seconds, decreasing to rewind. Set pulse to 0 for an audio-independent freeze'],
    groups:[31,'simultaneous bubble lifecycles, integer 1–220'],
    radius:[58,'typical undeformed radius, 6–180, limited by rise height'],
    surfaceY:[345,'local liquid level Y, -4000 to 4000'],
    height:[850,'source centre depth below the surface, 100–5000'],
    width:[940,'emitter width along X, 0–6000'],
    depth:[650,'emitter depth along Z, 0–6000'],
    terminal:[280,'reference terminal rise speed, 30–1300 units/s'],
    buoyancy:[810,'initial upward acceleration, 100–7000 units/s²'],
    flatten:[.3,'relative vertical compression at first contact, 0–0.6'],
    current:[15,'horizontal liquid current along X, -700 to 700 units/s'],
    currentZ:[-9,'horizontal liquid current along Z, -700 to 700 units/s'],
    sway:[.72,'lateral oscillation and undulation, 0–2'],
    gravity:[1550,'downward spray acceleration, 200–8000 units/s²'],
    burst:[1,'spray apex in bubble radii, 0–3. Keep fixed within the shot'],
    crown:[.91,'spray light, 0–2'],
    rings:[.82,'surface ripple light, 0–2'],
    rim:[1,'optical edge light, 0–2'],
    pulse:[.62,'kick light carried to the rupture, 0–2'],
    pulseSpeed:[1920,'kick front speed, 100–10000 units/s, kept above rise speed']
  },
  wgsl:`
// dv/dt = a (1 - (v/vt)^2). The log form avoids cosh overflow.
// Inverse at a distance d uses acosh(exp(x)) with x = d/(vt*tau).
fn bubble_ascent(t:f32,tau:f32,vt:f32)->f32{
  let u=t/tau;
  return vt*tau*max(0.,u+log(.5+.5*exp(-2.*u)));
}
fn bubble_flight(d:f32,tau:f32,vt:f32)->f32{
  let x=d/(tau*vt);
  return tau*(x+log(1.+sqrt(max(0.,1.-exp(-2.*x)))));
}
fn w_bubbles(i:u32,P:u32)->R{
  var o:R;
  let intensity=clamp($intensity,0.,1.);
  if(intensity<=0.){return o;}
  let seed=u32(clamp(floor($seed),0.,65535.))*1664525u;
  let id=i^seed;
  let count=clamp(floor($groups),1.,220.);
  let slot=min(u32(count)-1u,u32(h(id,941u)*count));
  let key=(slot*2654435761u)^seed;
  let level=clamp($surfaceY,-4000.,4000.);
  let height=clamp($height,100.,5000.);
  let size=.52+.73*h(key,942u);
  let r=min(clamp($radius,6.,180.)*size,.24*height);
  let vt=clamp($terminal,30.,1300.)*sqrt(size);
  let tau=vt/clamp($buoyancy,100.,7000.);
  let flatten=clamp($flatten,0.,.6);
  let ry=r*(1.-flatten);
  let distanceY=height-ry;
  let flight=bubble_flight(distanceY,tau,vt);
  let endV=vt*tanh(flight/tau);
  // Let the centre coast up and stop at the free surface before rupture.
  let cap=min(.26,2.4*ry/max(.01,endV));
  let g=clamp($gravity,200.,8000.);
  let peak=r*clamp($burst,0.,3.);
  let tail=max(.62,2.*sqrt(2.*peak/g)+.12);
  let period=flight+cap+tail;
  let cycle=$clock/period+h(key,943u);
  let age=fract(cycle)*period;
  let bubbleEvent=key^(u32(i32(floor(cycle)))*2246822519u);
  let touch=age-flight;
  let postPop=max(0.,touch-cap);
  let b=clamp(touch/cap,0.,1.);
  let rise=select(min(distanceY,bubble_ascent(age,tau,vt)),distanceY,touch>=0.);
  let q=rise/distanceY;
  let ratio=1.-flatten*sm(q);
  let breadth=r*inverseSqrt(ratio);
  // Horizontal drift decelerates smoothly to zero during the cap.
  let advect=min(age,flight)+cap*b*(1.-b+b*b/3.);
  let origin=(vec2f(h(bubbleEvent,944u),h(bubbleEvent,945u))-.5)*clamp(vec2f($width,$depth),vec2f(0.),vec2f(6000.));
  let drift=clamp(vec2f($current,$currentZ),vec2f(-700.),vec2f(700.));
  let phase=2.*PI*h(bubbleEvent,946u)+advect*(2.45+1.78*h(key,947u));
  let sway=clamp($sway,0.,2.);
  let xz=origin+advect*drift+.53*r*sway*sm(4.*q)*vec2f(sin(phase),.75*cos(phase*1.18));
  let angle=2.*PI*h(id,948u);
  let axial=vec2f(cos(angle),sin(angle));
  let lat=2.*h(id,949u)-1.;
  let lip=breadth*(.97+.026*lat);
  let gain=sm(age/min(.24,.26*flight))*sm((period-age)/(.28*tail))*intensity;
  let wave=max(1.05*vt,clamp($pulseSpeed,100.,10000.));
  let drive=clamp($pulse,0.,2.);
  var kick=0.;
  if(drive>0.){kick=drive*musica(rv_score_time(P,tt-rise/wave-postPop,rise/wave+postPop),0);}
  let scale=p(P+1u).y;
  let angles=p(P+3u).xyz;
  let cam=p(2);
  let centre=vec3f(xz.x,level-height+rise,xz.y);
  let eye=cam.xyz-p(P+2u).xyz-giro(centre*scale,angles);
  let distance2=max(64.,dot(eye,eye));
  let pixels=r*cam.w*scale;
  let coverage=PI*pixels*pixels*count/(distance2*f32(NP)*max(.035,p(P+1u).w));
  let energy=gain*clamp(coverage,.012,1.7)*(1.+.62*kick);
  let grain=.76+1.22*pow(h(id,950u),4.);
  let jet=h(id,951u)<.42;
  let lipGain=select(clamp($rings,0.,2.),clamp($crown,0.,2.)*sm(peak/3.),jet);
  let lipLight=energy*grain*lipGain*.032;
  if(touch>=cap){
    // Each petal ejects a family of droplets. A particle that has fallen
    // back to the surface is dark, staying on the plane until the next cycle.
    var radial=lip;
    var y=0.;
    var light=lipLight;
    if(jet){
      let petals=7.+floor(7.*h(bubbleEvent,952u));
      let crest=.5+.5*cos(angle*petals+2.*PI*h(bubbleEvent,953u));
      let high=peak*(.12+.88*crest*crest)*(.42+.58*h(id,954u));
      let speed=sqrt(2.*g*high);
      let life=2.*speed/g;
      let t=min(postPop,life);
      y=max(0.,t*(speed-.5*g*t));
      radial+=t*(.22+.58*h(id,955u))*sqrt(2.*g*peak);
      light*=sm((life-postPop)/max(.001,.32*life))*(1.+3.*sm(12.*postPop)*crest);
    }else{
      let echo=h(id,956u)<.24;
      let t=max(0.,postPop-select(0.,.068,echo));
      radial+=sqrt(g*r)*t/(1.+.79*t);
      light*=mix(1.,select(.85,.46,echo),sm(postPop*22.))*exp(-postPop*2.35);
    }
    let drop=xz+axial*radial;
    o.p=vec3f(drop.x,level+y,drop.y);
    o.w=light*.65;o.r=light*.48;o.k=light*.82;
    return o;
  }
  // Oblate axes preserve volume until contact. After contact the membrane
  // retracts first near the top. All samples arrive at the lip on the plane.
  let stopAtPlane=sm(b)+endV*cap/ry*b*(1.-b)*(1.-b);
  let leadIn=.23*(1.-lat);
  let pull=sm((b-leadIn)/(1.-leadIn));
  let stretch=1.+.035*sway*sin(1.81*phase);
  let axis=vec3f(breadth*stretch,r*ratio,breadth/stretch);
  let horiz=axial*sqrt(max(0.,1.-lat*lat));
  let normal0=vec3f(horiz.x,lat,horiz.y);
  let pos=centre+normal0*axis+vec3f(0.,stopAtPlane*ry,0.);
  o.p=mix(pos,vec3f(xz.x+lip*axial.x,level,xz.y+lip*axial.y),pull);
  let normal=giro(normalize(normal0/axis),angles)*select(1.,-1.,scale<0.);
  let ray=cam.xyz-p(P+2u).xyz-giro(o.p*scale,angles);
  let view=ray*inverseSqrt(max(1.e-6,dot(ray,ray)));
  let cosine=clamp(dot(view,normal),-1.,1.);
  let rim=clamp($rim,0.,2.)*pow(1.-abs(cosine),3.);
  let reflection=reflect(-view,normal);
  let lamp=vec3f(-.488,.781,.390);
  let glint=pow(clamp(dot(reflection,lamp),0.,1.),48.);
  let under=pow(clamp(dot(reflection,-lamp),0.,1.),22.);
  let skin=energy*grain*select(.43,1.,cosine>0.);
  o.w=mix(skin*(.008+.24*rim+1.7*glint+.17*under),.65*lipLight,pull);
  o.r=mix(skin*(.012+.52*rim+.25*glint),.48*lipLight,pull);
  o.k=mix(skin*(.01+.31*rim+.49*under),.82*lipLight,pull);
  return o;
}`
}
