// Local airborne particles. Reuse the nebula's analytic velocity field, but
// sample height-stratified fog directly, without a baked cloud or a star field.
import {wind} from './nebula.js'

export default {
  name:'mist',
  about:'Atmospheric banks of particles and fine drifting filaments in 3D. Slits of light reveal the depth. Control foreground haze and leave an opening around the subject.',
  camera:{distance:1750,lens:1350,turn:'-8+16*p',tilt:3,focus:1750},
  light:{exposure:1.25,glow:.44,whiteGlow:.12},
  set:{
    seed:[23,'fixed identity, integer 0–65535'],
    width:[2350,'horizontal extent, 200–9000'],
    height:[940,'vertical extent, 30–5000'],
    depth:[1600,'depth along Z, 50–8000'],
    banks:[5,'number of horizontal banks, integer 1–16'],
    filaments:[.58,'gather diffuse haze into fine ribbons, 0–1'],
    warp:[1,'curl and turbulent displacement, 0–2'],
    drift:[{speed:42},'horizontal distance travelled in units, use speed or 0 to stop'],
    phase:[{speed:.16},'integrated curl phase, use speed or 0 to stop'],
    wave:[1,'travelling kick pressure, 0–3'],
    speed:[1100,'speed of pressure and voice from the centre, 100–10000 units/s'],
    voice:[.5,'vertical response to the vocal spectrum, 0–2'],
    density:[1,'amount of scattering and attenuation, 0–4'],
    shafts:[1,'strength of shafts of light, 0–4'],
    slit:[84,'width of the main slit, 8–600'],
    angle:[-29,'angle of the light in degrees from vertical, -90 to 90'],
    lamp:[-120,'X where the main ray crosses mid-height, in local units'],
    clearing:[0,'clear radius around the projected layer centre in scene units, 0–2000'],
    foreground:[1,'fraction of haze retained on the camera side of the layer, 0–1']
  },
  wgsl:wind('mist')+`
fn w_mist(i:u32,P:u32)->R {
  var o:R;
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let width=clamp($width,200.,9000.);
  let height=clamp($height,30.,5000.);
  let depth=clamp($depth,50.,8000.);
  let banks=u32(clamp(floor($banks),1.,16.));
  let bank=min(banks-1u,u32(h(id,641u)*f32(banks)));
  let b=seed+bank*337u;
  let rise=(f32(bank)+.5)/f32(banks);
  let speed=.59+.71*h(b,642u);
  let curl=clamp($warp,0.,2.);
  let drift=$drift*speed;
  let phase=$phase*speed;
  // A persistent thread has a small shared vertical and depth offset.
  // A dense, diffuse population remains between the threads.
  let thread=b+1u+u32(19.*h(id,643u));
  let fine=sm(5.*clamp($filaments,0.,1.)-4.*h(id,644u));
  let z=mix(h(id,645u),h(thread,646u)+.018*gauss(id,647u),fine)-.5;
  let y=mix(gauss(id,650u)*.88,(h(thread,653u)-.5)*.88+.021*gauss(id,654u),fine);
  let u0=h(id,657u);
  let x=fract(u0+drift/width)-.5;
  let coordinate=(u0-.5)*width;
  let mass=vec3f(coordinate*.0026,(rise-.5)*3.+f32(seed%137u),z*depth*.0018);
  let field=nd(mass+vec3f(0.,phase*.29,0.));
  let billow=fb(mass.x*1.72+mass.z,phase*.24+mass.y);
  let centre=(rise-.5)*.8+curl*(.26*(field.w-.5)+.22*(billow-.5));
  let unit=min(height,width*.55);
  let base=vec3f(x*width,(centre+y/f32(banks))*height,z*depth);
  let local=mist_wind(vec3f(coordinate,base.yz),.0057,unit*.053*curl,phase,2);
  let q=base+vec3f(local.x-coordinate,local.y-base.y,(local.z-base.z)*min(1.,depth/unit));
  let radius=length(q);
  let past=tt-radius/clamp($speed,100.,10000.);
  let kick=clamp($wave,0.,3.)*musica(past,0);
  let vocal=clamp($voice,0.,2.)*voce(past,.05+.9*rise);
  o.p=q+unit*(.052*kick*q/max(radius,1.)+vec3f(0.,.062*vocal,0.));
  // World-space offsets from the layer centre. The sightline follows a
  // moving camera. This clears a subject even when the bank is behind it.
  let offset=giro(o.p*p(P+1u).y,p(P+3u).xyz);
  let view=p(2).xyz-p(P+2u).xyz;
  let range=length(view);
  let sight=select(-p(5).xyz,view/max(range,1.),range>=1.);
  let near=dot(offset,sight);
  let transverse=length(offset-near*sight)*select(1.,range/max(range-near,1.),range>=1.);
  let gap=clamp($clearing,0.,2000.);
  let hole=select(1.,sm((transverse-gap)/max(40.,gap*.65)),gap>0.);
  let foreground=mix(1.,clamp($foreground,0.,1.),sm(near/150.));
  // Directional light passing through three narrow openings. Each droplet
  // scatters according to its depth, local density and the light path.
  let a=clamp($angle,-90.,90.)*PI/180.;
  let across=dot(vec2f(o.p.x-$lamp,o.p.y),vec2f(cos(a),sin(a)))+.095*o.p.z;
  let d=across/clamp($slit,8.,600.);
  let beams=exp(-d*d)+.56*exp(-abs(d-2.41)*3.2)+.32*exp(-abs(d+3.33)*1.6);
  let shafts=clamp($shafts,0.,4.)*beams;
  let density=clamp($density,0.,4.);
  let body=sm((field.w+.6*billow-.49)*1.55);
  let fog=.12+body*(.52+1.6*body);
  let path=max(0.,.5-near/depth);
  let sun=max(0.,.5-o.p.y/height);
  let transmission=exp(-density*(path*.75+.42*sun)*(.34+.37*fog));
  let scatter=.62+.38*sm(.52+.28*dot(field.xyz,vec3f(-sin(a),cos(a),.3)));
  let taper=sm((.5-abs(x))*7.)*sm((.54-abs(z))*9.);
  let grain=.61+1.03*pow(h(id,662u),6.);
  let share=min(3.,1./max(p(P+1u).w,.01));
  let amount=density*share*grain*scatter*transmission*fog*taper*hole*foreground;
  o.w=amount*(.031+.19*shafts+.028*vocal);
  o.r=amount*(.037+.097*shafts+.081*kick);
  o.k=amount*(.021+.055*clamp(path,0.,1.)+.04*vocal);
  return o;
}`
}
