// An analytical train of vortex rings. A point belongs to one puff and one
// strand for its whole life. No simulation cache or frame-dependent seed.
export default {
  name:'plume',
  about:'A rising plume of steam, wick smoke or sinking ink. Vortex rings roll into filaments and diffuse in a slow cross current. Reverse clock to retrace a puff.',
  camera:{distance:1570,lens:1370,turn:12,tilt:4},
  light:{exposure:1.35,glow:.29,whiteGlow:.09},
  set:{
    seed:[29,'fixed particle identity, integer 0–65535'],
    clock:['T','absolute seconds, use a constant to freeze or a decreasing time to rewind'],
    intensity:[.8,'emitted light, 0–1'],
    floorY:[-430,'local Y of the nozzle, -10000 to 10000'],
    wind:[26,'steady current along X in scene units/s, -500 to 500'],
    life:[5,'particle lifetime in seconds, .25–60'],
    height:[940,'signed centreline travel in one lifetime, -5000 to 5000, negative for sinking ink'],
    nozzle:[22,'initial radius in scene units, 1–500'],
    spread:[185,'added radius as the puff develops, 0–1600'],
    puffs:[7,'simultaneous puffs, integer 1–32'],
    curl:[1.35,'turns of the rolling cross section, -4 to 4'],
    scatter:[.62,'turbulent diffusion and meander, 0–2'],
    fade:[.53,'fraction of life when final fade starts, 0–.98'],
    white:[.76,'white fraction of emitted light, 0–1'],
    tone:[.24,'colour blend at emission, 0 main to 1 second'],
    pulse:[.55,'outward kick pressure travelling up or down the column, 0–2']
  },
  wgsl:`fn w_plume(i:u32,P:u32)->R {
    var o:R;
    let seed=u32(clamp($seed,0.,65535.))*1664525u;
    let id=i^seed;
    let count=clamp(floor($puffs),1.,32.);
    let slot=min(floor(h(id,812u)*count),count-1.);
    let packet=seed+u32(slot)*283u;
    let strand=packet+1u+u32(17.*h(id,813u));
    let life=clamp($life,.25,60.);
    let time=$clock;
    // A dense crest and a thinner connection to its neighbours.
    let haze=sm((h(id,814u)-.58)*3.);
    let offset=(slot+.5+gauss(id,815u)*(.27+.6*haze))/count;
    let age=fract(time/life+offset);
    let elapsed=life*age;
    let travel=clamp($height,-5000.,5000.)*age;
    let diffuse=clamp($scatter,0.,2.);
    let opening=sm(age*3.4);
    let growth=.63*opening+.37*age;
    let spread=clamp($spread,0.,1600.);
    // A fast plume must not overtake its travelling pressure signal.
    let waveSpeed=max(1150.,1.05*abs(clamp($height,-5000.,5000.))/life);
    let pressure=clamp($pulse,0.,2.)*clamp(musica(rv_score_time(P,time-abs(travel)/waveSpeed,abs(travel)/waveSpeed),0),0.,1.);
    let radius=clamp($nozzle,1.,500.)+spread*growth*(.74+.4*h(packet,818u)+.14*pressure);
    // Each strand wraps around a torus, then rolls through its cross section.
    let phase=2.*PI*h(packet,819u);
    let a=2.*PI*h(id,820u)+age*(1.4+sin(phase));
    let dir=vec3f(cos(a),0.,sin(a));
    let fold=sin(2.*a+phase)+.47*sin(3.*a-.73*time);
    let turns=clamp($curl,-4.,4.)*(.65*age+.35*growth);
    let b=2.*PI*(h(strand,821u)+turns)+.51*fold+(.08+haze)*gauss(id,822u);
    let tube=.19+.26*h(strand,825u)+.12*haze;
    let radial=.51+.12*fold*growth+tube*cos(b);
    let vertical=tube*sin(b)+.16*fold;
    let ring=radius*(radial*dir+vec3f(0.,vertical*opening,0.));
    // Keep the imposed wind outside the turbulence field, so X drift is
    // exactly wind * elapsed at fixed age even when the wind is negative.
    let bend=spread*diffuse*growth;
    let meander=bend*vec3f(.44*sin(7.*age-.62*time),0.,.39*cos(9.*age-.45*time));
    let dust=bend*(.028+.32*haze)*sfera(id,826u);
    let local=ring+meander+dust+vec3f(0.,travel,0.);
    let q=corrente(local,1./max(54.,.83*radius),bend*.25,time*.15,2);
    o.p=q+vec3f(clamp($wind,-500.,500.)*elapsed,clamp($floorY,-10000.,10000.),0.);
    // The light and its first derivative vanish on both sides of a rebirth.
    let edge=sm(age/.065)*sm((1.-age)/(1.-clamp($fade,0.,.98)));
    let grain=.56+1.18*pow(h(id,828u),5.);
    let share=min(3.,1./max(.01,p(P+1u).w));
    let light=clamp($intensity,0.,1.)*edge*grain*share*(.021+.116*growth)*(.92-.48*haze)*(1.+.22*pressure);
    let white=clamp($white,0.,1.);
    let tone=mix(clamp($tone,0.,1.),1.,.52*growth);
    o.w=light*white;
    o.r=light*(1.-white)*(1.-tone);
    o.k=light*(1.-white)*tone;
    return o;
  }`
}
