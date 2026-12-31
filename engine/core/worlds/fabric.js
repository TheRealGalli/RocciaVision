// A hanging panel with a rigid top rail. A material plane is bent only
// along one axis. Each band is a circular arc with a continuous tangent.
// This preserves lengths across the cloth as well as along the folds.
const program=filtered=>`
fn w_fabric(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp($seed,0.,65535.));
  let id=i^(seed*1664525u);
  let breadth=clamp($width,80.,4200.);
  let drop=clamp($length,120.,3600.);
  let rail=clamp($barY,-2400.,2400.);
  let pitch=clamp($pitch,5.,60.);
  // Warp and weft have different sampling densities. The labels stay
  // attached to the material and do not move through it as it flexes.
  let yarn=h(id,984u)<.5;
  let uv=vec2f(h(id,985u),h(id,986u));
  let count=max(vec2f(2.),round(vec2f(breadth,drop)/pitch));
  let grain=select(vec2f(0.,1.),vec2f(1.,0.),yarn);
  let material=uv-.72*grain*sin(2.*PI*uv*count)/(2.*PI*count);
  let x=(material.x-.5)*breadth;
  let s=material.y*drop;

  // Signed load in Z and gravity in -Y define the equilibrium plane.
  let wind=clamp($wind,-2600.,2600.);
  let g=clamp($gravity,150.,6000.);
  let loadG=sqrt(g*g+wind*wind);
  let fall=vec3f(0.,-g,wind)/loadG;
  let front=vec3f(0.,wind,g)/loadG;
  let across=vec3f(1.,0.,0.);
  // Oblique fronts start at one grip. The stationary corner triangle
  // keeps every point of the rail fixed even for diagonal waves.
  let skew=clamp($bias,-.44,.44)*drop/breadth;
  let d=normalize(vec2f(skew,1.));
  let dir=d.x*across+d.y*fall;
  let span=d.y*drop;
  let q=clamp(s*d.y+x*d.x-.5*breadth*abs(d.x),0.,span);

  // c(q)^2 = preload^2 + loadG*(span-q). Integrate 1/c exactly,
  // using the rationalized difference of square roots near the grip.
  let preload=clamp($speed,180.,3600.);
  let v0=sqrt(preload*preload+loadG*span);
  let travel=2.*span/(v0+preload);
  let omega=2.*PI*min(clamp($frequency,.12,2.2),1.72/travel);
  let phase=2.*PI*h(seed,987u);
  let gust=clamp($gust,0.,1.5);
  let flutter=clamp($flutter,0.,1.);
  let drag=clamp($damping,0.,3.);
  let push=clamp($pulse,0.,1.8);
  var start=0.;
  var path=vec2f(0.);
  var previous=vec2f(0.);
  var local=previous;
  for(var j=1u;j<=10u;j++){
    // Uniform intervals of travel time avoid undersampling at the hem.
    let delay=travel*(.1*f32(j));
    let end=select(delay*(v0-.25*loadG*delay),span,j==10u);
    let stepSize=end-start;
    let wave=omega*($clock-delay)+phase;
    var hit=0.;
    if(push>0.){
      let song=rv_score_time(P,tt-delay,delay);
      let kick=${filtered?'musica(song,0)':'.28*musica(song-.022,0)+.46*musica(song-.065,0)+.26*musica(song-.123,0)'};
      hit=push*clamp(kick,0.,1.);
    }
    let envelope=sm(end*4./span)*exp(-drag*delay);
    let forcing=gust*sin(wave)+.31*flutter*sin(1.91*wave+.6)+1.2*hit;
    let slope=envelope*forcing;
    let angle=slope*inverseSqrt(1.+.54*slope*slope);
    let current=vec2f(angle,envelope*hit);
    // Exact arc integral from the band's lower label to q. A stable
    // sinc removes the straight-segment singularity on a motionless sheet.
    let usedLength=clamp(q-start,0.,stepSize);
    local=mix(previous,current,usedLength/stepSize);
    let halfTurn=.5*(local.x-previous.x);
    let middle=previous.x+halfTurn;
    let sinc=select(sin(halfTurn)/select(halfTurn,1.,abs(halfTurn)<.001),
                    1.-halfTurn*halfTurn/6.,abs(halfTurn)<.001);
    path+=usedLength*sinc*vec2f(cos(middle),sin(middle));
    if(q<=end){break;}
    previous=current;
    start=end;
  }
  o.p=vec3f(x,rail,0.)+s*fall+(path.x-q)*dir+path.y*front;
  let normal=cos(local.x)*front-sin(local.x)*dir;

  // The key stays in world space, including for sideways and rear views.
  let angles=p(P+3u).xyz;
  let n=giro(normal,angles);
  let eye=p(2u).xyz-p(P+2u).xyz-giro(o.p*p(P+1u).y,angles);
  let view=eye*inverseSqrt(max(1.e-8,dot(eye,eye)));
  let facing=clamp(abs(dot(n,view)),0.,1.);
  let key=abs(dot(n,vec3f(-.37,.78,.5)));
  let ray=reflect(-view,n);
  let silk=pow(max(0.,1.-abs(ray.y+.61)),7.);
  let thread=.5+.5*cos(PI*dot(material,count));
  let weave=select(thread,1.-thread,yarn);
  let glint=pow(h(id,988u),12.);
  let tint=clamp(.19+.38*material.y+.18*weave+.17*local.y,0.,1.);
  let area=min(3.,breadth*drop*U*U/f32(NP));
  let share=min(3.,1./max(.01,p(P+1u).w));
  let gain=area*share*clamp($bright,0.,4.)*clamp($intensity,0.,1.);
  let power=gain*(.15+.85*facing)*(.72+.38*weave+.85*glint);
  o.w=power*(.034+.13*silk+.089*local.y+.043*glint);
  o.r=power*(.13+.39*key)*(1.-tint);
  o.k=power*(.22+.29*key)*tint;
  return o;
}`

export default {
  name:'fabric',
  about:'A woven panel suspended along its upper edge. Wind tilts the cloth. Gravity sets tension and kick sends bends down the hanging sheet. Fixed rail, no collisions. Keep dimensions, bias and seed constant.',
  camera:{distance:1920,lens:1380,tilt:6,turn:'-18+36*p',focus:2110,z:350},
  light:{exposure:1.26,glow:.17,whiteGlow:.04,pointShoulder:1},
  set:{
    seed:[41,'fixed yarn identities and phase, integer 0–65535'],
    width:[960,'length of the horizontal support, 80–4200 units'],
    length:[1050,'material length from support to free hem, 120–3600 units'],
    barY:[490,'support height, -2400 to 2400 units'],
    pitch:[14,'nominal spacing of threads, 5–60 units'],
    wind:[325,'signed steady normal load in Z per unit mass, -2600 to 2600 units/s²'],
    gravity:[1650,'gravity in negative Y, 150–6000 units/s²'],
    speed:[750,'wave speed due to initial tension at the hem, 180–3600 units/s'],
    bias:[.17,'oblique launch from left (-) or right (+), -.44 to .44'],
    frequency:[.92,'gust frequency in Hz, .12–2.2 with at most 1.72 cycles along the panel'],
    gust:[.87,'primary gust forcing, 0–1.5'],
    flutter:[.46,'smaller travelling folds, 0–1'],
    damping:[.33,'decay per second of wave travel, 0–3'],
    pulse:[.91,'delayed kick bends and highlights the cloth, 0–1.8'],
    clock:['T','simulation seconds, T maintains phase between shots'],
    intensity:[1,'visibility of all threads, 0–1'],
    bright:[1,'overall gain, 0–4']
  },
  wgsl:program(false),
  motionWGSL:program(true)
}
