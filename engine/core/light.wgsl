// light.wgsl: the page. Behind: the ground. Then the points, as light (they add up), as ink (they darken the paper) or solid (they cover). Then the marks, then the pictures that lie on top
// Row 26: tone, glow of the colour, glow of the white, exposure · 27: main colour · 25: second colour · 18: ink · 14: ground A→B, light, ink, solid · 96 and 104: the two grounds · 112-115: pictures on top (how much, which, blend)
struct Fogli{a:array<vec4f,NR>,b:array<vec4f,NR>};
@group(0) @binding(0) var<uniform> u:Fogli; @group(0) @binding(1) var<storage,read_write> acc:array<u32>; @group(0) @binding(2) var<storage,read_write> A:array<vec4f>; @group(0) @binding(3) var<storage,read_write> B:array<vec4f>; @group(0) @binding(4) var<storage,read_write> out:array<u32>; @group(0) @binding(5) var spr:texture_2d<f32>; @group(0) @binding(6) var pics:texture_2d_array<f32>;
const w=(W+3u)/4u;const h=(H+3u)/4u;
fn p(i:u32)->vec4f{return u.b[i];}
@compute @workgroup_size(8,8) fn giu(@builtin(global_invocation_id) g:vec3u){if(g.x>=w||g.y>=h){return;}var s=vec4f(0);for(var y=0u;y<4u;y++){for(var x=0u;x<4u;x++){let X=min(W-1u,g.x*4u+x);let Y=min(H-1u,g.y*4u+y);let k=(Y*W+X)*CH;var m=0.0;if(SEGNI&&p(14).y>0){let q=textureLoad(spr,vec2u(X,Y),0).rgb;m=min(3.0,max(q.r,max(q.g,q.b)));}s+=vec4f(min(vec3f(3),vec3f(f32(acc[k]),f32(acc[k+1u]),f32(acc[k+2u]))/2048),m);}}A[g.y*w+g.x]=s/16;}
fn gau(i:i32)->f32{let x=f32(i);return exp(-x*x/60)+.35*exp(-x*x/9);}
@compute @workgroup_size(8,8) fn oriz(@builtin(global_invocation_id) g:vec3u){if(g.x>=w||g.y>=h){return;}var s=vec4f(0);var n=0.0;for(var i=-16;i<17;i++){let x=clamp(i32(g.x)+i,0,i32(w)-1);let k=gau(i);s+=A[g.y*w+u32(x)]*k;n+=k;}B[g.y*w+g.x]=s/n;}
@compute @workgroup_size(8,8) fn vert(@builtin(global_invocation_id) g:vec3u){if(g.x>=w||g.y>=h){return;}var s=vec4f(0);var n=0.0;for(var i=-16;i<17;i++){let y=clamp(i32(g.y)+i,0,i32(h)-1);let k=gau(i);s+=B[u32(y)*w+g.x]*k;n+=k;}A[g.y*w+g.x]=s/n;}
fn al(p:vec2f)->vec4f{let q=clamp(p/4-.5,vec2f(0),vec2f(f32(w)-1.01,f32(h)-1.01));let i=vec2u(q);let f=fract(q);let k=i.y*w+i.x;return mix(mix(A[k],A[k+1u],f.x),mix(A[k+w],A[k+w+1u],f.x),f.y);}
fn ha(x:u32,y:u32)->f32{var a=(x*374761393u)^(y*668265263u);a=(a^(a>>13u))*3266489917u;return f32(a^(a>>16u))/4294967296.0;}
fn tinta(r:f32,c:vec3f)->vec3f{let caldo=max(0.0,r-1.1);return min(vec3f(1),(1-exp(-r*1.35))*c+(vec3f(1)-c)*.5*(1-exp(-caldo*.4)));}
// ---- the ground
fn bh(q:vec2f)->f32{return ha(u32(i32(floor(q.x))+1000000),u32(i32(floor(q.y))+1000000));}
fn bn(q:vec2f)->f32{let i=floor(q);var f=q-i;f=f*f*(3-2*f);return mix(mix(bh(i),bh(i+vec2f(1,0)),f.x),mix(bh(i+vec2f(0,1)),bh(i+vec2f(1,1)),f.x),f.y);}
fn c(P:u32,k:i32)->vec3f{return u.b[P+3u+u32(k)].rgb;}
const PX=1.5/min(MX,MY); // width of a pixel in the units of q
fn sfondo(P:u32,g:vec2f)->vec3f{let k=p(P);let q=vec2f(g.x-MX,MY-g.y)/min(MX,MY);if(k.x<.5){return c(P,0);}if(k.x<1.5){let a=k.y*.0174533;let e=vec2f(sin(a),cos(a));let l=abs(e.x)*MX+abs(e.y)*MY;let s=clamp(.5-dot(vec2f(g.x-MX,MY-g.y),e)/(2*l),0,1)*(k.z-1);let i=i32(min(s,k.z-1.001));return mix(c(P,i),c(P,min(3,i+1)),smoothstep(0.0,1.0,s-f32(i)));}
 if(k.x<2.5){let t=textureLoad(pics,vec2i(g),i32(k.w)-1,0);return mix(c(P,0),t.rgb,t.a*(1-k.y));}return terra(i32(k.x),q,P,p(0).x);}
fn copre(x:f32,e:f32)->f32{return 1-exp(-x*1.6*e);}
fn sopra(a:vec3f,b:vec3f,m:f32)->vec3f{if(m<.5){return b;}if(m<1.5){return vec3f(1)-(vec3f(1)-a)*(vec3f(1)-b);}return a*b;}
@compute @workgroup_size(8,8) fn fine(@builtin(global_invocation_id) g:vec3u){if(g.x>=W||g.y>=H){return;}let i=g.y*W+g.x;let e=vec3f(f32(acc[i*CH]),f32(acc[i*CH+1u]),f32(acc[i*CH+2u]))/2048;let q=p(26);let a=al(vec2f(g.xy)+.5);let A1=p(27).rgb;let A2=p(25).rgb;let INK=p(18).rgb;let me=p(14);let xy=vec2f(g.xy)+.5;
 var bg=sfondo(96u,xy);if(me.x>0){bg=mix(bg,sfondo(104u,xy),me.x);}bg=clamp(bg,vec3f(0),vec3f(1));if(p(15).w>.5&&me.y>0){let d=select(p(12).xyz-p(2).xyz,p(30).xyz-p(29).xyz,p(1).z>1.5);let z=dot(d,p(5).xyz);if(z>14){let s=p(2).w/z;let ce=vec2f(MX+dot(d,p(3).xyz)*s,MY-dot(d,p(4).xyz)*s);let r=p(15).w*s*2.5;bg*=mix(1.0,smoothstep(.96,1.05,length(xy-ce)/r),me.y);}} // nothing shines through a black hole
 var ow=vec3f(0);var cv=0.0;if(COLOR){ow=vec3f(f32(acc[i*CH+3u]),f32(acc[i*CH+4u]),f32(acc[i*CH+5u]))/2048;cv=f32(acc[i*CH+6u])/2048;}var S=vec4f(0);if(SEGNI){S=textureLoad(spr,g.xy,0);}
 var o=vec3f(0);
 if(me.y>0){let bi=mix(min(1.0,e.x*q.w),1-exp(-e.x*1.25*q.w),q.x);let r=e.y+a.y*q.y;let k=e.z+a.z*q.y;let forte=1-exp(-(r+k)*1.35);
  var l=vec3f(1)-(vec3f(1)-vec3f(bi*(1-.30*forte)))*(vec3f(1)-tinta(r,A1))*(vec3f(1)-tinta(k,A2))+vec3f(a.x*q.z)*(vec3f(.4)+.6*A1)+a.w*q.y*.5*(vec3f(.25)+.75*A1);if(COLOR){
    var reflected=ow*q.w;
    let roll=p(1).y;
    if(roll>0.){
      // Compress the peak before channel saturation. One scale for all
      // three components avoids making bright coloured metal turn white.
      let peak=max(reflected.r,max(reflected.g,reflected.b));
      if(peak>.38){
        let excess=peak-.38;
        let mapped=.38+.62*excess/(.62+excess);
        reflected=mix(min(reflected,vec3f(1)),reflected*(mapped/peak),roll);
      }
    }
    l=vec3f(1)-(vec3f(1)-min(l,vec3f(1)))*(vec3f(1)-min(reflected,vec3f(1)));
  }l=l/max(1.0,max(l.r,max(l.g,l.b)));
  if(SEGNI){
    let shoulder=p(1).x;
    let legacy=vec3f(1)-(vec3f(1)-l)*(vec3f(1)-min(S.rgb,vec3f(1)));
    if(shoulder>0){
      // Keep HDR from overlapping glyphs until after compositing. One scale
      // for all channels retains the tint. Unit slope at the shoulder.
      let hdr=l+(vec3f(1)-l)*min(S.rgb,vec3f(65504));
      let peak=max(hdr.r,max(hdr.g,hdr.b));
      let excess=max(0.0,peak-.38);
      let mapped=peak-excess+.62*excess/(.62+excess);
      l=mix(legacy,hdr*(mapped/max(peak,1e-6)),shoulder);
    }else{l=legacy;}
  }
  // Lock dithering to the screen for a calibrated mask. A neutral pose can now close a loop exactly.
  let grainFrame=select(u32(p(0).x*30),0u,p(0).z>.5);
  l+=(ha(g.x+W*grainFrame,g.y)-.5)/255*1.5*min(1.0,q.y*4)*step(.0005,a.x+a.y+a.z+a.w);o+=me.y*(vec3f(1)-(vec3f(1)-l)*(vec3f(1)-bg));}
 if(me.z>0){var l=mix(bg,INK,copre(e.x,q.w));l=mix(l,A1,copre(e.y,q.w));l=mix(l,A2,copre(e.z,q.w));l=max(vec3f(0),l-max(vec3f(0),vec3f(cv)-ow));if(SEGNI){l=l*(1-min(1.0,S.a))+S.rgb;}o+=me.z*l;}
 if(me.w>0){let k=e*q.w;let s=k.x+k.y+k.z+cv;var l=bg;if(s>.0004){l=mix(bg,(INK*k.x+A1*k.y+A2*k.z+ow)/s,min(1.0,s));}if(SEGNI){l=l*(1-min(1.0,S.a))+S.rgb;}o+=me.w*l;}
 // @finish-pass
 for(var n=112u;n<116u;n++){let v=p(n);if(v.x>0){let t=textureLoad(pics,vec2i(g.xy),i32(v.y)-1,0);o=mix(o,sopra(o,t.rgb,v.z),t.a*v.x);}}
 out[i]=pack4x8unorm(vec4f(clamp(o,vec3f(0),vec3f(1)),1));}
