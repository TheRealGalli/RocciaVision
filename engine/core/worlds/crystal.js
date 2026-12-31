// One persistent address per point on a cubic dendrite. Distances below
// are fractions of radius. The lattice is analytic, with no simulation cache.
export default {
  name:'crystal',
  about:'A cubic dendrite accretes from six arms. Side branches wait for the full contact patch to set. A musical pulse travels through the joints and lights the original facets. Keep seed and shape fixed while growing. Reverse clock to dissolve.',
  camera:{distance:1820,lens:1420,turn:'20+28*p',tilt:21,focus:1820},
  light:{exposure:1.28,glow:.24,whiteGlow:.04,pointShoulder:1},
  set:{
    seed:[89,'fixed material identity, integer 0–65535'],
    radius:[522,'centre to longest tip in local units, 80–1500'],
    width:[.043,'primary half-width as a fraction of radius, .012–.06'],
    tiers:[5,'secondary nodes per arm, integer 2–6'],
    levels:[2,'branch orders beyond the central arms, integer 0–2'],
    irregular:[.56,'fixed variation of arm lengths, 0 symmetric to 1 uneven'],
    initial:[.22,'initial normalized front reach, 0–.8'],
    duration:[5.4,'simulation seconds to full growth, .5–90'],
    clock:['t','simulation seconds from act start. Use 0 for the nucleus or duration for fully formed'],
    gather:[.63,'inward motion of free grains before attachment, 0–1'],
    pulse:[.95,'travelling light from the chosen track, 0–2'],
    speed:[1220,'pulse speed along the branch axes in local units per second, 100–12000'],
    track:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
    intensity:[1,'light of all facets, 0–3']
  },
  wgsl:`
fn w_crystal(i:u32,P:u32)->R {
  var o:R;
  // Each parent address is independent of the chosen descendant and time.
  let seed=u32(clamp($seed,0.,65535.))*1664525u;
  let id=i^seed;
  let arm=min(5u,u32(6.*h(id,1011u)));
  let tiers=floor(clamp($tiers,2.,6.));
  let tier=min(u32(tiers)-1u,u32(tiers*h(id,1012u)));
  let side=min(3u,u32(4.*h(id,1013u)));
  let fork=min(3u,u32(4.*h(id,1014u)));
  let armKey=seed+arm*257u;
  let sideKey=armKey+tier*16u+side*4u;
  let order=floor(clamp($levels,0.,2.));
  let s1=select(0.,.26*tiers,order>=1.);
  let s2=select(0.,.104*tiers,order>=2.);
  let budget=1.+s1+s2;
  let label=h(id,1015u)*budget;
  let level=select(select(0.,1.,order>=1. && label>=1.),2.,order>=2. && label>=1.+s1);
  let uneven=clamp($irregular,0.,1.);
  let span0=select(1.-.16*uneven*h(armKey,1016u),1.,arm==2u);
  let w0=clamp($width,.012,.06);
  // A small seed cube supports all six arms, even with initial set to zero.
  let nucleus=h(id,1025u)*budget<.5*w0;
  let depth=select(level,0.,nucleus);
  // A branch starts flush with its parent's square face. Limit its reach
  // to the current sector and stop well before its parent's terminal cap.
  let station1=span0*(.255+.495*f32(tier)/(tiers-1.));
  let span1=(min(.64*station1,.8*(span0-station1))-w0)*(1.-.2*uneven*h(sideKey,1017u));
  let w1=min(.44*w0,.08*span1);
  let station2=span1*select(.36,.65,fork>=2u);
  let span2=(min(.46*(w0+station2),.8*(span1-station2))-w1)*(1.-.2*uneven*h(sideKey+fork,1018u));
  let w2=min(.40*w1,.13*span2);
  let span=select(select(span0-w0,span1,depth>0.),span2,depth>1.);
  let width=select(select(w0,w1,depth>0.),w2,depth>1.);
  // Equal area samples of the side faces and the four sloping cap faces.
  let cap=span*(.16+.06*depth);
  let shank=span-cap;
  let slant=sqrt(cap*cap+width*width);
  let area=shank+.5*slant;
  let arc=h(id,1019u)*area;
  let faceU=1.-sqrt(clamp(1.-2.*(arc-shank)/slant,0.,1.));
  let axisU=select(min(arc,shank)+cap*faceU,0.,nucleus);
  let tile=2.*arc/area-1.;
  let v=2.*h(id,1020u)-1.;
  let face=min(3u,u32(4.*h(id,1021u)));
  let radius=clamp($radius,80.,1500.);
  let path0=select(w0,station1,depth>0.)+select(0.,station2,depth>1.);
  let path=path0+axisU;
  let padding=select(0.,w1,depth>0.)+select(0.,w2,depth>1.);
  // The deposition front advances like sqrt(t). Include the far edge of
  // each contact patch before the child begins its own settling interval.
  let initial=clamp($initial,0.,.8);
  let duration=clamp($duration,.5,90.);
  let reach=path+padding;
  let birth=.98*(reach*reach-initial*initial)/(1.-initial*initial)+select(.024*depth,-.024,nucleus);
  let age=($clock/duration-birth)/.02;
  let u=clamp(age,0.,1.);
  let bound=clamp(u*u*u*(10.+u*(6.*u-15.)),0.,1.);
  let loose=clamp($gather,0.,1.)*(1.-bound)*(.45+.85*h(id,1022u));
  let delay=radius*path/clamp($speed,100.,12000.);
  // Frame of the parent, signed side and perpendicular twig.
  let a=select(select(vec3f(1,0,0),vec3f(0,1,0),arm>=2u),vec3f(0,0,1),arm>=4u)
        *select(1.,-1.,(arm&1u)!=0u);
  let b=select(abs(a.zxy),abs(a.yzx),side>=2u)*select(1.,-1.,(side&1u)!=0u);
  let c=cross(a,b)*select(1.,-1.,(fork&1u)!=0u);
  let d=select(select(a,b,depth>0.),c,depth>1.);
  let root=select(select(a*w0,a*station1+b*w0,depth>0.),
                  a*station1+b*(w0+station2)+c*w1,depth>1.);
  let edge=select(abs(d.zxy),abs(d.yzx),face>=2u)*select(1.,-1.,(face&1u)!=0u);
  let tangent=cross(d,edge);
  let normal=select(select(edge,(cap*edge+width*d)/slant,arc>shank),a,nucleus);
  let prism=root+axisU*d+width*(1.-faceU)*(edge+v*tangent);
  let surface=select(prism,w0*(a+v*b+tile*c),nucleus);
  o.p=radius*(surface+loose*(.018+width)*normal);
  if(age<=0.){return o;}

  // Cumulative branch path, never Euclidean radius. Retiming happens once
  // for the whole delay and leaves the actual score on its own timeline.
  var beat=0.;
  if($pulse>0.){
    let t=rv_score_time(P,tt-delay,delay);
    beat=clamp($pulse,0.,2.)*clamp(musica(t,i32(clamp($track,0.,4.))),0.,1.);
  }
  let angles=p(P+3u).xyz;
  let scale=p(P+1u).y;
  let eye=p(2u).xyz-p(P+2u).xyz-giro(o.p*scale,angles);
  let view=eye*inverseSqrt(max(1.e-8,dot(eye,eye)));
  let n=giro(normal,angles)*select(1.,-1.,scale<0.);
  let facing=dot(n,view);
  let reflectance=reflect(-view,n);
  let strip=exp(-56.*abs(reflectance.y-.49));
  let facet=.39+.34*abs(facing)+.27*max(0.,dot(n,vec3f(-.48,.76,.44)));
  let rim=select(abs(v),max(abs(v),abs(tile)),nucleus);
  let edgeLight=sm((rim-.85)/.15);
  let grain=pow(h(id,1023u),9.);
  let band=sm((cos(path*153.)-.80)*5.);
  let tint=clamp(.19*depth+.47*h(armKey,1024u)+.14*band,0.,1.);
  let onset=sm(age*1.5);
  let halo=1.-sm((age-.45)*.34);
  let density=select(select(1.,.26,depth>0.),.104,depth>1.);
  let pieces=select(select(1.,4.,depth>0.),16.,depth>1.);
  let coverage=clamp(area*width*pieces/density/.04,.035,1.8);
  let resolution=clamp(1458000.*U*U/f32(NP),.34,1.35);
  let share=min(3.,1./max(.01,p(P+1u).w));
  let gain=clamp($intensity,0.,3.)*share*resolution*(budget/2.82)*coverage;
  let shine=onset*gain*(.53+.47*abs(facing))*facet*(.68+1.5*grain+.21*band);
  o.w=shine*(.009+.026*edgeLight+.044*strip+.049*halo+.046*beat);
  o.r=shine*(.056+.028*edgeLight+.013*beat)*(1.-.82*tint);
  o.k=shine*(.012+.075*tint+.040*halo+.016*beat);
  return o;
}`
}
