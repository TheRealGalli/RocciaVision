import {geometry} from './gpu-geometry.js'

// Same camera lattice, random streams, GGX and film transform as
// cpu-raster.js and shade.js. One invocation owns one pixel of a tile.
export const shader = /* wgsl */ `
struct Settings {
  image:vec4u, info:vec4u,
  forward:vec4f, right:vec4f, up:vec4f,
  background:vec4f, film:vec4f
}
struct Light { position:vec4f, radiance:vec4f }
@group(0) @binding(0) var<uniform> C:Settings;
@group(0) @binding(1) var<storage,read> solids:array<Solid>;
@group(0) @binding(2) var<storage,read> tree:array<Node>;
@group(0) @binding(3) var<storage,read> lamps:array<Light>;
@group(0) @binding(4) var<storage,read> pattern:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> accum:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> result:array<u32>;
${geometry}
const PI=3.141592653589793;
var<private> state:u32;
fn hash(x:u32)->u32 {
  let a=(x^(x>>16u))*0x7feb352du;
  let b=(a^(a>>15u))*0x846ca68bu;
  return b^(b>>16u);
}
fn rand()->f32 {
  let x=hash(state);
  state++;
  return f32(x>>8u)/16777216.0;
}
fn circle(n:vec3f,r:f32,angle:f32)->vec3f {
  let s=select(-1.0,1.0,n.z>=0.0);
  let a= -1.0/(s+n.z);
  let b=n.x*n.y*a;
  let x=r*cos(angle);
  let y=r*sin(angle);
  return vec3f(x*(1.0+s*n.x*n.x*a)+y*b,x*s*b+y*(s+n.y*n.y*a),-x*s*n.x-y*n.y);
}
fn microfacet(n:vec3f,v:vec3f,nv:f32,alpha:f32)->vec3f {
  if(alpha==0.0){return n;}
  let vh=normalize(v*alpha+n*(nv*(1.0-alpha)));
  let z=1.0-rand()*(1.0+dot(n,vh));
  let h=vh+n*z+circle(n,sqrt(max(0.0,1.0-z*z)),2.0*PI*rand());
  let m=h*alpha+n*(dot(n,h)*(1.0-alpha));
  if(dot(m,m)<=1e-24){return n;}
  return normalize(m);
}
fn fresnel(f0:vec3f,vh:f32)->vec3f {
  let x=1.0-min(1.0,vh);
  return f0+(1.0-f0)*(x*x*x*x*x);
}
fn smith(a2:f32,x:f32)->f32 {return sqrt(a2+(1.0-a2)*x*x);}
fn shade(origin:vec3f,dir:vec3f)->vec3f {
  var o=origin;
  var d=dir;
  var out=vec3f(0);
  var weight=vec3f(1);
  for(var bounce=0u;bounce<2u;bounce++){
    let hit=trace(o,d,FAR,false);
    if(hit.index==NONE){out+=weight*C.background.xyz;break;}
    let q=solids[hit.index];
    let point=o+d*hit.t;
    let v= -d;
    let outward=normalAt(point,q);
    let n=select(outward,-outward,dot(v,outward)<0.0);
    let nv=max(1e-6,dot(n,v));
    let base=q.albedo.xyz;
    let alpha=q.albedo.w;
    let metal=q.material.x;
    let f0=mix(vec3f(0.04),base,metal);
    let diffuse=(1.0-metal)*base/PI;
    let polish=metal*clamp((0.18-alpha)/0.09,0.0,1.0);
    let start=point+n*max(EPS,1e-6*length(point));
    var direct=base*(C.background.w+q.material.y);
    for(var i=0u;i<C.info.x;i++){
      let lamp=lamps[i];
      let delta=lamp.position.xyz-point;
      let d2=dot(delta,delta);
      if(d2<=EPS*EPS){continue;}
      let l=normalize(delta);
      let nl=dot(n,l);
      if(nl<=0.0){continue;}
      let r=lamp.position.w;
      var shadow=lamp.position.xyz-start;
      if(r>0.0){
        let radius=r*sqrt(rand());
        shadow+=circle(l,radius,2.0*PI*rand());
      }
      let len=length(shadow);
      if(len>2.0*EPS && trace(start,shadow/len,len-EPS,true).index!=NONE){continue;}
      let a2=clamp(alpha*alpha+0.25*r*r/(d2+r*r),1e-4,1.0);
      let vl=dot(v,l);
      let vh=sqrt(max(1e-12,(1.0+vl)*0.5));
      let nh=min(1.0,(nl+nv)/(2.0*vh));
      let qd=1.0+(a2-1.0)*nh*nh;
      let distribution=a2/(PI*qd*qd);
      let visibility=0.5/(nl*smith(a2,nv)+nv*smith(a2,nl));
      let f=fresnel(f0,vh);
      var specular=nl*distribution*visibility;
      // Analytic polished-metal disk integral, in lockstep with shade.js.
      if(polish>0.0 && r>0.0){
        let ratio=r*r/d2;
        let disk=2.0*ratio/((1.0+ratio)*(1.0+1.0/sqrt(1.0+ratio)));
        let w=4.0*max(1e-4,alpha*alpha)*max(0.05,nv);
        let blend=polish*clamp(disk/w-0.25,0.0,1.0)*min(1.0,8.0*nl/nv);
        if(blend>0.0){
          let off=max(0.0,2.0*(1.0-(2.0*nv*nl-vl)));
          let diff=disk-off-w;
          let root=sqrt(diff*diff+4.0*w*disk);
          var mass=0.5*(1.0+diff/root);
          if(diff<0.0){mass=2.0*w*disk/(root*(root-diff));}
          specular+=blend*(mass/(PI*ratio)-specular);
        }
      }
      direct+=lamp.radiance.xyz/(d2+0.01)*(nl*diffuse*(1.0-f)+specular*f);
    }
    out+=weight*direct;
    if(bounce!=0u){break;}
    let h=microfacet(n,v,nv,alpha);
    let vh=dot(v,h);
    d+=2.0*vh*h;
    let nl=dot(n,d);
    if(nl<=0.0 || vh<=0.0){break;}
    let a2=alpha*alpha;
    let gv=smith(a2,nv);
    weight=fresnel(f0,vh)*(nl*(nv+gv)/(nl*gv+nv*smith(a2,nl)));
    o=start;
  }
  return out;
}
fn film(linear:vec3f)->vec3f {
  let x=clamp(linear*C.film.x/f32(C.image.z),vec3f(0),vec3f(8));
  let y=min(vec3f(1),x*(2.51*x+0.03)/(x*(2.43*x+0.59)+0.14));
  return select(1.055*pow(y,vec3f(1.0/2.4))-0.055,12.92*y,y<=vec3f(0.0031308));
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let k=id.x;
  if(k>=C.info.w){return;}
  var pixel=C.info.z+k;
  if(C.film.w>0.0){
    let cols=u32(C.film.w);
    pixel+=(k/cols)*(C.image.x-cols);
  }
  let p=hash(pixel^C.image.w);
  let count=C.image.z;
  let xy=vec2f(vec2u(pixel%C.image.x,pixel/C.image.x));
  let center=(xy+0.5-vec2f(C.image.xy)*0.5)*vec2f(1,-1);
  let flip=vec2f(select(1.0,-1.0,(p&1u)!=0u),select(-1.0,1.0,(p&2u)!=0u));
  var color=vec3f(0);
  if(C.film.y>0.0){color=accum[k].xyz;}
  for(var s=u32(C.film.y);s<u32(C.film.z);s++){
    state=p+s*0x9e3779b9u;
    var uv=(center+flip*pattern[s].xy)*C.forward.w;
    var origin=vec3f(0);
    if(C.right.w>0.0){
      let j=(s+(p>>2u)%count)%count;
      let angle=2.0*PI*f32(p>>8u)/16777216.0;
      let co=cos(angle);
      let si=sin(angle);
      let lens=mat2x2f(co,si,-si,co)*pattern[j].zw*C.right.w*sqrt((f32(j)+rand())/f32(count));
      origin=C.right.xyz*lens.x+C.up.xyz*lens.y;
      uv-=lens/C.up.w;
    }
    color+=shade(origin,normalize(C.forward.xyz+C.right.xyz*uv.x+C.up.xyz*uv.y));
  }
  if(u32(C.film.z)==count){result[k]=pack4x8unorm(vec4f(film(color),1));}
  else{accum[k]=vec4f(color,0);}
}
`
