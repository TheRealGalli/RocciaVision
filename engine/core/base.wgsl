// base.wgsl: where every point is. One point for every pixel: none is born, none dies. gpu.js puts the constants before this file, the worlds come after it
struct Fogli{a:array<vec4f,NR>,b:array<vec4f,NR>};
@group(0) @binding(0) var<uniform> u:Fogli; @group(0) @binding(1) var<storage,read> G:array<vec4f>; @group(0) @binding(2) var<storage,read> C:array<vec4f>; @group(0) @binding(3) var<storage,read> S:array<f32>; @group(0) @binding(4) var<storage,read> T:array<u32>; @group(0) @binding(5) var<storage,read_write> acc:array<atomic<u32>>; @group(0) @binding(6) var segni:texture_2d<f32>; @group(0) @binding(7) var mask:texture_2d_array<f32>; @group(0) @binding(8) var pics:texture_2d_array<f32>; @group(0) @binding(9) var<storage,read_write> M:array<vec4f>;
const PI=3.14159265;const NB=48;
var<private> hh:f32; var<private> tt:f32; var<private> own:vec3f; var<private> cop:f32=0; var<private> peso:f32=1; var<private> cella:bool=false; var<private> ev:f32=0; // cella: this point stands for a whole cell · ev: how far it has gone from the leaving act to the arriving one
struct R{p:vec3f,w:f32,r:f32,k:f32,o:f32,c:vec3f,h:f32}; // place in the world, white, main colour, second colour, how much of its own colour · c: that colour, h=1 when a world has written it (otherwise it is the one in the photograph)
fn p(i:u32)->vec4f{return mix(u.a[i],u.b[i],hh);} // sheet of the director
fn sm(x:f32)->f32{let t=clamp(x,0,1);return t*t*(3-2*t);}
fn h(i:u32,k:u32)->f32{var a=(i*374761393u)^(k*668265263u);a=(a^(a>>15u))*2246822519u;a=(a^(a>>13u))*3266489917u;return f32(a^(a>>16u))/4294967296.0;}
fn h2(x:i32,y:i32)->f32{return h(u32(x+90000)*73856093u,u32(y+90000));}
fn h3(x:i32,y:i32,z:i32)->f32{return h((u32(x+90000)*73856093u)^(u32(z+90000)*19349663u),u32(y+90000));}
fn no(x:f32,y:f32)->f32{let i=floor(x);let j=floor(y);var a=x-i;var b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);let X=i32(i);let Y=i32(j);return mix(mix(h2(X,Y),h2(X+1,Y),a),mix(h2(X,Y+1),h2(X+1,Y+1),a),b);}
fn fb(x:f32,y:f32)->f32{return .55*no(x,y)+.29*no(x*2.1+7,y*2.1+3)+.16*no(x*4.3+1,y*4.3+9);}
// noise in space with its slope: xyz slope, w value 0-1
fn nd(q:vec3f)->vec4f{let i=vec3i(floor(q));let f=fract(q);let a=f*f*f*(f*(f*6-15)+10);let d=30*f*f*(f*(f-2)+1);let k000=h3(i.x,i.y,i.z);let k100=h3(i.x+1,i.y,i.z);let k010=h3(i.x,i.y+1,i.z);let k110=h3(i.x+1,i.y+1,i.z);let k001=h3(i.x,i.y,i.z+1);let k101=h3(i.x+1,i.y,i.z+1);let k011=h3(i.x,i.y+1,i.z+1);let k111=h3(i.x+1,i.y+1,i.z+1);
 let b=k100-k000;let c=k010-k000;let e=k001-k000;let g=k000-k100-k010+k110;let m=k000-k010-k001+k011;let n=k000-k100-k001+k101;let o=-k000+k100+k010-k110+k001-k101-k011+k111;
 return vec4f(d*vec3f(b+g*a.y+n*a.z+o*a.y*a.z,c+m*a.z+g*a.x+o*a.z*a.x,e+n*a.x+m*a.y+o*a.x*a.y),k000+b*a.x+c*a.y+e*a.z+g*a.x*a.y+m*a.y*a.z+n*a.z*a.x+o*a.x*a.y*a.z);}
fn fb3(q:vec3f)->f32{return .55*nd(q).w+.29*nd(q*2.1+7).w+.16*nd(q*4.3+3).w;}
// corrente: a flow without sources, it drags points like smoke or water. scala = 1/size of the eddies, forza in world units, passi 1-4
fn corrente(q0:vec3f,scala:f32,forza:f32,t:f32,passi:i32)->vec3f{var q=q0;for(var k=0;k<passi;k++){let s=q*scala;let a=nd(s+vec3f(0,t,0));let b=nd(s*1.07+vec3f(31.4,-t*.8,11.7));q+=cross(a.xyz,b.xyz)*forza/f32(passi);}return q;}
fn giroT(a:f32,n:i32)->f32{return select(a,a-floor(a/f32(n))*f32(n),LIVE&&a>=0);} // live: the last minutes go round
fn voce(t:f32,q:f32)->f32{let a=giroT(t*60,NT-2);if(a<0||a>f32(NT-2)){return 0;}let i=i32(a);let b=clamp(q,0,.999)*f32(NB-1);let j=i32(b);let k=i*NB+j;return mix(mix(S[k],S[k+1],fract(b)),mix(S[k+NB],S[k+NB+1],fract(b)),fract(a));}
fn env(t:f32)->f32{let a=giroT(t*240,(NT-2)*4);if(a<0||a>f32(NT*4-2)){return 0;}let i=NT*NB+i32(a);return mix(S[i],S[i+1],fract(a));}
// the song: 0 kick, 1 bass, 2 harmony, 3 effects, 4 snare. Read it at t-distance/speed and it becomes a wave. voce(t,band 0-1) is the spectrum of the voice, env(t) its loudness
fn musica(t:f32,traccia:i32)->f32{let a=giroT(t*60,NT-2);if(a<0||a>f32(NT-2)){return 0;}let i=NT*(NB+4+traccia)+i32(a);return mix(S[i],S[i+1],fract(a));}
fn gauss(i:u32,k:u32)->f32{return (h(i,k)+h(i,k+1u)+h(i,k+2u)-1.5)*1.15;}
fn sfera(i:u32,k:u32)->vec3f{let a=h(i,k)*2*PI;let z=h(i,k+1u)*2-1;let s=sqrt(1-z*z);return vec3f(s*cos(a),s*sin(a),z);}
fn ruota(v:vec3f,k:vec3f,a:f32)->vec3f{let c=cos(a);let s=sin(a);return v*c+cross(k,v)*s+k*dot(k,v)*(1-c);}
fn unisci(a:R,b:R,q:f32)->R{var o:R;o.p=mix(a.p,b.p,q);o.w=mix(a.w,b.w,q);o.r=mix(a.r,b.r,q);o.k=mix(a.k,b.k,q);o.o=mix(a.o,b.o,q);let n=a.o*(1-q);let m=b.o*q;o.c=(a.c*n+b.c*m)/max(1e-6,n+m);o.h=mix(a.h,b.h,q);return o;}
// pixel i of a picture: 0 = the photograph, 1.. = the pictures of this video. Straight alpha. For a mark: the mean of its cell
fn immagine(i:u32,l:f32)->vec4f{let c=vec2i(i32(i%W),i32(i/W));if(!cella){if(l<.5){return vec4f(unpack4x8unorm(bitcast<u32>(G[i].y)).rgb,1);}return textureLoad(pics,c,i32(l)-1,0);}
 var s=vec4f(0);for(var y=0;y<4;y++){for(var x=0;x<4;x++){let q=clamp(c+vec2i((vec2f(f32(x),f32(y))+.5)/4*vec2f(f32(CW),f32(CR))-vec2f(f32(CW),f32(CR))*.5),vec2i(0),vec2i(i32(W)-1,i32(H)-1));var v:vec4f;if(l<.5){v=vec4f(unpack4x8unorm(bitcast<u32>(G[u32(q.y)*W+u32(q.x)].y)).rgb,1);}else{v=textureLoad(pics,q,i32(l)-1,0);}s+=vec4f(v.rgb*v.a,v.a);}}return vec4f(s.rgb/max(s.a,1e-4),s.a/16);}
// The depth prepass replays exactly the same projected samples, including
// the shutter. A very weak edge cannot hide a full point behind it.
var<private> rvWriteDepth:bool=false;
var<private> rvEyeDepth:f32=0.;
// The depth prepass and light pass both use the same geometric footprint.
fn metti(x:i32,y:i32,inputLight:vec3f){if(x<0||y<0||x>=i32(W)||y>=i32(H)){return;}let pixel=u32(y*i32(W)+x);let k=pixel*CH;
 var o=inputLight;
 var contribution=peso;
 if(RV_Z_ENABLED && rvEyeDepth>=14.){
   let offset=NP*CH+pixel;
   if(rvWriteDepth){
     if(peso>0. && peso>=RV_Z.z){
       // All accepted depths are positive, so bit order is monotone.
       atomicMax(&acc[offset],~bitcast<u32>(rvEyeDepth));
     }
     return;
   }
   let nearest=atomicLoad(&acc[offset]);
   if(nearest!=0u){
      let dz=rvEyeDepth-bitcast<f32>(~nearest);
      let gain=1.-RV_Z.x*smoothstep(RV_Z.y,2.*RV_Z.y,dz);
      o*=gain;
      contribution*=gain;
   }
 }
 if(o.x>0){atomicAdd(&acc[k],u32(o.x*2048+.5));}if(o.y>0){atomicAdd(&acc[k+1u],u32(o.y*2048+.5));}if(o.z>0){atomicAdd(&acc[k+2u],u32(o.z*2048+.5));}
 if(COLOR&&own.x+own.y+own.z>0){let v=own*contribution;atomicAdd(&acc[k+3u],u32(v.x*2048+.5));atomicAdd(&acc[k+4u],u32(v.y*2048+.5));atomicAdd(&acc[k+5u],u32(v.z*2048+.5));}
 if(COLOR&&cop>0){atomicAdd(&acc[k+6u],u32(cop*contribution*2048+.5));}}
// Centred quadratic B-spline, unit mass, exact first moment and variance
// 1/4 per axis before quantization. Deposit consecutive differences of the
// rounded prefix so even a fractional last tap cannot invent extra light.
fn rv_weights(d:f32,m:f32)->vec3f {
 let lo=.5-d;let hi=.5+d;
 let tent=vec3f(max(0.,-d),1.-abs(d),max(0.,d));
 return mix(tent,vec3f(.5*lo*lo,.75-d*d,.5*hi*hi),m);
}
fn rv_spread(x:f32,y:f32,light:vec3f,m:f32) {
 let c=floor(vec2f(x,y)+.5);
 let X=rv_weights(x-c.x,m);let Y=rv_weights(y-c.y,m);
 let total=max(vec3f(0.),light)*2048.;
 let pigment=vec4f(max(vec3f(0.),own),max(0.,cop))*2048.;
 let endX=select(1u,2u,X.z>0.);let endY=select(1u,2u,Y.z>0.);
 var prefix=0.;
 var last=vec3f(0.);
 var tint=vec4f(0.);
 for(var j=0u;j<3u;j++){
   for(var k=0u;k<3u;k++){
     peso=X[k]*Y[j];
     prefix=select(min(1.,prefix+peso),1.,j==endY&&k==endX);
     let flux=floor(total*prefix+.5);
     let part=floor(pigment*prefix+.5);
     let footprint=peso;
     if(peso>0.){
       if(COLOR){
         // Colour already includes the footprint. Only depth needs its raw weight.
         if(!rvWriteDepth){peso=1.;}
         let v=mix(pigment*(X[k]*Y[j]),part-tint,m)/2048.;
         own=v.rgb;cop=v.w;
       }
       metti(i32(c.x)+i32(k)-1,i32(c.y)+i32(j)-1,mix(total*footprint,flux-last,m)/2048.);
     }
     last=flux;tint=part;
   }
 }
}
struct V{ok:bool,x:f32,y:f32,s:f32,z:f32,o:R};
// Macro cuts can store a second frame in otherwise idle incoming
// and travel rows. World generation continues to see the absolute sheet.
fn rvRelativeProjection()->bool{return u.b[1].z>1.5;}
fn rvProjectionCamera()->vec4f{if(rvRelativeProjection()){return p(29);}return p(2);}
fn rvProjectionOffset(P:u32)->vec3f{if(rvRelativeProjection()){return p(P+32u).xyz;}return p(P+2u).xyz;}
// a point as the camera sees it
fn vedi(i:u32)->V{let cam=rvProjectionCamera();let ti=p(23);let scrive=ti.x>0&&G[i].w>0;var o=scena(i);var v:V;
 // gravity bends light: point lens, two images. Row 15: strength, -, -, radius (0 = off); centre row 12
 let L=p(15);if(L.w>.5&&!scrive){let centre=select(p(12).xyz,p(30).xyz,rvRelativeProjection());let hc=centre-cam.xyz;let DL=length(hc);let n=hc/DL;let vc=o.p-cam.xyz;let zS=dot(vc,n);let pe=vc-n*zS;if(zS>DL){let be=pe*(DL/zS);let bl=max(length(be),.01);let RE=2.0*L.w*(zS-DL)*DL/zS*L.x;let se=h(i,70u)<.22*smoothstep(0.0,40.0,L.w*L.x);let ra=sqrt(bl*bl+4*RE);let b=select((bl+ra)*.5,(bl-ra)*.5,se);if(abs(b)<2.6*L.w){return v;}o.p=cam.xyz+n*DL+be/bl*b;if(se){o.w*=.9;o.r*=.9;o.k*=.9;o.o*=.9;}}else if(length(o.p-centre)<L.w*1.2){return v;}}
 let d=o.p-cam.xyz;let z=dot(d,p(5).xyz);var sx=-9999.0;var sy=-9999.0;var s=0.0;if(z>=14){s=cam.w/z;sx=MX+dot(d,p(3).xyz)*s;sy=MY-dot(d,p(4).xyz)*s;let co=p(3).w*abs(1/z-1/p(4).w)*cam.w;let a=h(i,4u)*2*PI;let r=sqrt(h(i,5u))*min(co,30.0);sx+=cos(a)*r+(h(i,6u)-.5)*p(5).w;sy+=sin(a)*r+(h(i,7u)-.5)*p(5).w;}else if(!scrive){return v;}
 // Optional aerial perspective around the focus plane. Row 13.zw is shared by pixels and glyphs.
 let optics=p(13).zw;
 if(!scrive && (optics.x>0. || optics.y!=0.)){
  let rangeZ=(z-p(4).w)*.001;
  let trZ=exp(-max(0.,rangeZ)*optics.x);
  let splitZ=optics.y*clamp(rangeZ*2.,-1.,1.);
  let shiftZ=abs(splitZ)*.62*o.w;
  o.w=(o.w-shiftZ)*trZ;
  o.r=(o.r+select(0.,shiftZ,splitZ>0.))*trZ;
  o.k=(o.k+select(shiftZ,0.,splitZ>0.))*trZ;
  o.c*=trZ*(vec3f(1.)+splitZ*vec3f(-.27,-.052,.24));
 }
 // words: some points (G.w: their number, taken from the dark parts of the picture) go to their place in the letters. Row 23: how much 0-1, centre x, centre y, scale · 24: start, number, colour, white · 22: half width, half height, dark around 0-1
 if(ti.x>0){if(scrive){let c4=u.b[24];let v=T[u32(c4.x)+(u32(G[i].w)-1u)%u32(c4.y)];let X=ti.y+(f32(v&65535u)-2048)*ti.w+(h(i,8u)-.5)*max(0.0,ti.w-1);let Y=ti.z-(f32(v>>16u)-2048)*ti.w;let e=sm(ti.x*1.8-.8*mix(h(i,9u),clamp(X/(2*MX),0,1),.45));if(sx<-60||sy<-60||sx>2*MX+60||sy>2*MY+60){let a=h(i,14u)*2*PI;sx=MX+cos(a)*MX*1.7;sy=MY+sin(a)*MY*1.6;}let gi=sin(PI*e);sx=mix(sx,X,e)+gi*(no(X*.01,Y*.02+tt*.4)-.5)*260;sy=mix(sy,Y,e)+gi*(no(X*.01+9,Y*.02-tt*.4)-.5)*260;o.w=mix(o.w,c4.w*.21,e);o.r=mix(o.r,c4.z*.21,e);o.k*=1-e;o.o*=1-e;s=0;}
  else{let q=abs(vec2f(sx,sy)-ti.yz)-p(22).xy*ti.w;let f=1-sm((max(q.x,q.y)+4)/90);let ne=1-p(22).z*f*sm(ti.x*1.4);o.w*=ne;o.r*=ne;o.k*=ne;o.o*=ne;}}
 if(sx<-40||sy<-40||sx>2*MX+40||sy>2*MY+40||(o.w<=.0003&&o.r<=.0003&&o.k<=.0003&&(!COLOR||o.o<=.0003))){return v;}
 v.ok=true;v.x=sx;v.y=sy;v.s=s;v.z=z;v.o=o;return v;}
@compute @workgroup_size(256) fn rvDepth(@builtin(global_invocation_id) id:vec3u){
 rvWriteDepth=true;rvProject(id);
}
@compute @workgroup_size(256) fn muovi(@builtin(global_invocation_id) id:vec3u){rvProject(id);}
fn rvProject(id:vec3u){let i=id.x+id.y*65536u;if(i>=NP){return;}if(RV_MARK_TIME){hh=h(i,1u);}let scrive=p(23).x>0&&G[i].w>0;if(p(6).x<=0&&p(9).x<=0&&!scrive){return;}if(!RV_MARK_TIME){hh=h(i,1u);}tt=p(0).x;let v=vedi(i);if(!v.ok){return;}
 // Title writers have no physical depth and never enter the depth prepass.
 if(RV_Z_ENABLED){
   if(scrive||v.z<14.){if(rvWriteDepth){return;}}
   else{rvEyeDepth=v.z;}
 }
 var o=v.o;let sx=v.x;let sy=v.y;let s=v.s;
 let px=mix(p(6).x,p(9).x,ev);if(px<1){let q=select(px,mix(px,1.0,sm(p(23).x*1.8-.4)),scrive);if(q<=0){return;}o.w*=q;o.r*=q;o.k*=q;o.o*=q;}
 // points near the camera become letters. Row 1.w: size (0 = never)
 let gr=p(1).w*s;if(gr>5&&h(i,10u)<.010){let H=min(gr,34.0);let Wd=H*.64;let gl=i32(h(i,11u)*93)+1;let n=i32(ceil(H));let k=min(vec3f(1.0,1.2,1.2),vec3f(o.w,o.r,o.k)*3);if(k.x+k.y+k.z<.12){return;}for(var y=0;y<n;y++){for(var x=0;x<i32(ceil(Wd));x++){let m=textureLoad(segni,vec2i(gl*32+i32((f32(x)+.5)/Wd*32),i32((f32(y)+.5)/H*48)),0).r;if(m>.3){metti(i32(sx-Wd*.5)+x,i32(sy-H*.5)+y,m*k);}}}return;}
 if(COLOR){own=o.c*o.o;cop=o.o;}let l=vec3f(o.w,o.r,o.k);
 // Retain narrow support for faint samples. Fade the footprint in as the
 // signal rises. Titles and unmodified photographic samples stay sharp.
 let peak=max(max(l.r,l.g),max(l.b,cop));
 if(RV_QUADRATIC && !scrive && (v.o.h>0. || !COLOR || v.o.o<=0.) && peak>.10){
   rv_spread(sx,sy,l,sm((peak-.10)/.11));return;
 }
 if(abs(sx-round(sx))<.03&&abs(sy-round(sy))<.03){metti(i32(round(sx)),i32(round(sy)),l);return;}
 let fx=floor(sx);let fy=floor(sy);let A=sx-fx;let B=sy-fy;let X=i32(fx);let Y=i32(fy);peso=(1-A)*(1-B);metti(X,Y,l*peso);peso=A*(1-B);metti(X+1,Y,l*peso);peso=(1-A)*B;metti(X,Y+1,l*peso);peso=A*B;metti(X+1,Y+1,l*peso);}

// ---- marks: one point for every cell of the page becomes a sign: a letter, a triangle, a drawing. Rows 6-8 (leaving act) and 9-11 (arriving):
// pixels, size, light in the size, light in the colour · turn, follow the movement, variety, change · first sign, how many, 0 by light 1 in order 2 by chance, own colour · 13: strength A, B
@compute @workgroup_size(64) fn segna(@builtin(global_invocation_id) id:vec3u){let j=id.x+id.y*65536u;if(j>=NC){return;}M[j*3u]=vec4f(0);let gy=j/GW;let gx=j%GW;let i=min(H-1u,gy*CR+CR/2u)*W+min(W-1u,gx*CW+CW/2u);cella=true;if(RV_MARK_TIME){hh=1;}tt=p(0).x;hh=1;if(p(23).x>0&&G[i].w>0){return;}let v=vedi(i);if(!v.ok){return;}let o=v.o;let P=select(6u,9u,ev>.5);let a=mix(p(6),p(9),ev);let b=mix(p(7),p(10),ev);let g=p(P+2u);if(g.y<.5){return;}
 let me=p(14);let INK=p(18).rgb;let A1=p(27).rgb;let A2=p(25).rgb;let bianco=mix(vec3f(1),INK,min(1.0,me.z+me.w));let lib=o.o*(1-min(1.0,o.h));let x=o.w+o.r+o.k+lib;let forza=mix(p(13).x,p(13).y,ev);let I1=1-exp(-x*forza);var col=(bianco*o.w+A1*o.r+A2*o.k+o.c*lib)/max(x,1e-5);let l=dot(o.c,vec3f(.299,.587,.114));let q=min(1.0,o.o*min(1.0,o.h));let paint=mix(p(8).w,p(11).w,ev);
 let lv=mix(mix(l,1-l,me.z),.72+.28*l,me.w);let val=clamp(mix(I1,lv,q),0,1);col=mix(col,mix(bianco*mix(1.0,l,me.y),min(vec3f(1),o.c*mix(1.0,1.9,me.y)),paint),q);let alfa=mix(1,mix(val,1.0,me.w*.5),a.w*(1-q))*select(1.0,min(1.0,o.o),q>.5);if(val<.012||alfa<.01){return;}
 var k=0u;let n=u32(g.y);let cam=u32(max(0.0,b.w+h(i,201u)));if(g.z<.5){k=min(n-1u,u32(val*f32(n)));if(b.w>0&&n>4u){k=u32(clamp(i32(k)+i32(h(i,300u+cam)*5)-2,0,i32(n)-1));}}else if(g.z<1.5){k=(j+cam)%n;}else{k=u32(h(i,300u+cam)*f32(n))%n;}
 var rot=b.x+(h(i,202u)-.5)*2*b.z*PI*.5;if(b.y>0){hh=0;if(RV_MARK_TIME){tt=p(0).x;}let v0=vedi(i);let d=vec2f(v.x-v0.x,v.y-v0.y);if(v0.ok&&length(d)>.05){rot=mix(rot,atan2(d.x,-d.y),min(1.0,b.y));}}
 if(v.s/U>8){return;}let pr=clamp(v.s/U,.25,4.0);let sz=f32(CR)*a.y*(1+(h(i,203u)-.5)*b.z*1.4)*mix(1,sqrt(val),a.z)*pr;M[j*3u]=vec4f(v.x,v.y,sz,rot);M[j*3u+1u]=vec4f(col,alfa);M[j*3u+2u]=vec4f(g.x+f32(k),v.z,0,0);}

// ---- worlds: a side (A leaves, B arrives) has up to three layers; one layer per point
fn giro(v:vec3f,a:vec3f)->vec3f{var q=v;if(a.z!=0){let c=cos(a.z);let s=sin(a.z);q=vec3f(q.x*c-q.y*s,q.x*s+q.y*c,q.z);}if(a.y!=0){let c=cos(a.y);let s=sin(a.y);q=vec3f(q.x,q.y*c-q.z*s,q.y*s+q.z*c);}if(a.x!=0){let c=cos(a.x);let s=sin(a.x);q=vec3f(q.x*c+q.z*s,q.y,q.z*c-q.x*s);}return q;}
fn lato(i:u32,base:u32,ids:vec4f,cum:vec2f)->R{let l=rv_quota_layer(i,cum);let P=base+l*10u;var o=mondo(u32(ids[l]+.5),i,P);if(COLOR&&o.o>0&&o.h==0){o.c=unpack4x8unorm(bitcast<u32>(G[i].y)).rgb;}let b=p(P+1u);let q=p(P+3u);o.p=giro(o.p*b.y,q.xyz)+rvProjectionOffset(P);o.w*=b.x;o.r*=b.x;o.k*=b.x;o.o*=b.x;let pu=p(P+2u).w;if(pu>0){let m=o.w*pu;o.w-=m;o.r+=m*1.5;}if(q.w>0){let m=o.r*q.w;o.r-=m;o.k+=m;}return o;}
fn scena(i:u32)->R{let g=u.b[28];let ia=u.b[31];let ib=u.b[33];let cu=u.b[32];let q=p(28).z;if(q<=0){ev=0;return lato(i,34u,ia,cu.xy);}if(q>=1){ev=1;return lato(i,64u,ib,cu.zw);}
 let A=lato(i,34u,ia,cu.xy);let B=lato(i,64u,ib,cu.zw);let v=p(29);let ce=p(30).xyz;let d=(A.p-ce)/1080;var x=0.0;switch(u32(u.b[30].w+.5)){case 0u:{x=length(d.xy)*1.3;}case 1u:{x=d.x+.5;}case 2u:{x=.5-d.x;}case 3u:{x=.5-d.y*.8;}case 4u:{x=d.y*.8+.5;}case 5u:{x=h(i,91u);}case 6u:{x=1-length(d.xy)*1.3;}case 7u:{x=1-clamp(A.w+A.r+A.k+A.o,0,1);}default:{x=0;}}
 let n=u32(h(i,95u)*460);let late=clamp(.66*clamp(x,0,1)+.24*h(n,94u)+.10*h(i,92u),0,1)*v.x;let e0=clamp((q-late)/max(.05,1-v.x),0,1);let e=e0*e0*e0*(e0*(6*e0-15)+10);ev=e;var o=unisci(A,B,e);let m=sin(PI*e);if(m>.001){let far=min(1.0,length(B.p-A.p)/240);
if(v.z!=0){o.p=ce+ruota(o.p-ce,vec3f(0,0,1),v.z*m*(.4+.6*h(i,93u))*far);}if(v.w>0){o.p=corrente(o.p,.0017,v.w*m*far*260,tt*.12,2);}
 // on the way every point slips into one of a few hundred threads that turn around the centre: a river, never a fog
 if(h(i,103u)<v.y){let hs=h(n,99u);let s=e+(h(i,96u)-.5)*1.5;let a=h(n,98u)*2*PI+s*2.1*select(1.0,-1.0,v.z<0);let r0=sqrt(h(n,97u));let r=(50+760*r0)*(1.16-.42*sm(s));var th=vec3f(cos(a)*r,sin(a)*r,(h(n,100u)-.5)*110+260*(r0-.5)*(r0-.5)*4-130);let ta=p(28).w*2.4;let way=p(28).x;var bend=230.0;if(way<.5){th=ruota(th,vec3f(cos(ta),sin(ta),0),.50+.25*sin(ta*1.7));}else{bend=330;let di=select(1.0,-1.0,v.z<0);let q0=h(n,97u)-.5;let qz=(h(n,100u)-.5)*360;if(way<1.5){th=vec3f((s-.5)*1750*di,q0*860*(.62+.38*cos((s-.5)*3.4))+120*sin(s*2.6+ta),qz);}else{let w=abs(s-.5)*2;th=vec3f(q0*1250*(.22+.78*w*sqrt(w)),(s-.5)*2000*di,qz);}}th=p(3).xyz*th.x+p(4).xyz*th.y+p(5).xyz*th.z;th=corrente(ce+th,.0015,bend,tt*.12,1)+sfera(i,101u)*(1.5+40*pow(h(i,102u),4.0));let k=far*sm(min(e0,1-e0)*5.0);o.p=mix(o.p,th,k);let lu=mix(1.0,(.16+4.6*hs*hs*hs*hs)*1.25,k);o.w*=lu;o.r*=lu;o.k*=lu;o.o*=lu;}}return o;}
