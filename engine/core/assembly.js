// One immutable vec4 per participating model. The scalar assemble is still
// the only animated control. Keep the existing path if assembly is omitted.
export const assemblyModes=Object.freeze(['rise','weave','shell','shards','coalesce','capillary'])
export function compileAssembly(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec)||
     Object.keys(spec).some(k=>!['mode','seed','span','stagger'].includes(k)))
    throw Error('model: set.assembly expects {mode,seed?,span?,stagger?}')
  const {mode,seed=0,span=1,stagger=.43}=spec
  const index=assemblyModes.indexOf(mode)
  if(index<0)throw Error('model: set.assembly.mode must be rise, weave, shell, shards, coalesce or capillary')
  if(!Number.isInteger(seed)||seed<0||seed>65535)throw Error('model: set.assembly.seed must be an integer in 0..65535')
  if(!Number.isFinite(span)||span<.25||span>1.6)throw Error('model: set.assembly.span must be in 0.25..1.6')
  if(!Number.isFinite(stagger)||stagger<0||stagger>.66)throw Error('model: set.assembly.stagger must be in 0..0.66')
  return [index+1,seed,span,stagger]
}

export const shardWGSL=`
// Fixed 3D power cells in rest space. In each dimension a lattice site may
// move by <=.1. Compared with the nearest rounded corner, a non-corner costs
// at least 1-.2 on one axis and at worst -.2 on each of the others. Even
// after subtracting the maximum weight .27, its squared distance is larger.
// The eight enclosing corners therefore suffice, including on grid planes.
struct RVShard {joined:vec4f,axis:vec3f,angle:f32}
fn rv_shard(rest:vec3f,home:vec3f,size:f32,phase:f32,cfg:vec4f,spin:f32)->RVShard{
  var pose:RVShard;
  pose.joined=vec4f(home,0.);
  pose.axis=vec3f(0.,1.,0.);
  if(phase>=1.){return pose;}
  let seed=u32(cfg.y);
  let frame=normalize(vec3f(.32,.68,.59));
  let tilt=.32+1.48*h(seed,8400u);
  let width=.248+.044*h(seed,8401u);
  let shift=vec3f(h(seed,8402u),h(seed,8403u),h(seed,8404u));
  let lattice=ruota(rest/(900.*width),frame,tilt)+shift;
  let base=floor(lattice);
  var best=1.e20;
  var site:vec3f;
  var id=0u;
  for(var j=0u;j<8u;j++){
    let node=base+vec3f(f32(j&1u),f32((j>>1u)&1u),f32(j>>2u));
    let index=bitcast<vec3u>(vec3i(node));
    let key=((index.x&1023u)|((index.y&1023u)<<10u)|((index.z&1023u)<<20u))^(seed*1664525u);
    let code=u32(h(key,8405u)*16777215.);
    let xyz=vec3f(f32(code&63u),f32((code>>6u)&63u),f32((code>>12u)&63u));
    let candidate=node+(xyz*(.20/63.)-vec3f(.1));
    let diff=lattice-candidate;
    let score=dot(diff,diff)-f32(code>>18u)*(.27/63.);
    if(score<best || (score==best && key<id)){
      best=score;site=candidate;id=key;
    }
  }
  // From here on only the cell controls the clock, pivot, axis and flight.
  // Position differences within a cell undergo a single rigid rotation.
  let center=ruota((site-shift)*width,frame,-tilt);
  let order=.74*clamp(length(center)/.67,0.,1.)+.26*h(id,8406u);
  let start=cfg.w*order;
  let t=clamp((phase-start)/(1.-cfg.w),0.,1.);
  if(t>=1.){return pose;}
  let x=min(t,1.-t);
  let ramp=x*x*x*(10.+x*(6.*x-15.));
  let release=select(1.-ramp,ramp,t>=.5);
  let swing=4.*ramp*(1.-ramp);
  let up=vec3f(0.,1.,0.);
  let v=sfera(id,8407u);
  let dir=select(v,-v,dot(center,v)<0.);
  let launch=ruota((.16*center+(.115+.125*h(id,8409u))*dir)*(size*cfg.z),up,spin);
  let axis=ruota(sfera(id,8410u),up,spin);
  let angle=release*(.61+1.72*h(id,8412u))*select(-1.,1.,h(id,8413u)>.5);
  let offset=home-ruota(center*size,up,spin);
  // Rodrigues minus the identity, with a stable half-angle near closure.
  let halfSin=sin(.5*angle);
  let turn=cross(axis,offset)*sin(angle)+(axis*dot(axis,offset)-offset)*(2.*halfSin*halfSin);
  let drift=launch*release+cross(axis,launch)*(.31*swing);
  pose.joined=vec4f(home+turn+drift,release);
  pose.axis=axis;pose.angle=angle;
  return pose;
}
`

export const assemblyWGSL=`
// h and sfera are the same fixed hashes as in the other particle worlds.
// Use rest from the source buffer even when home follows a changing pose.
// xyz is a point in the model world, w is release for two-sided lighting.
fn rv_assemble(i:u32, rest:vec3f, home:vec3f, size:f32, phase:f32, cfg:vec4f)->vec4f{
  if(phase>=1. || cfg.x<.5){return vec4f(home,0.);}
  let seed=u32(cfg.y);
  let key=i^(seed*1664525u);
  let a=h(key,8321u);
  let b=h(key,8322u);
  let c=h(key,8323u);
  let d=h(key,8324u);
  let hand=select(-1.,1.,h(seed,8325u)>.5);
  let q=clamp(rest/900.,vec3f(-.5),vec3f(.5));
  var source:vec3f;
  var bend:vec3f;
  var order:f32;
  if(cfg.x<1.5){
    // A low bed with coherent updrafts. The lowest sites close first.
    let x=.62*q.x+.34*(a-.5);
    let z=.22*q.z+.42*(b-.5);
    let wave=sin(9.*x+5.*z+2.*PI*h(seed,8326u));
    source=vec3f(x,-.461+.012*wave+.024*(c-.5),z);
    bend=vec3f(.082*hand+.038*wave,0.,.062*wave);
    order=.69*(q.y+.5)+.19*(hand*q.x+.5)+.12*d;
  }else if(cfg.x<2.5){
    // Orthogonal threads. Every crossing has opposite over/under offsets.
    let across=a<.5;
    let lane=min(12.,floor(b*13.));
    let along=12.*c;
    let edge=select(1.,-1.,across);
    let warp=cos(PI*(lane+along))*edge;
    let xy=(select(vec2f(lane,along),vec2f(along,lane),across)-vec2f(6.))*.069;
    let fuzz=vec3f(h(key,8327u),h(key,8328u),h(key,8329u))-vec3f(.5);
    source=vec3f(xy,.036*warp)+.011*fuzz;
    bend=vec3f(.027*hand*edge,-.024*edge,.099*warp);
    let outflow=select(c,1.-c,edge*hand>0.);
    order=.65*outflow+.23*lane/12.+.12*d;
  }else{
    // Match to the closer half of a hollow shell. Advance from two
    // opposite caps along meridians, with no axis division at the poles.
    let v=sfera(key,8330u);
    let dir=select(v,-v,dot(v,q)<0.);
    let az=PI*h(seed,8332u);
    let axis=vec3f(cos(az),sin(az),0.);
    let lat=clamp(dot(dir,axis),-1.,1.);
    let r=.461+.02*(a-.5)+.008*cos(6.*PI*lat);
    source=r*dir;
    bend=-.18*lat*(axis-lat*dir);
    order=.7*(1.-abs(lat))+.18*(1.-clamp(2.*length(q),0.,1.))+.12*d;
  }
  // Evaluate the fifth-order ramp on its closer half. At each end the
  // value joins a hold with zero initial velocity and acceleration.
  let start=cfg.w*clamp(order,0.,1.);
  let t=clamp((phase-start)/(1.-cfg.w),0.,1.);
  let x=min(t,1.-t);
  let ramp=x*x*x*(10.+x*(6.*x-15.));
  let release=select(1.-ramp,ramp,t>=.5);
  let extent=size*cfg.z;
  let next=mix(home,source*extent,release)+(4.*ramp*(1.-ramp)*extent)*bend;
  return vec4f(next,release);
}
`
