// Five vec4 rows precede the height field. Use the rain layer's address
// from u.b, never a floating-point blend of two buffer offsets.
export const reliefWGSL=`
fn rv_relief_sample(base:u32,xz:vec2f)->vec4f{
  let grid=C[base];
  let uv=xz/grid.yz+vec2f(.5);
  if(any(uv<vec2f(0.)) || any(uv>=vec2f(1.))){
    return vec4f(C[base+1u].x,0.,0.,0.);
  }
  let cell=vec2u(floor(uv*grid.x));
  return C[base+5u+cell.x+cell.y*u32(grid.x)];
}

// Undo buildRelief's projection onto the cell centre. The same slope
// limiter flattens near-vertical faces, without blending across edges.
fn rv_relief_face(base:u32,xz:vec2f)->vec4f{
  let q=rv_relief_sample(base,xz);
  if(all(q.yzw==vec3f(0.))){return q;}
  let grid=C[base];
  let uv=xz/grid.yz+vec2f(.5);
  let offset=(fract(uv*grid.x)-vec2f(.5))*(grid.yz/grid.x);
  let y=q.x-dot(q.yw,offset)*(q.z/max(.25,q.z*q.z));
  let bounds=C[base+1u];
  if(y<=bounds.x){return vec4f(bounds.x,0.,0.,0.);}
  return vec4f(min(y,bounds.y),q.yzw);
}

// P is the rain layer, even when called from the model layer. Keep the
// optical mask independent of the animated rain intensity and clock.
fn rv_relief_coat(P:u32,rest:vec3f)->f32{
  if(u.b[P].w<=0.){return 1.;}
  let base=u32(u.b[P].z);
  let bounds=C[base+1u];
  if(bounds.z<=0.){return 1.;}
  let source=vec4f(rest,1.);
  let world=vec3f(dot(C[base+2u],source),dot(C[base+3u],source),dot(C[base+4u],source));
  let surface=rv_relief_face(base,world.xz);
  if(all(surface.yzw==vec3f(0.)) || world.y<=bounds.x || world.y>bounds.y){return 0.;}
  // Match rain_roof for a vertical path. The roof wins at equal height.
  let roofY=$roofY;
  let halfSize=clamp(vec2f($roofRadius,$roofDepth),vec2f(0.),vec2f(4500.));
  if(halfSize.x>0. && roofY>=surface.x && roofY<=bounds.y){
    let d=world.xz-vec2f($roofX,$roofZ);
    if(select(dot(d,d)<=halfSize.x*halfSize.x,all(abs(d)<=halfSize),halfSize.y>0.)){return 0.;}
  }
  let tolerance=C[base].w;
  return 1.-smoothstep(.5*tolerance,tolerance,abs(world.y-surface.x));
}
`

// Ground and roof candidates have already been evaluated. Raising the
// contact advances its time but does not resample the stream or the event.
export const contactRelief=`  let hasRelief=u.b[P].w>0.;
  let reliefBase=u32(u.b[P].z);
  var faceNormal=vec3f(0.);
  if(hasRelief){
    let q=rv_relief_face(reliefBase,hit);
    if(q.x>ground && any(q.yzw!=vec3f(0.))){
      let fall=max(0.,floorHeight+height-q.x);
      let endSpeed=sqrt(speed*speed+2.*gravity*fall);
      age+=2.*(q.x-ground)/(impactSpeed+endSpeed);
      if(age>=wet){return o;}
      ground=q.x;
      impactSpeed=endSpeed;
      flight=2.*fall/(speed+endSpeed);
      faceNormal=q.yzw;
    }
  }
`

// No floor ring on the body. Project the radial jet onto the tangent
// plane and add a restitution impulse along the measured face normal.
export const responseRelief=`    if(any(faceNormal!=vec3f(0.))){
      let impact=vec3f(hit.x,ground,hit.y);
      let flash=.19*exp(-age*65.);
      if(spray){
        let jet=rainEvent^(min(7u,u32(h(i,861u)*8.))*2246822519u);
        let phi=2.*PI*h(jet,862u);
        let radial=vec3f(cos(phi),0.,sin(phi));
        let tangent=radial-faceNormal*dot(radial,faceNormal);
        let normalSpeed=min(185.,impactSpeed*faceNormal.y*(.076+.067*h(jet,863u)));
        let velocity=normalSpeed*(faceNormal+tangent*(.28+.47*h(jet,864u)));
        // Fade before crossing either the local plane or the original
        // elevation. A vertical face offers no normal impulse.
        let riseSpeed=min(velocity.y,normalSpeed/max(1e-6,faceNormal.y));
        let life=min(.16,2.*riseSpeed/gravity);
        let t=max(0.,age-lag);
        if(t>=life){return o;}
        o.p=impact+t*velocity-vec3f(0.,.5*gravity*t*t,0.);
        if(o.p.y<rv_relief_face(reliefBase,o.p.xz).x){return o;}
        let fade=sm((life-t)/(.42*life));
        o.w=light*fade*(flash+.23*(1.-.52*tail));
      }else{
        // A small wet glint follows the local plane. Keep its radius
        // bounded by the map resolution and stop at holes or steps.
        let grid=C[reliefBase];
        let radius=min(7.,.55*min(grid.y,grid.z)/grid.x);
        let phi=2.*PI*h(i,865u);
        let radial=vec3f(cos(phi),0.,sin(phi));
        let tangent=radial-faceNormal*dot(radial,faceNormal);
        let bead=impact+tangent*(radius*sqrt(h(i,866u))*sm(14.*age));
        let q=rv_relief_face(reliefBase,bead.xz);
        if(all(q.yzw==vec3f(0.)) || abs(q.x-bead.y)>grid.w){return o;}
        o.p=vec3f(bead.x,max(q.x,bead.y)+.4,bead.z);
        o.w=light*(flash+.042*sm((wet-age)/wet));
      }
      o.r=o.w*.65;
      o.k=o.w*.42;
      return o;
    }
`

// A floor ripple, neighbouring jet or the width of a falling streak can
// extend into another cell. Clip those samples against that cell too.
export const guardRelief=`  if(hasRelief && o.p.y<rv_relief_face(reliefBase,o.p.xz).x){
    o.w=0.;o.r=0.;o.k=0.;
  }
`
