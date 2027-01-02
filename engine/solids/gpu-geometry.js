// Fixed WGSL source. No expressions or shader text taken from the scene.
export const geometry = /* wgsl */ `
struct Solid {
  center:vec4f, extent:vec4f,
  axisX:vec4f, axisY:vec4f, axisZ:vec4f,
  albedo:vec4f, material:vec4f
}
struct Node { lo:vec4f, hi:vec4f }
struct Hit { t:f32, index:u32 }
const FAR=1e24;
const EPS=1e-5;
const NONE=0xffffffffu;
fn axes(q:Solid)->mat3x3f {
  return mat3x3f(q.axisX.xyz,q.axisY.xyz,q.axisZ.xyz);
}
// A finite reciprocal also handles rays exactly on a slab.
fn reciprocal(d:vec3f)->vec3f {
  return select(vec3f(-1),vec3f(1),d>=vec3f(0))/max(abs(d),vec3f(1e-18));
}
fn slab(lo:vec3f,hi:vec3f,inv:vec3f)->vec2f {
  let a=lo*inv;
  let b=hi*inv;
  let nearT=min(a,b);
  let farT=max(a,b);
  return vec2f(max(max(nearT.x,nearT.y),nearT.z),min(min(farT.x,farT.y),farT.z));
}
fn chord(o:vec3f,d:vec3f,low:f32,high:f32)->f32 {
  let dd=dot(d,d);
  if(dd==0.0){return FAR;}
  let t= -dot(o,d)/dd;
  let p=o+t*d;
  let h=1.0-dot(p,p);
  if(h<0.0){return FAR;}
  let dt=sqrt(h/dd);
  let x=select(t+dt,t-dt,t-dt>=low);
  return select(FAR,x,x>=low && x<=high);
}
fn cylinder(o:vec3f,d:vec3f,b:vec3f)->f32 {
  let v=vec3f(b.x,1,b.z);
  let p=o/v;
  let u=d/v;
  var low=EPS;
  var high=FAR;
  var cap=FAR;
  if(abs(d.y)>1e-18){
    let a=(-b.y-o.y)/d.y;
    let c=(b.y-o.y)/d.y;
    high=max(a,c);
    low=max(low,min(a,c));
    if(low>high){return FAR;}
    let t=select(high,low,min(a,c)>=EPS);
    let uv=p.xz+t*u.xz;
    if(dot(uv,uv)<=1.0){cap=t;}
  }else if(abs(o.y)>b.y){return FAR;}
  return min(cap,chord(vec3f(p.x,0,p.z),vec3f(u.x,0,u.z),low,high));
}
// Split at the six planes of the unfilleted core, in increasing ray
// distance. On each interval the active axes are constant, so a single
// quadratic covers the faces, circular fillets and spherical corners.
// A capsule has exactly the same construction around a line segment.
fn rounded(o:vec3f,d:vec3f,core:vec3f,r:f32,start:f32,end:f32)->f32 {
  let inv=reciprocal(d);
  let a=(-core-o)*inv;
  let b=(core-o)*inv;
  let eps=min(EPS*0.25,8e-7*(abs(start)+length(core)+r));
  var low=start;
  for(var i=0u;i<7u;i++){
    let cut=min(select(vec3f(end),a,a>vec3f(low)),select(vec3f(end),b,b>vec3f(low)));
    let high=min(end,min(min(cut.x,cut.y),cut.z));
    let mid=0.5*(low+high);
    let p=o+mid*d;
    let q=p-clamp(p,-core,core);
    let v=select(vec3f(0),d,abs(p)>=core);
    let t=chord(q/r,v/r,low-mid-eps,high-mid+eps);
    if(t<FAR){return clamp(mid+t,low,high);}
    if(high>=end){break;}
    low=high;
  }
  return FAR;
}
// Split the torus quartic at its stationary points as on CPU. The
// tube distance has the same sign but retains precision near a thin ring.
// Bisection on the first bracket has a fixed upper bound even at grazing.
fn cuts(p:f32,q:f32,end:f32)->vec4f {
  let a= -p/3.0;
  let b= -q/2.0;
  let delta=b*b-a*a*a;
  if(a>0.0 && delta<=0.0){
    let h=sqrt(a);
    let angle=acos(clamp(b/(a*h),-1.0,1.0))/3.0;
    let x=h*cos(angle);
    let y=h*sqrt(3.0)*sin(angle);
    return vec4f(-x-y,-x+y,2.0*x,end);
  }
  let u=select(-1.0,1.0,b>=0.0)*pow(abs(b)+sqrt(max(0.0,delta)),1.0/3.0);
  var root=0.0;
  if(u!=0.0){root=u+a/u;}
  return vec4f(root,end,end,end);
}
fn tube(p:vec3f,r:f32)->f32 {
  let gap=length(p.xz)-(1.0-r);
  return gap*gap+p.y*p.y-r*r;
}
fn torus(o:vec3f,d:vec3f,b:vec3f,start:f32,end:f32)->f32 {
  let speed=length(d);
  let u=d/speed;
  let center= -dot(o,u);
  let p=(o+center*u)/b.x;
  let r=b.y/b.x;
  let rr=(1.0-r)*(1.0-r);
  let dist2=dot(p,p);
  if(dist2>1.000001){return FAR;}
  var low=(start*speed-center)/b.x;
  let high=(end*speed-center)/b.x;
  let roots=cuts(dist2+rr-r*r-2.0*rr*dot(u.xz,u.xz),2.0*rr*p.y*u.y,high);
  var f=tube(p+low*u,r);
  let eps=min(4e-7,1e-6/b.x)*r;
  if(abs(f)<=eps){return start;}
  for(var i=0u;i<4u;i++){
    var stop=roots[i];
    if(stop<=low || stop>high){continue;}
    let g=tube(p+stop*u,r);
    if(abs(g)<=eps){return clamp((center+stop*b.x)/speed,start,end);}
    if((f<0.0)!=(g<0.0)){
      for(var j=0u;j<24u;j++){
        let mid=(low+stop)*0.5;
        let v=tube(p+mid*u,r);
        if((v<0.0)==(f<0.0)){low=mid;}else{stop=mid;}
      }
      return clamp((center+(low+stop)*0.5*b.x)/speed,start,end);
    }
    low=stop;
    f=g;
  }
  return FAR;
}
fn intersect(o:vec3f,d:vec3f,q:Solid,limit:f32)->f32 {
  let b=q.extent.xyz;
  let kind=u32(q.center.w);
  if(kind==0u){return chord(o/b,d/b,EPS,limit);}
  if(kind==1u){return cylinder(o,d,b);}
  let interval=slab(-b-o,b-o,reciprocal(d));
  let start=max(EPS,interval.x);
  let end=min(limit,interval.y);
  if(end<start){return FAR;}
  let r=q.extent.w;
  if(kind==2u && r==0.0){return select(interval.y,interval.x,interval.x>=EPS);}
  if(kind==4u){return torus(o,d,b,start,end);}
  return rounded(o,d,b-r,r,start,end);
}
fn normalAt(pos:vec3f,q:Solid)->vec3f {
  let m=axes(q);
  let p=(pos-q.center.xyz)*m;
  let b=q.extent.xyz;
  var n=vec3f(0);
  switch u32(q.center.w){
    case 0u:{n=p/(b*b);}
    case 1u:{
      let radial=p.xz/b.xz;
      if(abs(abs(p.y)-b.y)<=abs(length(radial)-1.0)*min(b.x,b.z)){
        n.y=sign(p.y);
      }else{n=vec3f(radial.x/b.x,0,radial.y/b.z);}
    }
    case 4u:{n=p-vec3f(p.x,0,p.z)*((b.x-b.y)/max(length(p.xz),1e-18));}
    default:{
      let core=b-q.extent.w;
      n=p-clamp(p,-core,core);
      if(q.extent.w==0.0 || dot(n,n)==0.0){
        let s=abs(p)-b;
        n=vec3f(0);
        if(s.x>=max(s.y,s.z)){n.x=sign(p.x);}
        else if(s.y>=s.z){n.y=sign(p.y);}
        else{n.z=sign(p.z);}
      }
    }
  }
  return normalize(m*n);
}
fn trace(o:vec3f,d:vec3f,limit:f32,shadow:bool)->Hit {
  let inv=reciprocal(d);
  var hit=Hit(limit,NONE);
  var i=0u;
  while(i<C.info.y){
    let node=tree[i];
    let span=slab(node.lo.xyz-o,node.hi.xyz-o,inv);
    if(max(EPS,span.x)>min(hit.t,span.y)){i=u32(node.lo.w);continue;}
    i++;
    if(node.hi.w<0.0){continue;}
    let id=u32(node.hi.w);
    let q=solids[id];
    let m=axes(q);
    let t=intersect((o-q.center.xyz)*m,d*m,q,hit.t);
    if(t<hit.t || (t==hit.t && id<hit.index && t<FAR)){
      hit=Hit(t,id);
      if(shadow){break;}
    }
  }
  return hit;
}
`
