// Coordinates for rlPartAt are actual raster pixels. The role code travels with
// the clean source UV, before gesture, projection or any lighting pass.
export const partMotionWGSL=`
fn rlPart(i:u32)->u32 {
  if(i>=W*H){return 0u;}
  return bitcast<u32>(G[i].y)>>24u;
}
fn rlPartAt(pixel:vec2f)->u32 {
  let xy=vec2i(floor(pixel));
  if(any(xy<vec2i(0)) || xy.x>=i32(W) || xy.y>=i32(H)){return 0u;}
  return rlPart(u32(xy.y)*W+u32(xy.x));
}
// Bend about the root. Travel time delays the free end. Acceleration lag
// comes from the rig's damped oscillator, independent of render order.
fn rlStrandFlow(pos:vec2f, root:vec2f, tip:vec2f, secs:f32,
                wind:f32, lag:f32, stiffness:f32, delay:f32)->vec2f {
  let axis=tip-root;
  let len2=max(1.,dot(axis,axis));
  let u=clamp(dot(pos-root,axis)/len2,0.,1.);
  let phase=secs*2.35-u*delay+dot(root,vec2f(.012,.009));
  let force=wind*(.62*sin(phase)+.28*sin(phase*1.67+.4)+.24)+lag;
  let theta=clamp(force/max(.15,stiffness),-.35,.35)*u*u;
  let c=cos(theta);let s=sin(theta);let r=pos-root;
  return vec2f((c-1.)*r.x-s*r.y,s*r.x+(c-1.)*r.y);
}
`

// Compile checked numbers only. Coordinates of control pairs are in the artwork.
// Material labels, descriptions, prompts and other free text stay on the CPU.
export function compileMotion(map,W,H){
 if(!map)return 'fn rlWindUV(pointUV:vec2f,secs:f32,wind:f32,lag:f32)->vec2f{return pointUV;}\n'
 const [w,h]=map.size,scale=Math.max(W/w,H/h)
 const number=(n,min,max)=>{
   if(!Number.isFinite(n)||n<min||n>max)throw Error('partMap: invalid strand parameter')
   return n.toFixed(5)
 }
 const xy=v=>{
   if(!Array.isArray(v)||v.length!==2)throw Error('partMap: expected a guide point')
   return 'vec2f('+number(v[0],0,w)+','+number(v[1],0,h)+')'
 }
 let cases='',count=0
 for(const m of map.materials){
   const f=m.physics
   if(f?.type!=='strands')continue
   if(!Number.isInteger(m.id)||m.id<1||m.id>63||!Array.isArray(f.guides)||!f.guides.length)throw Error('partMap: strands need a foreground id and guides')
   const flex=number(f.amplitude,0,.35),lag=number(f.inertia,0,1),k=number(f.stiffness,.15,20),delay=number(f.delay,0,8)
   cases+='case '+m.id+'u:{\n'
   for(const g of f.guides){
     if(++count>40)throw Error('partMap: at most 40 strand guides')
     const r=xy(g.root),t=xy(g.tip),radius=number(g.radius,1,4096)
     if(r===t)throw Error('partMap: zero-length guide')
     cases+=`{let axis=${t}-${r}; let rel=pt-${r};
       let dist=(rel-axis*clamp(dot(rel,axis)/max(1.,dot(axis,axis)),0.,1.))/${radius};
       let wgt=exp(-dot(dist,dist));weights+=wgt;
       motion+=wgt*rlStrandFlow(pt,${r},${t},secs,wind*${flex},lag*${lag},${k},${delay});}\n`
   }
   cases+='}\n'
 }
 return partMotionWGSL+`
 fn rlWindUV(pointUV:vec2f,secs:f32,wind:f32,lag:f32)->vec2f{
   let id=rlPartAt(pointUV);
   let scaleUV=${scale.toFixed(9)};
   let pt=(pointUV-vec2f(${((W-w*scale)/2).toFixed(5)},${((H-h*scale)/2).toFixed(5)}))/scaleUV;
   var weights=.0;var motion=vec2f(0.);
   switch id{${cases}default:{return pointUV;}}
   var d=motion*(scaleUV/max(.14,weights));
   // Clamp the inverse sample to the same material. Protect the full bilinear footprint.
   for(var k=0;k<5;k++){
    let fromUV=pointUV-d;
    let baseUV=floor(fromUV);
    if(rlPartAt(baseUV)==id && rlPartAt(baseUV+vec2f(1,0))==id &&
       rlPartAt(baseUV+vec2f(0,1))==id && rlPartAt(baseUV+vec2f(1,1))==id){return fromUV;}
    d*=.5;
   }
   return pointUV;
 }
 `
}
