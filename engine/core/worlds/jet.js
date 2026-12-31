// A material point follows the feeder, free jet, splash and foam. All positions
// use the same local X (downstream), Y (up), Z (span) and clock in seconds.
// Keep the shape fixed. The pressure wave is sampled once per emission.
const jet={
  name:'jet',
  about:'A stream clears a lip, arcs under gravity into a level basin and spreads into spray and foam. Each parcel carries the musical pulse from its inlet to its own landing. Fixed geometry, independent of other worlds. Animate intensity or the clock.',
  camera:{distance:1870,lens:1370,tilt:17,turn:25,focus:1870},
  light:{exposure:1.26,glow:.25,whiteGlow:.04,pointShoulder:1},
  set:{
    seed:[71,'fixed material identity, integer 0–65535'],
    clock:['T','simulation time in seconds, absolute for continuous shots'],
    height:[450,'lip centre above the basin, 60–2600 units'],
    floorY:[-268,'local Y of the basin, -3000 to 3000 units'],
    speed:[650,'downstream launch speed (+X), 140–2400 units/s'],
    lift:[525,'vertical launch speed (+Y), -1600 to 1600 units/s'],
    gravity:[1470,'downward acceleration, 320–6400 units/s²'],
    lead:[0,'length of upstream feed along X, 0–1200. Capped to half the drop in vertical travel'],
    radius:[46,'vertical radius at inlet, 2–450 units, at most 24% of height'],
    width:[116,'full span at inlet along Z, 8–3200 units'],
    fan:[52,'lateral shear speed across the height of the jet, 0–900 units/s'],
    split:[.32,'fold the falling section into streamlets, 0–1'],
    splash:[.93,'fraction of the upward rebound speed, 0–1. Zero leaves only surface foam'],
    foam:[1,'light of the foam on the receiving plane, 0–2'],
    track:[0,'inlet pulse source. 0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    pulse:[1,'pulse carried by the water from inlet to basin, 0–2'],
    intensity:[1,'overall light, 0–3']
  },
  wgsl:`
// Stable positive root. The alternate form avoids subtracting two
// almost equal numbers when the initial velocity points down.
fn rv_jet_flight(drop:f32,vy:f32,g:f32)->f32{
  let endSpeed=sqrt(vy*vy+2.*g*drop);
  if(vy>=0.){return (endSpeed+vy)/g;}
  return 2.*drop/(endSpeed-vy);
}
fn w_jet(i:u32,P:u32)->R{
  var o:R;
  let intensity=clamp($intensity,0.,3.);
  if(intensity<=0.){return o;}
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let time=$clock;
  let height=clamp($height,60.,2600.);
  let floorY=clamp($floorY,-3000.,3000.);
  let u=clamp($speed,140.,2400.);
  let v=clamp($lift,-1600.,1600.);
  let g=clamp($gravity,320.,6400.);
  let feed=min(clamp($lead,0.,1200.)/u,.5*height/max(1e-5,abs(v)));
  let ry=min(clamp($radius,2.,450.),.24*height);
  let rz=.5*clamp($width,8.,3200.);
  let span=rv_jet_flight(height,v,g);
  let lip=.5*u*(feed-span);
  // 1.5 > (1 + .18 * 2) * (1 + .075), including the ripple.
  // Leave .44 s for the longest bounce and .82 s to damp the foam.
  let period=feed+rv_jet_flight(height+1.5*ry,v,g)+1.27;
  let key=i^seed;
  let phase=h(key,1241u);
  let cycle=floor(time/period+phase);
  let emitted=period*(cycle-phase);
  let age=clamp(time-emitted,0.,period);
  let t=age-feed;
  let id=key^(u32(i32(cycle))*2654435761u);
  if(age>period-.01){return o;}

  // Keep the emitted value through flight and both impacts. Pass
  // the complete elapsed simulation time through the inverse once.
  var beat=0.;
  if($pulse>0.){
    let song=rv_score_time(P,emitted,age);
    beat=clamp($pulse,0.,2.)*clamp(musica(song,i32(clamp($track,0.,4.))),0.,1.);
  }
  let expansion=1.+.18*beat;
  let wave=2.*PI*fract(.53*emitted+h(seed,1242u));
  let theta=2.*PI*h(id,1243u);
  let rho=sqrt(h(id,1244u));
  let qz=rho*cos(theta);
  // Two shears preserve area across every section normal to X. The
  // second shear uses the *already shifted* vertical coordinate.
  let qy=rho*sin(theta)+.075*sin(7.*qz+wave);
  let drop=height+ry*expansion*qy;
  let z0=rz*expansion*qz;
  let vz=clamp($fan,0.,900.)*qy+
    clamp($split,0.,1.)*min(185.,.22*u)*sin(9.*qy+2.*wave);
  let flight=rv_jet_flight(drop,v,g);
  let after=t-flight;
  if(after>=1.26){return o;}
  let a=min(t,flight);
  let positive=max(0.,a);
  // The guided section reaches the lip with the exact launch velocity.
  let shear=a/(1.+8.*max(0.,-a));
  var pos=vec3f(lip+u*a,floorY+max(0.,drop+a*v-.5*g*positive*positive),z0+vz*shear);

  let stripe=.5+.5*cos(17.*qz+1.4*wave+.8*sin(10.*qy));
  let sparkle=pow(h(id,1245u),6.);
  let grain=(.48+.6*stripe+.62*sparkle)*(.66+.56*rho);
  var flux=(.23+.36*beat)*expansion*expansion*grain;
  var white=.22+.15*stripe;
  if(after>=0.){
    // Horizontal momentum is attenuated at first contact. The rebound
    // returns ballistically to the same plane, then exponential drag
    // dissipates its horizontal motion without a second position jump.
    let endSpeed=g*flight-v;
    let phi=2.*PI*h(id,1246u);
    let radial=vec2f(cos(phi),sin(phi));
    let outflow=.16*vec2f(u,vz)+radial*min(315.,endSpeed*(.05+.19*h(id,1247u)));
    let bounce=clamp($splash,0.,1.);
    let launch=select(0.,bounce*min(.22*g,endSpeed*(.07+.24*h(id,1248u))),h(id,1249u)<.43);
    let duration=2.*launch/g;
    let airborne=min(after,duration);
    let foamTime=after-airborne;
    if(foamTime>=.82){return o;}
    let travel=airborne+(1.-exp(-5.*foamTime))*.2;
    let contact=pos.xz+outflow*travel;
    let up=max(0.,.5*g*airborne*(duration-airborne));
    pos=vec3f(contact.x,floorY+up,contact.y);
    let foam=clamp($foam,0.,2.)*(.44+sparkle)*exp(-3.2*foamTime)*sm((.82-foamTime)*5.);
    let spray=bounce*(.72+1.35*sparkle);
    let air=sm(32.*(duration-after));
    let response=mix(foam,spray,air)*(.36+.31*beat);
    flux=mix(flux,response,sm(after*32.));
    white=mix(white,.68+.23*sparkle,sm(after*32.));
  }
  // Estimate the projected ribbon area using the layer origin. Keep
  // a fixed subset of labels for very narrow jets to avoid sub-LSB light.
  let samples=f32(NP)*max(.005,p(P+1u).w);
  let area=(u*(feed+span)+height*.42)*(1.7*ry+.56*rz);
  let lit=min(1.,max(256.,48.*U*U*area)/samples);
  if(h(key,1250u)>lit){return o;}
  let cam=p(2u);
  let eye=cam.xyz-p(P+2u).xyz;
  let lens=cam.w*p(P+1u).y;
  let gain=min(1.8,area*lens*lens/(max(64.,dot(eye,eye))*samples*lit));
  let power=flux*gain*intensity*sm(age*34.);
  let hue=.35+.33*qz+.19*stripe;
  o.p=pos;
  o.w=power*white;
  o.r=power*(1.-hue);
  o.k=power*hue;
  return o;
}`
}
export default jet

const ranges={height:[60,2600],floorY:[-3000,3000],speed:[140,2400],lift:[-1600,1600],
  gravity:[320,6400],lead:[0,1200],radius:[2,450],width:[8,3200],fan:[0,900],split:[0,1],splash:[0,1]}
const flight=(h,v,g)=>v>=0?(Math.sqrt(v*v+2*g*h)+v)/g:2*h/(Math.sqrt(v*v+2*g*h)-v)

// Local centreline plus conservative bounds over all material points,
// all pulse levels, and the complete splash/foam tail.
export function jetBounds(set={}){
  if(!set||typeof set!=='object'||Array.isArray(set))throw TypeError('Expected jet settings')
  const s={}
  for(const [name,[lo,hi]] of Object.entries(ranges)){
    const value=set[name]===undefined?jet.set[name][0]:set[name]
    if(!Number.isFinite(value))throw TypeError('jet.'+name+' needs a fixed number for bounds')
    s[name]=Math.max(lo,Math.min(value,hi))
  }
  const {height:h,floorY:y,speed:u,lift:v,gravity:g}=s
  const leadTime=Math.min(s.lead/u,.5*h/Math.max(1e-5,Math.abs(v)))
  const radius=Math.min(.24*h,s.radius)
  const t=flight(h,v,g),top=h+1.5*radius,bottom=h-1.5*radius
  const latest=flight(top,v,g),first=flight(bottom,v,g)
  const lip=.5*u*(leadTime-t)
  const vz=1.075*s.fan+s.split*Math.min(185,.22*u)
  const end=Math.sqrt(v*v+2*g*top)
  const splash=s.splash*Math.min(.22*g,.31*end)
  const tail=2*splash/g+.2
  const push=Math.min(315,.24*end)
  const xmax=lip+u*latest+(.16*u+push)*tail
  const xmin=Math.min(lip-u*leadTime,lip+u*first+Math.min(0,.16*u-push)*tail)
  const ymax=y+Math.max(top+Math.max(-v*leadTime,Math.max(0,v)**2/(2*g)),.5*splash*splash/g)
  const extent=.68*s.width+vz*Math.max(latest,leadTime/(1+8*leadTime))+(.16*vz+push)*tail
  return {radius,leadTime,flight:t,contactTime:leadTime+t,lifetime:leadTime+latest+1.27,
    lip:[lip,y+h,0],impact:[lip+u*t,y,0],min:[xmin,y,-extent],max:[xmax,ymax,extent]}
}

// World history requires a bound even for a dynamic or untrusted set.
// The maximum age uses only these six fields. Other controls can vary.
export function jetDelay(set={}){
  const upper=(key,side)=>{
    const value=set?.[key]
    if(value===undefined)return jet.set[key][0]
    const [lo,hi]=ranges[key]
    return Number.isFinite(value)?Math.max(lo,Math.min(hi,value)):[lo,hi][side]
  }
  const h=upper('height',1),radius=Math.min(.24*h,upper('radius',1))
  const v=upper('lift',1),u=upper('speed',0),g=upper('gravity',0)
  const vy=Number.isFinite(set?.lift)||set?.lift===undefined?Math.abs(v):0
  return Math.min(upper('lead',1)/u,.5*h/Math.max(1e-5,vy))+flight(h+1.5*radius,v,g)+1.27
}
