// Optical transport on the tangent plane of the rest sample. A short,
// overlapping lifetime bounds shear where the normal varies over a curve.
// No state moves from one sample to another or across a dry or hidden patch.
const localRunners=`  // One fall speed per vertical column. A fixed meander bends the paths
  // without changing their identity. The wet trail follows above the head.
  let column=vec2f(rest.x+.29*rest.z,rest.z-.29*rest.x)/66.+vec2f(.54,.43);
  let ci=vec2u(vec2i(floor(column)));
  let lane=(ci.x*73856093u)^(ci.y*83492791u);
  let fall=(rest.y+time*(54.+37.*h(lane,65u)))/124.;
  let id=lane^(u32(i32(floor(fall)))*19349663u);
  let bend=.035*sin(.044*rest.y+6.2831853*h(lane,66u));
  let across=fract(column)-(.37+.26*vec2f(h(id,67u),h(id,68u)))-vec2f(bend,0.);
  let along=fract(fall)-(.30+.11*h(id,69u));
  let radius=.23+.10*h(id,70u);
  let width2=dot(across,across)/(radius*radius);
  let dy=along/(.68*radius);
  // The downhill component of gravity vanishes on a level plate.
  // Leave pinned beads there. Fade out each runner and its trail together.
  let slide=smoothstep(.02,.52,1.-n.y*n.y);
  let movingDist=mix(1.,width2+dy*dy,slide);
  let tail=slide*(1.-smoothstep(.025,.28,width2))*smoothstep(0.,.13,along)*(1.-smoothstep(.15,.55,along));`
const gravityRunners=`
fn rv_rain_trace(q:vec3f,uphill:vec3f,epoch:u32)->vec2f{
  let cell=q/84.+vec3f(.28,.61,.43);
  let ci=vec3u(vec3i(floor(cell)));
  let seed=(ci.x*73856093u)^(ci.y*19349663u)^(ci.z*83492791u)^(epoch*2654435761u);
  let center=.39+.22*vec3f(h(seed,71u),h(seed,72u),h(seed,73u));
  let delta=fract(cell)-center;
  let height=dot(delta,uphill);
  let radius=.175+.045*h(seed,74u);
  let d2=dot(delta,delta);
  let outer=max(0.,d2-height*height)/(radius*radius);
  // Both lobes end inside the cell. Even the trail reaches at most
  // sqrt(.34^2+.3*.22^2) < .39, so no seam appears at a cell boundary.
  let head=max(0.,1.-d2/(radius*radius));
  let trail=(1.-smoothstep(.04,.30,outer))*smoothstep(0.,.11,height)*
            (1.-smoothstep(.16,.34,height));
  return vec2f(head,trail);
}

fn rv_run_film(rest:vec3f,normal:vec3f,time:f32,angles:vec2f,spin:f32)->vec2f{
  let nn=dot(normal,normal);
  if(nn<1e-10){return vec2f(1.,0.);}
  let n=normal*inverseSqrt(nn);
  // Pull the vertical back through turn, tilt, roll and spin in that
  // order. The first rotation leaves the vertical invariant. Lighting
  // normals can be in a different frame and can flip on two-sided faces.
  let ct=cos(angles.x);
  let down=ruota(vec3f(-ct*sin(angles.y),-ct*cos(angles.y),sin(angles.x)),
                 vec3f(0.,1.,0.),-spin);
  let slope=down-dot(down,n)*n;
  let s2=dot(slope,slope);
  if(s2<=.001){return vec2f(1.,0.);}
  // Terminal velocity is proportional to the tangential acceleration.
  let velocity=80.*slope;
  let uphill=-slope*inverseSqrt(s2);
  let age=fract(time);
  let epoch=u32(i32(floor(time)));
  let old=rv_rain_trace(rest-velocity*(age+1.),uphill,epoch-1u);
  let fresh=rv_rain_trace(rest-velocity*age,uphill,epoch);
  let flow=mix(old,fresh,smoothstep(0.,1.,age))*smoothstep(.001,.12,s2);
  return vec2f(1.-flow.x,flow.y);
}

fn rv_local_film(rest:vec3f,n:vec3f,time:f32)->vec2f{
${localRunners}
  return vec2f(movingDist,tail);
}
`
export function wetSurfaceProgram(gravity=false){
  const paths=gravity?`  var runners=vec2f(1.,0.);
  if(gravityFlow){
    runners=rv_run_film(rest,restNormal,time,angles,spin);
  }else{
    runners=rv_local_film(rest,n,time);
  }
  let movingDist=runners.x;
  let tail=runners.y;`:localRunners
  return `${gravity?gravityRunners:''}
fn rv_wet(rest:vec3f,normal:vec3f,viewDir:vec3f,lampDir:vec3f,amount:f32,time:f32,detail:bool${gravity?',gravityFlow:bool,restNormal:vec3f,angles:vec2f,spin:f32':''})->vec4f{
  let dry=vec4f(0.,0.,0.,1.);
  let wet=clamp(amount,0.,1.);
  if(wet<=0.){return dry;}
  let nn=dot(normal,normal);
  let vv=dot(viewDir,viewDir);
  if(min(nn,vv)<1e-10){return dry;}
  let n=normal*inverseSqrt(nn);
  let v=viewDir*inverseSqrt(vv);
  let l=lampDir*inverseSqrt(max(1e-10,dot(lampDir,lampDir)));
  let nv=clamp(dot(n,v),0.,1.);
  let nl=clamp(dot(n,l),0.,1.);
  let halfSum=v+l;
  let halfLen=dot(halfSum,halfSum);
  let halfway=halfSum*inverseSqrt(max(1e-8,halfLen));
  let nh=clamp(dot(n,halfway),0.,1.);
  let facing=smoothstep(0.,.09,nv);
  let direct=facing*smoothstep(0.,.07,nl)*smoothstep(1e-8,1e-5,halfLen);

  // Thin film. Air/water normal reflectance ~0.0204, GGX with correlated
  // masking for direct light. Compress the peak before additive accumulation.
  let edge=.0204+.9796*pow(1.-nv,5.);
  let fresnel=.0204+.9796*pow(1.-clamp(dot(halfway,v),0.,1.),5.);
  let aa=.0324;
  let d=1.-(1.-aa)*nh*nh;
  let masking=nl*sqrt(aa+(1.-aa)*nv*nv)+nv*sqrt(aa+(1.-aa)*nl*nl);
  let film=nl*fresnel*aa/(6.2831853*d*d*max(1e-5,masking));
  let gloss=direct*(3.*film)/(1.+3.*film);

  // Supported strictly inside each cell. The tilted grids avoid rows on flat faces.
  let small=vec3f(rest.x+.21*rest.z,rest.y+.18*rest.x-.31*rest.z,rest.z-.23*rest.x+.19*rest.y)/37.+vec3f(.22,.47,.69);
  let si=vec3u(vec3i(floor(small)));
  let seed=(si.x*73856093u)^(si.y*19349663u)^(si.z*83492791u);
  let center=.34+.32*vec3f(h(seed,61u),h(seed,62u),h(seed,63u));
  let offset=(fract(small)-center)/(.19+.12*h(seed,64u));
  let fixedDist=dot(offset,offset);

${paths}

  // A rounded bead can reflect the lamp away from the flat mirror direction.
  // Use only scalars for the cap angle: rest-space offsets are not world normals.
  let r2=clamp(min(fixedDist,movingDist),0.,1.);
  let bead=1.-smoothstep(.59,1.,r2);
  let cap=nh*sqrt(1.-.78*r2)+sqrt(max(0.,(1.-nh*nh)*.78*r2));
  let sparkle=pow(clamp(cap,0.,1.),48.);
  let beadLight=bead*(facing*(.045+.15*r2)+direct*(.13+.63*sparkle));
  let reflection=vec3f(.32,.44,.60)*(facing*edge+.095*facing*tail)+
                 vec3f(.91,.97,1.)*(gloss*(1.-.60*bead)+beadLight);
  // Increase local contrast without changing any bead's path or lifetime.
  if(detail){
    let accent=vec3f(.79,.95,1.)*(2.85*beadLight+.45*tail*facing+.9*gloss);
    return vec4f(wet*(reflection+accent),1.-wet*(.31+.16*tail+.16*bead));
  }
  let loss=.13+.12*tail+.18*bead;
  return vec4f(wet*reflection,1.-wet*loss);
}
`
}
export const wetSurfaceWGSL=wetSurfaceProgram()
