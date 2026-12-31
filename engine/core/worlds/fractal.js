// A stable address per particle. Each of four tetrahedral corners owns five
// Menger children (its corner, the corner across Z and its three edge centres).
// Prefixes survive changes of resolution, recursion depth and musical time.
export default {
  name:'fractal',
  about:'A Menger sponge with a fly-through central passage. Its points can fold into a Sierpinski tetrahedron. A kick travels radially through the volume, the voice twists its strata.',
  camera:{distance:2000,lens:1350,turn:'-18+30*p',tilt:8,focus:2000},
  light:{exposure:1.28,glow:.24,whiteGlow:.04},
  set:{
    seed:[11,'fixed integer address seed, 0–65535'],
    size:[920,'width in scene units, 100–8000'],
    levels:[4,'1–8 subdivisions, fractional values unfold a level continuously'],
    form:[0,'0 Menger sponge, 1 Sierpinski tetrahedron, in between morphs the same particles'],
    depth:[1,'scale along Z, .1–6. Try 3 and fly along the Z axis with turn and tilt at 0'],
    twist:[0,'radians around Y per unit height, -6 to 6'],
    wave:[1,'kick displacement and light, 0–3'],
    speed:[1200,'propagation speed from centre, 100–10000 units per second'],
    voice:[.4,'vocal spectrum bends horizontal strata, 0–2'],
    loose:[0,'scatter into a flow field, 0–1. Back to zero restores the structure'],
    bright:[1,'particle light, 0–4']
  },
  wgsl:`
// Distance to the nearest wall of the three orthogonal tunnels.
fn frWall(q:vec3f)->f32 {
  let t=abs(q);
  return min(max(t.x,t.y),max(min(t.x,t.y),t.z)) - 1./6.;
}
fn w_fractal(i:u32,P:u32)->R {
  var o:R;
  let id=i^(u32(clamp($seed,0.,65535.))*1664525u);
  let u0=vec3f(h(id,501u),h(id,502u),h(id,503u));
  let n=clamp($levels,1.,8.);
  let f=clamp($form,0.,1.);
  var cube=vec3f(0.);
  var tetra=vec3f(0.);
  var a=1.;
  var b=1.;
  for(var j=0u;j<8u;j++){
    if(f32(j)>=n){break;}
    let unfold=sm(n-f32(j));
    let code=min(19u,u32(20.*h(id,510u+j)));
    let sx=2.*f32(code&1u)-1.;
    let sy=2.*f32((code>>1u)&1u)-1.;
    let corner=vec3f(sx,sy,sx*sy);
    var child=corner;
    switch code/4u {
      case 1u:{child.z=-child.z;}
      case 2u:{child.x=0.;}
      case 3u:{child.y=0.;}
      case 4u:{child.z=0.;}
      default:{}
    }
    cube+=child*(a*unfold/3.);
    tetra+=corner*(b*unfold*.5);
    a*=1.-unfold*(2./3.);
    b*=1.-unfold*.5;
  }
  // Fill the smallest cell. Sorted uniforms split a unit interval into
  // four barycentric weights, uniform in the terminal tetrahedron.
  cube+=a*(u0-.5);
  let lo=min(u0.x,min(u0.y,u0.z));
  let hi=max(u0.x,max(u0.y,u0.z));
  let mid=u0.x+u0.y+u0.z-lo-hi;
  tetra+=b*vec3f(1.-2.*(lo+hi-mid),1.-2.*mid,1.-2.*(hi-lo));
  let tip=vec3f((tetra.x-tetra.z)*.25,
                (tetra.x+tetra.y+tetra.z-1.)*.20412415,
                (tetra.x-2.*tetra.y+tetra.z)*.14433757);
  let local=mix(cube,tip,f);
  let width=clamp($size,100.,8000.);
  let raw=local*width*vec3f(1.,1.,clamp($depth,.1,6.));
  let radius=length(raw);
  let past=tt-radius/clamp($speed,100.,10000.);
  let kick=clamp($wave,0.,3.)*musica(past,0);
  let vocal=clamp($voice,0.,2.)*voce(past,.5+.9*local.y);
  let angle=clamp($twist,-6.,6.)*local.y+.17*vocal;
  let point=ruota(raw,vec3f(0.,1.,0.),angle);
  o.p=point+point/max(radius,1.)*(min(width,1600.)*.037*kick);
  let release=clamp($loose,0.,1.);
  if(release>0.){
    o.p+=sfera(id,525u)*width*release*(.025+.32*h(id,529u));
    o.p=corrente(o.p,2.4/width,.18*release*width,tt*.19,2);
  }
  let grain=.36+1.93*pow(h(id,530u),6.);
  let lit=.29+.85*sm(.47+dot(local,vec3f(-.53,.81,.9)));
  let far=.5-local.z;
  // Light the boundary of the sponge. Optical depth falls off toward
  // the back at a distance and leaves the tunnels visible from inside.
  let ac=abs(cube);
  let edge=.5-max(max(ac.x,ac.y),ac.z);
  let shell=exp(-92.*min(edge,frWall(cube)));
  let detail=sm(n-1.)*exp(-155.*abs(frWall(fract(cube*3.+.5)-.5)));
  let view=p(2).xyz-p(P+2u).xyz;
  let zoom=p(P+1u).y;
  let near=dot(giro(point,p(P+3u).xyz),view)*sign(zoom)/(width*max(length(view),1.));
  let veil=sm(length(view)/(width*max(.001,abs(zoom)))-.75);
  let front=mix(1.,.16+1.44*sm(.24+1.5*near),veil);
  let skin=(.24+2.42*shell+.72*detail)*front;
  let amt=clamp($bright,0.,4.)*grain*lit*mix(skin,.49,f);
  o.w=amt*(.14+.09*kick+.09*vocal);
  o.r=amt*(.09+.32*kick+.14*vocal);
  o.k=amt*(.14*far);
  return o;
}`
}
