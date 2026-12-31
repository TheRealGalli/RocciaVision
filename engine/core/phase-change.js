// Local, irreversible transfers over a single finite heat pulse.
// Doses are in equivalent seconds of full drive, not temperature.
// No frame history: evaluate the integral at the sample's absolute time.
export const phaseChangeWGSL=`
// Integral of the same quintic easing as rv_heat_ease. Mirror the
// polynomial past the midpoint for precision near the two endpoints.
fn rv_heat_integral(t:f32)->f32{
  let x=clamp(t,0.,1.);
  let v=min(x,1.-x);
  let y=v*v*v*v*(2.5+v*(v-3.));
  return y+max(0.,x-.5);
}
// Result: melted fraction, water removed, local cooling end, enabled.
fn rv_phase_change(row:u32,rest:vec3f,sec:f32,level:f32)->vec4f{
  let origin=u.b[row];
  let clock=u.b[row+1u];
  let curve=u.b[row+2u];
  let d=distance(origin.xyz,rest);
  let start=clock.x+d*clock.y;
  let age=sec-clock.x-d*clock.y;
  if(age<=0. || d>=origin.w){return vec4f(0.,0.,0.,1.);}
  let stop=clock.z+clock.w;
  let zone=d/origin.w;
  let response=rv_heat_ease((1.-zone)/.12)*exp2(-curve.y*zone);
  let turning=clock.z*rv_heat_integral(age/clock.z);
  let steady=clamp(age-clock.z,0.,clock.w);
  let v=clamp((age-stop)/curve.x,0.,1.);
  let fading=curve.x*(min(v,.5)-rv_heat_integral(min(v,1.-v)));
  let dose=clamp(level,0.,1.)*response*(turning+steady+fading);
  let melt=rv_heat_ease((dose-.035)/.265);
  let gone=rv_heat_ease((dose-.47)/.56);
  return vec4f(melt,gone,start+stop+curve.x,1.);
}

`

// One departure time per RVP row. The median of five independent uniforms
// has CDF 10x^3 - 15x^4 + 6x^5, the same curve as rv_heat_ease. The
// expected released share therefore tracks the local water loss exactly.
export const vaporWGSL=`
fn rv_vapor_fraction(id:u32)->f32{
  let a=h(id,2581u);let b=h(id,2582u);
  let c=h(id,2583u);let d=h(id,2584u);
  let lo=max(min(a,b),min(c,d));
  let hi=min(max(a,b),max(c,d));
  return clamp(h(id,2585u),min(lo,hi),max(lo,hi));
}
// Invert integral F(x)=x^4*(2.5+x*(x-3)), x in [0,1]. Start with the
// fourth root near zero. The first Newton step crosses the root from
// below by convexity, then converges from above. F(1)=.5.
fn rv_vapor_inverse(area:f32)->f32{
  if(area<=0.){return 0.;}
  var x=sqrt(sqrt(.4*area));
  for(var j=0u;j<3u;j++){
    let a=2.5+x*(x-3.);
    let b=10.+x*(6.*x-15.);
    x=clamp(x+(area/max(1e-30,x*x*x)-x*a)/b,0.,1.);
  }
  return x;
}
fn rv_vapor(src:R,row:u32,id:u32,rest:vec3f,sec:f32,level:f32,wet:f32,
            angles:vec3f,size:f32,brightness:f32)->R{
  let curve=u.b[row+2u];
  if(h(id,2580u)>=wet*fract(curve.z)){return src;}
  let origin=u.b[row];
  let clock=u.b[row+1u];
  let d=distance(origin.xyz,rest);
  let t=(sec-clock.x)-d*clock.y;
  let life=.84+.42*h(id,2586u);
  if(t>=clock.z+clock.w+curve.x+life){return src;}
  let zone=d/origin.w;
  let drive=level*rv_heat_ease((1.-zone)/.12)*exp2(-curve.y*zone);
  let dose=.47+.56*rv_vapor_fraction(id);
  let peak=.5*clock.z;
  let fall=peak+clock.w;
  let total=fall+.5*curve.x;
  // Avoid triggering at a plateau equal to the threshold modulo a few
  // float32 rounding steps. At that endpoint dose has zero slope in
  // time, so one ulp can move a parcel by whole frames.
  if(dose>=drive*total*.9999995){return src;}
  let area=dose/drive;
  var birth=peak+area;
  if(area<peak){
    birth=clock.z*rv_vapor_inverse(area/clock.z);
  }else if(area>fall){
    let tail=(area-fall)/curve.x;
    var x=tail;
    if(tail<.25){
      // Early in a long cooldown, subtracting two almost equal
      // durations destroys the local age. Solve x - F(x) directly.
      for(var j=0u;j<2u;j++){
        x+=(tail-x+rv_heat_integral(x))/(1.-rv_heat_ease(x));
      }
    }else{
      x=1.-rv_vapor_inverse((total-area)/curve.x);
    }
    birth=clock.z+clock.w+curve.x*x;
  }
  let age=(t-birth)/life;
  if(age<=0. || age>=1.){return src;}

  // Fade out completely before returning home. The same row reappears
  // on the dry surface, including its initial sample jitter and shading.
  let release=rv_heat_ease(age/.15);
  let mist=release*(1.-rv_heat_ease((age-.34)/.32));
  let solid=1.-release+rv_heat_ease((age-.78)/.22);
  let recall=1.-rv_heat_ease((age-.66)/.12);
  let phase=6.*age+2.*PI*h(id,2588u);
  let dx=68.*(h(id,2587u)-.5)+22.*sin(phase);
  let dy=age*(121.+113.*h(id,2589u))/(.17+.83*age);
  let dz=58.*(h(id,2590u)-.5)+19.*cos(phase);
  // Invert the layer's rotation so rising mist stays vertical in world space.
  var shift=vec3f(dx,dy,dz)*(release*recall*age*size);
  if(angles.x!=0.){shift=ruota(shift,vec3f(0.,1.,0.),-angles.x);}
  if(angles.y!=0.){shift=ruota(shift,vec3f(1.,0.,0.),-angles.y);}
  if(angles.z!=0.){shift=ruota(shift,vec3f(0.,0.,1.),-angles.z);}
  var vaporPoint=src;
  vaporPoint.p+=shift;
  vaporPoint.o*=solid;vaporPoint.r*=solid;vaporPoint.k*=solid;
  vaporPoint.w=solid*src.w+.93*brightness*mist;
  return vaporPoint;
}
`

// rv_frost() returns a multiplicative attenuation and additive reflection.
// Use the lost fraction of the base colour as a bounded proxy for the
// deposit. This respects crystal edges and stays zero on bare material.
export const phaseIceState=`var rvPhaseIce=vec4f(0.,0.,0.,1.);
 if(activePart>0. && $frost>0. && rvTransfer.y<1.){
   rvPhaseIce=rv_frost(C[k].xyz,N,V,L,$frost,tt,rvDetail);
   if(rvTransfer.x>0.){
     let lost=clamp(1.-rvPhaseIce.w,0.,1.);
     let water=lost*rvTransfer.x*(1.-rvTransfer.y);
     rvWetAmount+=(1.-rvWetAmount)*water;
     rvPhaseIce=mix(rvPhaseIce,vec4f(0.,0.,0.,1.),rvTransfer.x);
   }
 }
 `

// Current rain after cooling can wet the surface again. Solve the same
// absorption equation for the remaining injection interval only. Material
// removed from an old pulse never returns when the glow dies out.
export const phaseRainState=`  if(transfer.x>0. && transfer.y>clock.x+dt){
    let elapsed=min(age,clock.y);
    let tail=max(0.,age-clock.y);
    // Subtract event times. Two large elapsed clocks can round to
    // different ticks long after a pulse ending exactly on cooling.
    let lastWet=min(sec,clock.x+dt+clock.y);
    let freshTime=clamp(lastWet-transfer.y,0.,elapsed);
    let fresh=absorption/total*(1.-exp2(-total*freshTime));
    let water=mix(filled,fresh,transfer.x);
    return clamp(water*exp2(-drain*tail),0.,1.);
  }
`
