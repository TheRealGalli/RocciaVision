// Fixed particle IDs sample a rotating crystal or a single fine grain.
// Flight, landing, rest and release derive from time alone, including reverse seeks.
export default {
  name:'snow',
  about:'Six-branched snow crystals drifting through fine powder in depth. Gusts cross the field, flakes tip onto the ground and rest before fading. Keep dimensions, wind and fall fixed for each take. Animate intensity or integrate driftTime for a change of pace.',
  camera:{distance:1660,lens:1350,tilt:7,turn:'-4+8*p',focus:1400},
  light:{exposure:1.32,glow:.26,whiteGlow:.08},
  set:{
    seed:[29,'fixed particle identity, integer 0–65535'],
    intensity:[.78,'fraction of active crystals and grains, 0–1'],
    wind:[34,'steady horizontal wind, -1200 to 1200 units/s'],
    floorY:[-560,'local ground elevation, -5000 to 5000'],
    settle:[.72,'ground deposit, 0 fades on approach, 1 retains 34% of falling light'],
    height:[1510,'fall height above the ground, 150–6000'],
    width:[1960,'horizontal extent, 300–9000'],
    depth:[1500,'depth along Z, 100–6000'],
    fall:[138,'terminal fall speed, 5–1000 units/s'],
    gust:[.64,'strength of travelling gusts, 0–3'],
    size:[27,'nominal foreground crystal radius, 3–100'],
    flakes:[72,'foreground crystal groups before density selection, integer 6–480'],
    sway:[.9,'flutter and lateral drift, 0–2'],
    pulse:[.55,'delayed kick in suspended snow, 0–2'],
    bright:[1,'light multiplier, 0–4'],
    driftTime:[{speed:1},'simulation seconds, use speed 1 to play, 0 to freeze, -1 to reverse']
  },
  wgsl:`fn w_snow(i:u32,P:u32)->R{
  var o:R;
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let level=h(id,811u);
  let large=level<.14;
  let crystal=level<.31;
  let groups=clamp(floor($flakes),6.,480.)*select(12.,1.,large);
  let slot=min(u32(groups)-1u,u32(h(id,812u)*groups));
  let key=select(id,((slot+select(8192u,0u,large))*2654435761u)^seed,crystal);
  // A shared gate keeps all arms of a flake together when density changes.
  let gate=sm((clamp($intensity,0.,1.)-.92*h(key,813u))/.08);
  let ground=clamp($floorY,-5000.,5000.);
  if(gate<=0.){o.p.y=ground;return o;}
  let width=clamp($width,300.,9000.);
  let height=clamp($height,150.,6000.);
  let depth=clamp($depth,100.,6000.);
  let clock=$driftTime;
  let velocity=clamp($fall,5.,1000.)*(.67+.61*h(key,814u));
  let flight=height/velocity;
  let rest=1.6+2.6*h(key,815u);
  let period=flight+rest;
  let start=h(key,816u);
  let life=clock/period+start;
  let age=fract(life)*period;
  let elapsed=min(flight,age);
  let airborne=max(0.,(flight-age)*velocity);
  let phase=select((floor(life)-start)*period+flight,clock,age<flight);
  let baseX=fract(h(key,817u)+floor(life)*.618034);
  let layer=h(key,818u);
  let baseZ=select(-.47+.5*layer,select(-.16+.35*layer,.19+.23*layer,large),crystal);
  let radius=select(0.,clamp($size,3.,100.)*(.62+.67*h(key,819u))*select(.29,1.,large),crystal);
  let decel=clamp(airborne/(4.+radius),0.,1.);
  let above=airborne*decel*(2.-decel);
  let air=sm(above/(9.+2.35*radius));
  let wave=phase*1.07-3.8*baseX+2.1*baseZ;
  let swirl=clamp($gust,0.,3.)*(45.*sin(wave)+17.*sin(2.42*wave+.8));
  let flutter=2.*PI*h(key,820u)+phase*(1.13+1.47*h(key,821u));
  let sway=clamp($sway,0.,2.);
  let dx=clamp($wind,-1200.,1200.)*elapsed+swirl+13.*sway*sin(flutter);
  let x=fract(baseX+dx/width)-.5;
  let kick=air*clamp($pulse,0.,2.)*musica(tt-.36*baseX-.11*layer,0);
  let centre=vec3f(x*width+kick*9.*cos(wave),above,
                   depth*baseZ+min(depth*.05,18.)*sway*cos(flutter*.74));
  var offset=vec3f(0.);
  var weight=.024+.28*pow(h(id,822u),11.);
  if(crystal){
    // Six main ribs with two symmetric pairs of barbs and a small hexagonal core.
    let arm=min(5.,floor(6.*h(id,823u)));
    let angle=PI*arm/3.+PI*2.*h(key,824u)+phase*(h(key,825u)-.5)*1.6;
    let u0=h(id,826u);
    let branch=h(id,827u);
    var along=.06+.94*u0;
    var across=0.;
    let side=select(-1.,1.,h(id,828u)>.5);
    if(branch<.44){
      let outer=branch<.22;
      let stem=select(.39,.66,outer)+.046*h(key,829u);
      let barb=select(.32,.23,outer)*u0;
      along=stem+.5*barb;
      across=side*.8660254*barb;
    }else if(branch<.56){
      along=.185*(1.-.5*u0);
      across=.185*.8660254*u0;
    }
    let spread=select(.043,.024,large);
    let local=vec3f(along,across,0.)+sfera(id,830u)*spread*(.3+.7*h(id,833u));
    let tilted=mix(.5*PI,.44+.32*sway*sin(flutter+.4),air);
    offset=radius*ruota(ruota(local,vec3f(0.,0.,1.),angle),vec3f(1.,0.,0.),tilted);
    // Flatten the last thickness into the surface, then hold the contact.
    offset.y*=air;
    let grain=.48+1.6*pow(h(id,834u),5.);
    weight=grain*select(.052,.031,large)*clamp(groups/select(864.,72.,large),.22,3.);
  }
  let q=centre+offset;
  o.p=vec3f(q.x,ground+max(0.,q.y),q.z);
  // Both seam crossings are dark. Settled grains hold their final XZ exactly.
  let fade=sm(age/min(.68,.24*flight))*sm((period-age)/(.55*rest));
  let edge=sm((.5-abs(x))*11.);
  let retained=mix(.34*clamp($settle,0.,1.),1.,air);
  let gain=clamp($bright,0.,4.)*min(3.,1./max(.01,p(P+1u).w));
  let light=weight*gate*fade*edge*retained*gain*(1.+.38*kick);
  o.w=light*(.67+.26*layer);
  o.r=light*(.21+.11*air);
  o.k=light*(.11+.42*(.5-baseZ));
  return o;
}`
}
