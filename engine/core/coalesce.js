// Fixed pairs of equal-mass drops. The markers sample a continuum in rest
// cells. Their count can vary from one cell to another or across layers.
export const coalesceWGSL=`
fn rv_drop_curve(q:f32)->f32{
  let t=clamp(q,0.,1.);
  let x=min(t,1.-t);
  // C3 position, hence C2 velocity through all three joins.
  let y=x*x*x*x*(35.+x*(-84.+x*(70.-20.*x)));
  return select(y,1.-y,t>.5);
}
fn rv_coalesce(i:u32,rest:vec3f,home:vec3f,size:f32,phase:f32,cfg:vec4f)->vec4f{
  if(phase>=1.){return vec4f(home,0.);}
  let seed=u32(cfg.y);
  let pitch=.272+.046*h(seed,8500u);
  let shift=vec3f(h(seed,8501u),h(seed,8502u),h(seed,8503u));
  let cellIndex=floor(rest/(900.*pitch)+shift);
  let index=bitcast<vec3u>(vec3i(cellIndex));
  let cell=((index.x&1023u)|((index.y&1023u)<<10u)|((index.z&1023u)<<20u))^(seed*1664525u);
  let center=(cellIndex+vec3f(.5)-shift)*pitch;
  let order=.64*clamp(.5+center.y,0.,1.)+.36*h(cell,8504u);
  let t=clamp((phase-cfg.w*order)/(1.-cfg.w),0.,1.);
  let release=rv_drop_curve((1.-t)/.47);
  if(release<=0.){return vec4f(home,0.);}
  // Each pair approaches on a fixed line through its centre of mass.
  let a=PI*h(cell,8505u);
  let z=.96*(h(cell,8506u)-.5);
  let az=sqrt(max(0.,1.-z*z));
  let axis=vec3f(cos(a)*az,sin(a)*az,z);
  let tangent=vec3f(-sin(a),cos(a),0.);
  let initial=.105+.052*h(cell,8507u);
  let gap=(.11+.06*h(cell,8508u))*rv_drop_curve((.24-t)/.24);
  // One cap on each side of the meeting plane. At fixed density each
  // cap has volume pi*radius^3*(2+3b-b^3)/3, constant up to rounding.
  // Squaring the neck parameter keeps the contact circle C2 at birth.
  let neck=rv_drop_curve((t-.24)/.26);
  let b=1.-neck*neck;
  let factor=2.+b*(3.-b*b);
  let radius=initial*pow(4./factor,1./3.);
  // Inverse volume CDF of a spherical cap. Keep the two pole samples
  // clear of asin's endpoint derivative. A point never changes side.
  let key=i^(cell*2246822519u);
  let side=select(-1.,1.,h(key,8509u)>.5);
  let fraction=clamp(h(key,8510u),.00002,.99998);
  let capQ=clamp(1.-.5*factor*(1.-fraction),-1.,1.);
  let y=2.*sin(asin(capQ)/3.);
  let phi=2.*PI*h(key,8511u);
  let normalPlane=tangent*cos(phi)+cross(axis,tangent)*sin(phi);
  let ring=sqrt(max(0.,(1.-y*y)*h(key,8512u)));
  let relative=axis*(side*(gap+radius*max(0.,y+b)))+normalPlane*(radius*ring);
  let drop=(center+relative*pitch)*(size*cfg.z);
  // After merging, return the original drawing index to its own pose.
  return vec4f(mix(home,drop,release),release);
}
`
