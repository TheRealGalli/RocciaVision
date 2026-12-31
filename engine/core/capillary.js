// Merge equal drops in tilted, jittered rest cells. The join has a smooth
// throat and a damped recoil. No extra storage or frame history.
export const capillaryWGSL=`
fn rv_capillary_curve(q:f32)->f32{
  let t=clamp(q,0.,1.);
  let x=min(t,1.-t);
  let y=x*x*x*(10.+x*(6.*x-15.));
  return select(y,1.-y,t>.5);
}
struct RVCapillary {joined:vec4f,normal:vec3f,skin:f32}
fn rv_capillary(i:u32,rest:vec3f,home:vec3f,size:f32,phase:f32,cfg:vec4f)->RVCapillary{
  if(phase>=1.){return RVCapillary(vec4f(home,0.),vec3f(0.,1.,0.),0.);}
  let seed=u32(cfg.y);
  let pitch=.27+.05*h(seed,8540u);
  let shift=vec3f(h(seed,8541u),h(seed,8542u),h(seed,8543u));
  let frame=normalize(vec3f(.47,.76,.44));
  let tilt=.34+1.04*h(seed,8544u);
  let node=floor(ruota(rest/(900.*pitch),frame,tilt)+shift);
  let index=bitcast<vec3u>(vec3i(node));
  let cell=((index.x&1023u)|((index.y&1023u)<<10u)|((index.z&1023u)<<20u))^(seed*1664525u);
  // One common clock per pair. Order along the tilted local Y axis.
  let origin=node+vec3f(.5)-shift;
  let order=.64*clamp(.5+origin.y*pitch,0.,1.)+.36*h(cell,8545u);
  let t=clamp((phase-cfg.w*order)/(1.-cfg.w),0.,1.);
  let release=rv_capillary_curve((1.-t)/.44);
  if(release<=0.){return RVCapillary(vec4f(home,0.),vec3f(0.,1.,0.),0.);}
  let a=PI*h(cell,8546u);
  // Bound depth tilt so each pair separates even at the smallest gap
  // in an orthographic front view. Rotate only to budget the jitter.
  let z=1.42*(h(cell,8547u)-.5);
  let az=sqrt(max(0.,1.-z*z));
  let axis=vec3f(cos(a)*az,sin(a)*az,z);
  let tangent=vec3f(-sin(a),cos(a),0.);
  let r=.108+.05*h(cell,8548u);
  let airGap=.075+.057*h(cell,8549u);
  // Reserve the pole reach in flight, then the merged pair's radial bound.
  let allowance=vec3f(.487)-max(vec3f(2.*r),vec3f(r)+abs(ruota(axis,frame,tilt))*(r+airGap));
  let jitter=2.*vec3f(h(cell,8550u),h(cell,8551u),h(cell,8552u))-vec3f(1.);
  let center=origin+jitter*allowance;
  let gap=airGap*rv_capillary_curve((.2-t)/.2);
  // Capillary time scales as r^(3/2). One damped axial mode, scaled
  // reciprocally on both transverse axes to conserve volume.
  let scaleR=r/.158;
  let s=max(0.,t-.2)*4./(scaleR*sqrt(scaleR));
  let clock=min(1.,s);
  let neck=rv_capillary_curve(2.*clock/(1.+clock));
  let b=1.-neck*neck;
  var stretch=1.;
  if(s>.63 && s<1.44){
    let u=s-.63;
    let fade=rv_capillary_curve(u/.18)*rv_capillary_curve((1.44-s)/.26);
    stretch-=.16*fade*exp(-2.2*u)*sin(2.*PI*1.65*u);
  }
  // Sample a spherical cap by its cumulative volume. Keep the same
  // material coordinate, azimuth and side for every playback direction.
  let factor=2.+b*(3.-b*b);
  let radius=r*pow(4./factor,1./3.);
  let key=i^(cell*2246822519u);
  let side=select(-1.,1.,h(key,8553u)>.5);
  let fraction=clamp(h(key,8554u),.00002,.99998);
  let capQ=clamp(1.-.5*factor*(1.-fraction),-1.,1.);
  let y=2.*sin(asin(capQ)/3.);
  // Smooth the seam. F(x)=x*(1-A*w/(x+w)), F'=1-A*(w/(x+w))^2.
  // The chosen w makes d[(1-y^2)/F']/dx zero at x=0 for 0<b<1.
  // The volume Jacobian is one after the transverse correction.
  let x=max(0.,y+b);
  let strength=.5*b;
  let width=.5*(1.-b*b)/(1.-strength);
  let v=width/max(1.e-6,x+width);
  let axial=x*(1.-strength*v)*stretch;
  let jac=(1.-strength*v*v)*stretch;
  let rho=sqrt(max(0.,(1.-y*y)*h(key,8555u)/jac));
  let phi=2.*PI*h(key,8556u);
  let radial=tangent*cos(phi)+cross(axis,tangent)*sin(phi);
  let rel=axis*(side*(gap+radius*axial))+radial*(radius*rho);
  let drop=(ruota(center,frame,-tilt)+rel)*(pitch*size*cfg.z);
  // Outer cap normal, independent of the marker's interior radius.
  // S = rho^2*J + y^2 - 1, d(axial)/dy = J. Half the gradient is
  // ((y + .5*rho^2*J')/J, rho*J) in the meridian plane.
  let outer2=max(0.,(1.-y*y)/jac);
  let dJac=2.*strength*v*v*stretch/max(1.e-6,x+width);
  let axialN=select((y+.5*outer2*dJac)/jac,0.,x<=0. && b<1.);
  let surface=normalize(axis*(side*axialN)+radial*(sqrt(outer2)*jac));
  // Squared radius in the implicit shell. Using h alone would darken
  // both poles when looking down the pair's axis. The release fades
  // this separate optical contribution before returning to the model.
  let shell2=y*y+(1.-y*y)*h(key,8555u);
  let skin=release*smoothstep(.64,1.,shell2);
  return RVCapillary(vec4f(mix(home,drop,release),release),surface,skin);
}
`

// Keep the lighting of the inner volume separate from the outer film.
// Both contributions vanish at the original pose, even for wet or icy points.
export const capillaryLight=`
if(rvLiquid>0.){
  let transmission=1.-.56*rvLiquid;
  o.o*=transmission;
  o.r*=transmission;
  o.w*=transmission;
  if(rvBead.w>0.){
    let facing=dot(rvBead.xyz,V);
    let rim=pow(clamp(1.-abs(facing),0.,1.),3.);
    let spot=pow(clamp(dot(rvBead.xyz,H1),0.,1.),42.);
    let fill=clamp(dot(rvBead.xyz,L),0.,1.);
    let cover=smoothstep(-.2,.27,facing);
    o.w+=nor*rvBead.w*(.14*rim+cover*(2.5*spot+.12*fill));
    o.o+=nor*rvBead.w*(.82*rim+.42*cover*fill)*own;
  }
}
`
