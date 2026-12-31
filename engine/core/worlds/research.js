// Adapted from the six local geometric studies. No external files or timing track.
// Each shader owns its helper names, so any subset can be compiled together.

const mandelbulb={
 name:"mandelbulb",
 about:"Order-eight Mandelbulb fractal. Surface points, shadows and travelling light from the core. Heavy at high resolution.",
 light:{exposure:1.5,tone:1,glow:0.45,whiteGlow:0.06},
 camera:{distance:"1600-260*smooth(0,1,p)",turn:{speed:"11+6*bass",from:-30},tilt:"16+14*sin(.3*t)",blur:2},
 set:{
  radius:["455+10*bass","Radius in world units"],
  phaseA:[".55*sin(.21*t)+.16*bass","Polar phase, radians"],
  phaseB:[{speed:".10+.25*harmony"},"Azimuthal phase, radians"],
  kick:[1,"Delayed kick wave gain 0–2"],
  voice:["voice","Voice intensity 0–1"],
  detail:[1,"0 economy, 1 full sampling"]
 },
 wgsl:`
// Mandelbulb di ordine 8 senza trigonometria: potenze come numeri complessi. La musica gira le due fasi e la forma muta
fn rv_bu_m(a:vec2f,b:vec2f)->vec2f{return vec2f(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
fn rv_bu_8(a:vec2f)->vec2f{let b=vec2f(a.x*a.x-a.y*a.y,2*a.x*a.y);let c=vec2f(b.x*b.x-b.y*b.y,2*b.x*b.y);return vec2f(c.x*c.x-c.y*c.y,2*c.x*c.y);}
// distanza, trappola orbitale vicino al centro, trappola sul piano
fn rv_bu_d(q:vec3f,f:vec4f)->vec3f{var z=q;var dr=1.0;var r=length(z);var t1=1.0;var t2=1.0;
 for(var n=0;n<7;n++){if(r>2.5){break;}let r2=r*r;let r4=r2*r2;dr=8*r4*r2*r*dr+1;let ro=max(length(z.xy),1e-6);
  let a=rv_bu_m(rv_bu_8(vec2f(z.z,ro)/max(r,1e-6)),f.xy);let b=rv_bu_m(rv_bu_8(z.xy/ro),f.zw);z=r4*r4*vec3f(a.y*b,a.x)+q;r=length(z);if(n<5){t1=min(t1,r);t2=min(t2,abs(z.x*z.y)+.35*abs(z.z));}}
 return vec3f(.5*log(max(r,1e-5))*r/dr,t1,t2);}
// quanta strada libera c'e' da a verso d: 1 libera, 0 coperta
fn rv_bu_v(a:vec3f,d:vec3f,f:vec4f,passi:i32)->f32{var t=.014;var m=1.0;for(var k=0;k<passi;k++){let q=a+d*t;if(dot(q,q)>1.7){break;}let e=rv_bu_d(q,f).x;if(e<.0012){return 0;}m=min(m,14*e/t);t+=max(e,.006);}return clamp(m,0,1);}
fn w_mandelbulb(i:u32,P:u32)->R{var o:R;let nor=1458000*U*U/f32(NP);let S=clamp($radius,1,1e4);let phase=clamp(vec2f($phaseA,$phaseB),vec2f(-1e4),vec2f(1e4));let f=vec4f(cos(phase.x),sin(phase.x),cos(phase.y),sin(phase.y));let g=h(i,58u);
 // polvere intorno
 if(h(i,20u)<.05){let q=sfera(i,21u)*S*(1.15+1.5*pow(h(i,23u),1.6));o.p=corrente(q,.0022,150,tt*.1,2);let l=nor*(.02+.5*pow(g,14.0))*(1+1.5*clamp($kick,0.,2.)*musica(tt-length(q)/1500,0));o.w=l*.5;o.r=l;o.k=l*.6;return o;}
 // ogni punto ha due raggi fissi nello spazio: entra dalla sfera e si ferma sulla superficie; se il primo resta nascosto prova il secondo
 let c=p(2).xyz/S;var q:vec3f;var n:vec3f;var vi:vec3f;var e=vec3f(1);var nv=0.0;var ok=false;
 for(var pr=0u;pr<select(1u,2u,$detail>.5);pr++){let j=i+pr*4000037u;let a=sfera(j,24u)*1.24;let b=sfera(j,26u)*.95*pow(h(j,28u),.4);let d=normalize(b-a);var t=0.0;ok=false;
  for(var k=0;k<select(36,56,$detail>.5);k++){e=rv_bu_d(a+d*t,f);if(e.x<.0018){ok=true;break;}t+=e.x;if(t>2.4){break;}}
  if(!ok){continue;}ok=false;q=a+d*t;let s=vec2f(1,-1)*.0016;n=normalize(s.xyy*rv_bu_d(q+s.xyy,f).x+s.yyx*rv_bu_d(q+s.yyx,f).x+s.yxy*rv_bu_d(q+s.yxy,f).x+s.xxx*rv_bu_d(q+s.xxx,f).x);
  vi=normalize(c-q);nv=dot(n,vi);if(nv<.02){continue;}if(rv_bu_v(q+n*.004,vi,f,select(14,30,$detail>.5))<.01){continue;}ok=true;break;}
 if(!ok){return o;}o.p=q*S;
 let L=normalize(p(3).xyz*-.62+p(4).xyz*.70+p(5).xyz*-.42);let L2=normalize(p(3).xyz*.85+p(4).xyz*-.15+p(5).xyz*.55);
 let om=.12+.88*rv_bu_v(q+n*.006,L,f,select(10,22,$detail>.5));let dif=max(0.0,dot(n,L))*om;let bordo=max(0.0,dot(n,L2))*pow(max(0.,1-nv),1.2);let ao=clamp(e.y*1.25,0,1);let ao2=ao*ao;
 let cassa=musica(tt-max(0.0,length(q)-.55)*.55,0)*clamp($kick,0.,2.);let dentro=.15+.85*max(pow(1-ao,1.8),exp(-9*e.z));
 o.p+=n*S*(.025*cassa+.014*clamp($voice,0.,1.))*dentro;
 let gr=(1.7+3.2*pow(g,4.0))*select(1.48,1.,$detail>.5);let sp=pow(max(0.0,dot(n,normalize(L+vi))),22.0)*om;
 o.w=nor*gr*(.75*dif*dif*ao2+1.1*sp+.45*bordo*ao+.38*cassa*dentro);
 o.r=nor*gr*(.03+.80*dif*ao+.25*bordo)*(.3+.7*ao2);
 o.k=nor*gr*(.03+.10*ao+1.1*dentro*(.22+.8*clamp($voice,0.,1.)+1.5*cassa)+.6*bordo);return o;}
`
}

const cathedral={
 name:"cathedral",
 about:"Recursive pointed arches. Keep the camera inside the central nave looking along negative Z. Use the built-in forward move.",
 light:{exposure:1.5,tone:1,glow:0.5,whiteGlow:0.1},
 camera:{distance:20,lens:980,turn:"10*sin(.35*t)",tilt:"-9+5*sin(.23*t)",x:"70*sin(.4*t)",y:"-150+40*sin(.3*t)",z:{speed:"-(150+130*energy)"},focus:1300,blur:3,roll:"3*sin(.35*t)"},
 set:{
  size:[430,"Cell size in world units"],
  arch:["1+.35*bass","Pointed arch curvature 0.3–2"],
  kick:[1,"Delayed kick wave gain 0–2"],
  voice:["voice","Voice intensity 0–1"]
 },
 wgsl:`
// cattedrale infinita: vuoti ad arco acuto che si incrociano, scavati di nuovo in piccolo dentro la pietra
fn rv_ca_o(x:f32,y:f32,w:f32,c:f32,s:f32)->f32{return select(w-x,w+c-length(vec2f(x+c,y-s)),y>s);} // distanza interna dal profilo ad arco acuto
fn rv_ca_d(q:vec3f,ap:f32)->f32{let X=abs(q.x);let zz=abs(fract(q.z*.5)*2-1);let y=q.y;
 var v=rv_ca_o(X,y,.80,.62*ap,1.35);                                  // navata
 v=max(v,rv_ca_o(abs(X-1.72),y,.56,.4,.15));                          // navate laterali
 v=max(v,min(rv_ca_o(zz,y,.74,.55,-.02),2.28-X));                     // arcate
 let zt=abs(fract(q.z*1.5+.5)-.5)/1.5;v=max(v,min(min(rv_ca_o(zt,y,.20,.18,1.16),y-.92),1.2-X)); // triforio
 v=max(v,min(min(rv_ca_o(zz,y,.40,.42,1.72+.12*cos(q.z*PI*.5)),y-1.52),1.75-X));         // finestre alte
 // la stessa forma, tre volte piu' piccola e poi ancora: nicchie poco profonde su ogni faccia
 var s=3.0;var pr=.045;for(var k=0;k<3;k++){let a=abs(fract(q*s*.5+vec3f(.5,.31,.5))*2-1);let yy=fract(q.y*s*.36+.2)*2.78-1.0;
  let e=max(rv_ca_o(a.z,yy,.70,.6,.25),rv_ca_o(a.x,yy,.70,.6,.25));v=max(v,min(min(e,yy+.86)/s,v+pr));s*=2.7;pr*=.42;}
 // costoloni e colonnine
 let cx=vec2f(X-.80,1-zz);v=min(v,length(cx-vec2f(-.02,0))-.055);v=min(v,length(abs(cx-vec2f(.15,0))-vec2f(.0,.27))-.035);
 let ar=rv_ca_o(X,y,.80,.62*ap,1.35);v=min(v,max(abs(ar)-.045,(1-zz)-.05));
 let di=abs(X-zz*.82);v=min(v,max(max(di*.7-.022,ar-.07),1.35-y));
 return min(v,y+1.55);}
fn w_cathedral(i:u32,P:u32)->R{var o:R;let nor=1458000*U*U/f32(NP);let S=clamp($size,1,1e4);let ap=clamp($arch,.3,2.);let c=p(2).xyz/S;let g=h(i,58u);let tipo=h(i,29u);
 // fasci di luce: scendono inclinati da ogni finestra alta di destra
 if(tipo<.09){let r=h(i,21u)+c.z/16;let z=c.z-fract(r)*16;let bz=round((z-1)*.5)*2+1;let u=pow(h(i,30u),.8);let w=(h(i,31u)*2-1)*.36;let hh1=h(i,32u);let a=vec3f(1.05,1.55+.75*hh1*(1-.8*abs(w)/.36),bz+w);let b=vec3f(-.75-1.2*(1-hh1),-1.5,bz+w*1.25-.9);
  let q=mix(a,b,u)+.012*sfera(i,33u);if(q.x< -.8){return o;}o.p=q*S;let nu=nd(q*2.2+vec3f(tt*.12,tt*.05,0)).w;let l=nor*exp(-.10*(c.z-z))*sm((c.z-z)*.8)*(.035+.5*pow(g,16.0))*(1-.55*u)*(.35+1.1*nu)*(.35+1.5*clamp($voice,0.,1.));o.w=l*.9;o.r=l*1.2;return o;}
 // rosone di luce in fondo, sempre lontano
 if(tipo<.105){let a=h(i,30u)*2*PI;let r=sqrt(h(i,31u));o.p=vec3f(cos(a)*r*.75,.15+sin(a)*r*1.5,c.z-27)*S;let l=nor*.5*(1-r)*(.6+.8*clamp($voice,0.,1.));o.w=l;o.r=l;return o;}
 // tre fasce di profondita': vicino, medio, lontano; ognuna si ripete lungo la navata e resta ferma nel mondo
 let f=h(i,20u);let L=select(select(27.0,10.0,f<.74),3.6,f<.44);let r=h(i,21u);let u=r+c.z/L;let gi=floor(u);let z=c.z-fract(u)*L+.1;
 var q:vec3f;var n:vec3f;var ri=false;var D=1.0;var ok=false;
 let rag=h(i,19u)<.42;if(rag){
  // Project the whole frame through the actual camera, including tilt and roll.
  let xy=(vec2f(h(i,41u),h(i,42u))*2-1)*vec2f(MX,MY)*1.05/max(p(2).w,1.);
  let d=normalize(p(5).xyz+p(3).xyz*xy.x+p(4).xyz*xy.y);var t=.05;for(var k=0;k<64;k++){let e=rv_ca_d(c+d*t,ap);if(e<.0025*(1+t)){ok=true;break;}t+=e;if(t>24){break;}}
  if(!ok){return o;}q=c+d*t;D=t;let s=vec2f(1,-1)*.004;n=normalize(s.xyy*rv_ca_d(q+s.xyy,ap)+s.yyx*rv_ca_d(q+s.yyx,ap)+s.yxy*rv_ca_d(q+s.yxy,ap)+s.xxx*rv_ca_d(q+s.xxx,ap));}
 for(var pr=0u;pr<3u;pr++){if(rag){break;}let id=i*7u+u32(abs(gi))+pr*3000017u;ok=false;let a=vec3f((h(id,22u)*2-1)*.72,mix(-1.35,2.1,h(id,23u)),z);if(rv_ca_d(a,ap)<.02){continue;}
  var d=sfera(id,24u);d=normalize(vec3f(d.x,d.y+.25,d.z-.15));var t=0.0;var e=1.0;for(var k=0;k<50;k++){e=rv_ca_d(a+d*t,ap);if(e<.0025){break;}t+=e;if(t>6){break;}}if(e>.02){continue;}
  q=a+d*t;if(q.z>c.z){continue;}let s=vec2f(1,-1)*.004;n=normalize(s.xyy*rv_ca_d(q+s.xyy,ap)+s.yyx*rv_ca_d(q+s.yyx,ap)+s.yxy*rv_ca_d(q+s.yxy,ap)+s.xxx*rv_ca_d(q+s.xxx,ap));
  ri=h(id,33u)<.20&&q.y>-1.5;let cc=select(c,vec3f(c.x,-3.10-c.y,c.z),ri);let w=cc-q;D=length(w);let vi=w/D;if(dot(n,vi)<.02){continue;}
  var tv=.02;ok=true;for(var k=0;k<36;k++){let k2=q+n*.006+vi*tv;if(tv>D-.05||(ri&&k2.y< -1.53)){break;}let m=rv_ca_d(k2,ap);if(m<.0025){ok=false;break;}tv+=max(m,.012);}if(ok){break;}}
 if(!ok){return o;}
 o.p=vec3f(q.x,select(q.y,-3.10-q.y,ri),q.z)*S;if(ri){o.p.x+=(h(i,34u)-.5)*18;o.p.y+=(h(i,35u)-.5)*46;}
 let dz=max(c.z-q.z,dot(q-c,p(5).xyz));let cassa=musica(tt-max(0.0,dz)*.11,0)*clamp($kick,0.,2.);let terra=q.y< -1.52;
 let Ls=normalize(vec3f(.62,.80,-.35));let dif=max(0.0,dot(n,Ls));let fin=max(0.0,dot(n,normalize(vec3f(-q.x*.6,.4-q.y*.3,-1.6))));
 let vet=sm((abs(q.x)-1.40)*9)*sm((q.y-1.45)*6);let ao=clamp(rv_ca_d(q+n*.07,ap)/.07,0,1);let ao2=clamp(rv_ca_d(q+n*.35,ap)/.35,0,1);
 // macchie di luce sul pavimento dove cadono i fasci
 let bz=abs(fract((q.z+.9)*.5)*2-1);let mac=select(1.0,.16+1.0*sm((bz-.62)*5)*sm((.55-abs(q.x+.35))*4)*(.4+clamp($voice,0.,1.)),terra);
 let neb=exp(-.070*max(0.0,dz));let gr=(.55+2.2*pow(g,4.0))*select(1.0,.45,ri)*select(select(1.0,2.0,L>20)*select(1.0,1.25,L>5&&L<20),0.78,rag);
 let k=nor*gr*sm(dz*1.6)*ao*(.2+.8*ao2);
 o.w=k*(.55*dif*dif*neb+.55*fin*fin*neb)*mac+nor*gr*1.6*vet+k*.30*cassa*neb;
 o.r=k*neb*(.06+.75*dif*mac+.60*fin*mac+1.0*cassa)+nor*gr*vet;
 o.k=k*(.22+.35*(1-dif))*(.6+.8*clamp($voice,0.,1.))*(.35+.65*neb)*mac;return o;}
`
}

const attractor={
 name:"attractor",
 about:"Aizawa attractor. Light travels along numerically integrated 3D filaments.",
 light:{exposure:1.35,tone:1,glow:0.55,whiteGlow:0.1},
 camera:{distance:"1840-280*smooth(0,1,p)",turn:{speed:"14+8*bass"},tilt:"14+16*sin(.25*t)",blur:2},
 set:{
  radius:["385+16*bass","Radius in world units"],
  threads:[84,"1–512 independent trajectories"],
  duration:[9,"Length of each trajectory 0.2–16"],
  opening:[".10*sin(.27*t)","Slow deformation. Avoid changes on individual beats."],
  flow:[{speed:"1+1.4*energy"},"Integrated travel along filaments"],
  kick:[1,"Delayed kick wave gain 0–2"],
  voice:["voice","Voice intensity 0–1"]
 },
 wgsl:`
// attrattore di Aizawa: ogni filo e' una traiettoria vera, integrata sul posto (Runge-Kutta 4)
fn rv_az_f(q:vec3f,k:vec4f)->vec3f{let r=q.x*q.x+q.y*q.y;return vec3f((q.z-k.y)*q.x-k.w*q.y,k.w*q.x+(q.z-k.y)*q.y,k.z+k.x*q.z-q.z*q.z*q.z/3-r*(1+.25*q.z)+.1*q.z*q.x*q.x*q.x);}
fn rv_az_p(q:vec3f,d:f32,k:vec4f)->vec3f{let a=rv_az_f(q,k);let b=rv_az_f(q+a*d*.5,k);let c=rv_az_f(q+b*d*.5,k);let e=rv_az_f(q+c*d,k);return q+(a+2*b+2*c+e)*d/6;}
fn w_attractor(i:u32,P:u32)->R{var o:R;let nor=1458000*U*U/f32(NP);let n=clamp(floor($threads),1.,512.);let j=u32(h(i,20u)*n);let g=h(i,58u);let T=clamp($duration,.2,16.);
 let com=h(i,21u)<.62;let ve=.055*(.7+.6*h(j,22u));let te=fract(h(j,23u)+f32(u32(h(i,24u)*3))/3+$flow*ve);let co=-log(max(1e-4,h(i,25u)))*.055;
 var s=select(h(i,26u),te-co,com);if(s<0){return o;}
 let k=vec4f(.95,.7+clamp($opening,-1.,1.)*.22,.6,3.5);let a0=h(j,27u)*6.2832;let r0=.06+.55*h(j,28u);var q=vec3f(cos(a0)*r0,sin(a0)*r0,-.25+1.5*h(j,29u));
 for(var m=0;m<24;m++){q=rv_az_p(q,.05,k);}
 let D=.045;let N=s*T/D;let I=i32(N);for(var m=0;m<I;m++){q=rv_az_p(q,D,k);}q=rv_az_p(q,D*fract(N),k);
 let v=normalize(rv_az_f(q,k));let kc=musica(tt-s*1.5,0)*clamp($kick,0.,2.);let al=pow(h(i,30u),3.0);
 let gros=select(1.0+3.0*clamp($voice,0.,1.)+2.5*kc,16.0,h(i,31u)<.12)*(.25+al);let x=normalize(cross(v,select(vec3f(0,0,1),vec3f(1,0,0),abs(v.z)>.94)));let y=cross(v,x);let an=h(i,32u)*6.2832;
 o.p=(vec3f(q.x,q.z-.62,q.y))*$radius+(vec3f(x.x,x.z,x.y)*cos(an)+vec3f(y.x,y.z,y.y)*sin(an))*gros;
 let es=sm(s*12)*sm((1-s)*8);let f=.25+2.2*pow(h(j,33u),3.0);let tes=exp(-co*26);let asse=exp(-14*(q.x*q.x+q.y*q.y));
 var l=nor*es*f*select(.055+.35*kc,.07+.75*tes*tes,com)*(.5+pow(g,2.0)*1.6)*(1-.65*asse);
 let due=h(j,34u)<.4;o.w=l*select(.10+.9*kc,.25+1.3*tes*tes*tes,com);o.r=l*select(1.2,.25,due);o.k=l*select(.15,1.4,due);return o;}
`
}

const superformula={
 name:"superformula",
 about:"Gielis profiles, petals and folded shells. The same particles fold into a flower or a sea urchin.",
 light:{exposure:1.35,tone:1,glow:0.42,whiteGlow:0.06},
 camera:{distance:1450,turn:{speed:"16+8*bass"},tilt:"38+10*sin(.35*t)",blur:2},
 set:{
  radius:["470+14*bass","Radius in world units"],
  species:[0,"0 dahlia, 1 urchin, 2 lily. Fractions morph between neighbours."],
  opening:[".62+.30*harmony+.12*sin(.5*t)","Petal opening 0–1.2"],
  kick:[1,"Delayed kick wave gain 0–2"],
  voice:["voice","Voice intensity 0–1"]
 },
 wgsl:`
// superformula di Gielis usata come petalo e guscio. Una sola serie di punti passa da una specie all'altra
fn rv_su_r(a:f32,m:f32,n1:f32,n2:f32,n3:f32)->f32{let c=pow(abs(cos(m*a*.25)),n2)+pow(abs(sin(m*a*.25)),n3);return pow(max(c,1e-4),-1/n1);}
// a giro 0-2pi, v dalla base alla punta 0-1, l corona 0-1
fn rv_su_p(k:i32,a:f32,v:f32,l:f32,ap:f32)->vec3f{let co=floor(l*6);let lu=co/5;
 switch k{
  case 0:{ // dalia: sei corone di petali lunghi, profilo a lobi della superformula, ognuna piu' aperta
   let m=select(select(13.0,10.0,co<4),7.0,co<2);let b=a+co*2.39996;let r=pow(abs(cos(m*b*.5)),.42);let R=v*(.40+.66*lu)*(.10+.90*r);let be=(.16+1.30*lu*ap*1.15)*(.55+.45*v)+.45*v*v*lu*ap-.32*(1-r)*v;return vec3f(cos(b)*R*sin(be),R*cos(be)*1.15-.32+.12*(1-lu),sin(b)*R*sin(be));}
  case 1:{ // riccio: superformula per superformula, gusci uno dentro l'altro
   let f=(v-.5)*PI;let r1=rv_su_r(a,12,.42+.16*ap,1.2,1.2);let r2=rv_su_r(f*2,8,.7,1.2,1.2);let g=1.12*(1-.15*co);return vec3f(cos(a)*cos(f)*r1*r2,sin(f)*(.35+.65*r2)*.85,sin(a)*cos(f)*r1*r2)*g;}
  default:{ // giglio: tre piu' tre petali lunghi e arricciati, col cuore di stami
   if(lu>.75){let j=floor(a/(2*PI)*9);let b=j*.698;let w=.05+.30*v*v;return vec3f(cos(b)*w,-.75+1.25*v,sin(b)*w)+.02*vec3f(cos(a*9),sin(a*18),sin(a*9))*(1+2*step(.94,v));}
   let b=a+floor(co*.5)*PI/3;let r=rv_su_r(b,6,1.1,3.2,3.2);let pe=min(1.0,r*1.0);let lar=mix(1.0,pe,sm(v*2.5-.3));let q=v*lar;let R=.10+.16*q+1.0*ap*pow(q,2.6);let y=-.85+1.55*q-.95*ap*pow(q,4.5);return vec3f(cos(b)*R,y,sin(b)*R)*(1-.05*floor(co*.5));}}}
fn rv_su_q(a:f32,v:f32,l:f32,ap:f32,s:f32,x:f32)->vec3f{let k=floor(s);let z=rv_su_p(i32(k)%3,a,v,l,ap);let e=clamp((s-k)*1.55-.55*x,0,1);let m=e*e*e*(e*(6*e-15)+10);if(m<=0){return z;}let w=rv_su_p((i32(k)+1)%3,a,v,l,ap);let g=sin(PI*m);return ruota(mix(z,w,m),vec3f(0,1,0),g*.9*(1-x))*(1+.10*g);}
fn w_superformula(i:u32,P:u32)->R{var o:R;let nor=1458000*U*U/f32(NP);let g=h(i,58u);let S=$radius;
 if(h(i,20u)<.03){let q=sfera(i,21u)*S*(.9+2.2*h(i,23u));o.p=corrente(q+vec3f(0,tt*14,0),.002,120,tt*.1,2);let l=nor*(.01+.6*pow(g,16.0));o.w=l*.5;o.r=l;o.k=l;return o;}
 let l=h(i,24u);var a=h(i,25u);var v=sqrt(h(i,26u));let c=h(i,27u);
 // venature: i punti si raccolgono su linee del giro e su anelli
 let nv=144.0;if(c<.62){a=(round(a*nv)+gauss(i,40u)*.035)/nv;}else if(c<.76){v=(round(v*22)+gauss(i,44u)*.03)/22;}v=clamp(v,.001,1.);a*=2*PI;
 let co=floor(l*6)/5;let ap=clamp($opening,0.,1.2);let s=clamp($species,0.,2.);let x=.93*v+.07*h(i,28u);
 var q=rv_su_q(a,v,l,ap,s,x);let da=rv_su_q(a+.012,v,l,ap,s,x)-q;let vv=select(v+.012,v-.012,v>.98);let dv=(rv_su_q(a,vv,l,ap,s,x)-q)*select(1.0,-1.0,v>.98);
 let nn=cross(da,dv);let n=nn/max(length(nn),1e-7);let kc=musica(tt-v*.55,0)*clamp($kick,0.,2.);q*=1+.05*kc*v;o.p=q*S;
 let vi=normalize(p(2).xyz-o.p);let fr=max(0.,1-abs(dot(n,vi)));let bordo=pow(fr,3.0);let punta=pow(v,5.0);
 // luce uguale per area, cosi' il centro non brucia
 let area=clamp(length(nn)/.00020,.004,1.4);let linea=select(select(.22,.9,c<.76),1.25,c<.62);
 // riccio: la faccia girata via non si vede e i gusci interni pesano poco. Fiori: petali trasparenti
 let so=sm(1.6-1.6*abs(s-1));let fuori=n*sign(dot(n,q)+1e-6);
 let dav=mix(1.0,(.02+1.25*sm(dot(fuori,vi)*5))*exp(-co*5*1.5)*2.6,so);let lam=mix(1.0,.30+1.2*max(0.0,dot(fuori,normalize(p(4).xyz*.8-p(3).xyz*.5-p(5).xyz*.4))),so);
 let k=.60*nor*area*linea*dav*lam*(.30+1.9*pow(g,4.0));
 o.w=k*(.04+.75*bordo+.65*punta*(.3+clamp($voice,0.,1.))+.60*kc);
 o.r=k*(.20+.70*bordo+.40*v)*(1-.60*co)*(1+kc);
 o.k=k*(.16+.60*bordo+.40*(1-v))*(.35+.85*co)*(1+.6*clamp($voice,0.,1.));return o;}
`
}

const chladni={
 name:"chladni",
 about:"Chladni-inspired nodal patterns on a vibrating plate. Pattern changes follow bars by default, not pitch detection.",
 light:{exposure:1.4,tone:1,glow:0.36,whiteGlow:0.08},
 camera:{distance:1560,turn:{speed:"9+5*harmony"},tilt:"56+13*sin(.3*t)",y:40,blur:3},
 set:{
  radius:[590,"Radius in world units"],
  note:["floor(bar)+smooth(.7,1,fract(bar))","Pattern index, repeats every 6. Use a constant or supply a score curve. Fractions move grains."],
  frequency:["1+.02*harmony","Wave frequency multiplier 0.25–3"],
  bass:["bass","Grain vibration"],
  kick:[1,"Delayed kick wave gain 0–2"],
  voice:["voice","Voice intensity 0–1"]
 },
 wgsl:`
// cimatica: la piastra vibra con una somma di onde piane; ogni granello scende verso la linea che sta ferma
struct rv_Ci{f:f32,g:vec2f};
fn rv_ci_f(x:vec2f,k:i32,z:f32)->rv_Ci{var o:rv_Ci;var n=6;var w=9.0;var w2=16.0;var m=.6;
 switch k%6{case 0:{n=4;w=12;w2=21;m=.8;}case 1:{n=6;w=19;w2=31;m=1.0;}case 2:{n=5;w=24;w2=15.5;m=1.1;}case 3:{n=4;w=33;w2=23;m=.9;}case 4:{n=7;w=27;w2=41;m=1.0;}default:{n=6;w=38;w2=22;m=1.2;}}
 w*=z;w2*=z;for(var j=0;j<n;j++){let a=PI*f32(j)/f32(n);let d=vec2f(cos(a),sin(a));let e=vec2f(cos(a+PI*.5/f32(n)),sin(a+PI*.5/f32(n)));let u=dot(d,x)*w;let v=dot(e,x)*w2;o.f+=cos(u)+m*cos(v);o.g-=sin(u)*w*d+m*sin(v)*w2*e;}
 let r=length(x);let b=sm((r-.90)*12);o.f=(o.f/f32(n))+b*1.2;o.g=o.g/f32(n);return o;}
fn rv_ci_s(x0:vec2f,k:i32,z:f32)->vec2f{var x=x0;for(var j=0;j<10;j++){let c=rv_ci_f(x,k,z);let l=max(length(c.g),.05);x-=c.g/l*clamp(c.f/l,-.022,.022);}return x;}
fn w_chladni(i:u32,P:u32)->R{var o:R;let nor=1458000*U*U/f32(NP);let g=h(i,58u);let S=$radius;
 let freq=clamp($frequency,.25,3.);let a0=h(i,20u)*2*PI;let x0=vec2f(cos(a0),sin(a0))*sqrt(h(i,21u))*.985;let nt=6*fract($note/6);let k=i32(floor(nt));let e=sm(fract(nt)*1.5-.5*h(i,22u));
 let c0=rv_ci_f(x0,k,freq);var x=rv_ci_s(x0,k,freq);var salto=0.0;if(e>0){let y=rv_ci_s(x0,k+1,freq);x=mix(x,y,e);salto=sin(PI*e)*(.10+.30*h(i,23u));}
 let fermo=rv_ci_f(x,select(k,k+1,e>.5),freq);let lega=exp(-abs(fermo.f)*9);
 // la cassa fa saltare la sabbia: il tempo dal colpo si ricava dalla coda del segnale
 let r=length(x0);let kk=clamp(musica(tt-r*.10,0),0.,1.);let td=-.16*log(max(kk,1e-4));let vz=(.55+1.3*h(i,24u)*h(i,24u))*clamp($kick,0.,2.)*(.25+.75*min(1.0,abs(c0.f)));let bal=max(0.0,vz*td*1.55-2.9*td*td);
 let sp=(.0014+.0028*$bass+.05*bal)*vec2f(gauss(i,30u),gauss(i,33u))*select(1.0,7.0,h(i,36u)<.22);x+=sp;
 // la piastra respira: rilievo leggero dell'onda
 let onda=rv_ci_f(x,select(k,k+1,e>.5),freq).f*cos(tt*21)*.010*(.2+$bass);
 let y=bal+salto*.35+onda+.004*pow(h(i,37u),3.0);o.p=vec3f(x.x,y,x.y)*S;
 // sotto la piastra lucida resta un riflesso
 let ri=h(i,38u)<.16;if(ri){o.p.y=-o.p.y-6;}
 let bordo=sm((1.0-length(x))*30);let lu=.55+.45*dot(normalize(vec3f(x.x,.6,x.y)),normalize(vec3f(-.6,.7,-.4)));
 let l=nor*bordo*select(1.0,.25,ri)*(.13+1.6*pow(g,6.0))*(.16+.84*lega)*lu;let cen=exp(-dot(x,x)*2.2);
 o.w=l*(.16+.30*cen+1.4*sm(bal*7)+.35*clamp($voice,0.,1.)*cen);o.r=l*(.50+.35*clamp($voice,0.,1.));o.k=l*(.16+.75*(1-cen));return o;}
`
}

const gyroid={
 name:"gyroid",
 about:"Triply periodic gyroid. Use the built-in camera down the central helical passage. Heavy at high resolution.",
 light:{exposure:1.5,tone:1,glow:0.45,whiteGlow:0.08},
 camera:{distance:20,lens:900,turn:"16*sin(.31*t)",tilt:"12*sin(.23*t+1)",roll:{speed:"9+7*bass"},z:{speed:"-(170+150*energy)"},focus:700,blur:3},
 set:{
  size:[250,"Cell size in world units"],
  thickness:[".30+.22*bass","Wall thickness 0.05–0.75"],
  grooves:[5,"Etching frequency 1–40"],
  kick:[1,"Delayed kick wave gain 0–2"],
  voice:["voice","Voice intensity 0–1"]
 },
 wgsl:`
// giroide: la camera vola dentro il canale a vite (la retta x=pi/2, y=0 resta sempre al centro del vuoto)
fn rv_gy_f(q:vec3f)->f32{let s=sin(q);let c=cos(q);return s.x*c.y+s.y*c.z+s.z*c.x;}
fn rv_gy_g(q:vec3f)->vec3f{let s=sin(q);let c=cos(q);return vec3f(c.x*c.y-s.z*s.x,c.y*c.z-s.x*s.y,c.z*c.x-s.y*s.z);}
fn w_gyroid(i:u32,P:u32)->R{var o:R;let nor=1458000*U*U/f32(NP);let g=h(i,58u);let S=clamp($size,1.,1e4);let wall=clamp($thickness,.05,.75);let c=p(2).xyz/S+vec3f(PI*.5,0,0);let W0=2*PI;
 let rx=p(3).xyz;let ry=p(4).xyz;let rz=p(5).xyz;let bx=(MX*1.06)/p(2).w;let by=(MY*1.06)/p(2).w;
 // il vicino e il lontano si ripetono attorno alla camera. I punti fuori campo provano un altro posto: solo cosi' il milione basta
 let f=h(i,20u);let L=W0*select(select(4.2,2.0,f<.80),1.05,f<.42);let ce=c+rz*L*.46;var q:vec3f;var D=1.0;var vi:vec3f;var ok=false;var th=0.0;var kc=0.0;var ko=0;
 // i raggi seguono il campo visivo della camera e si fermano sulla prima parete
 let rag=h(i,19u)<.72;if(rag){
   let d=normalize(rz+(h(i,41u)*2-1)*bx*rx+(h(i,42u)*2-1)*by*ry);
   var t=.12;for(var k=0;k<70;k++){let x=c+d*t;kc=musica(tt-t*.045,0)*clamp($kick,0.,2.);let m=(abs(rv_gy_f(x))-wall-.09*kc)*.58;if(m<.004){ok=true;break;}t+=m;if(t>17){break;}}q=c+d*t;D=t;vi=-d;}
 for(var pr=0u;pr<22u;pr++){if(rag){break;}let j=i+pr*2000003u;let u=vec3f(h(j,21u),h(j,22u),h(j,23u))-ce/L;q=ce+(fract(u)-.5)*L;
  let v0=q-c;let z0=dot(v0,rz);if(z0<.25||abs(dot(v0,rx))>z0*bx+.25||abs(dot(v0,ry))>z0*by+.25){continue;}
  kc=musica(tt-length(v0)*.045,0)*clamp($kick,0.,2.);let lato=select(-1.0,1.0,h(j,24u)<.75);th=lato*(wall+.09*kc);
  for(var k=0;k<5;k++){let gr=rv_gy_g(q);q-=gr*clamp((rv_gy_f(q)-th)/(dot(gr,gr)+.02),-.5,.5);}
  if(abs(rv_gy_f(q)-th)>.03){continue;}
  let w=c-q;D=length(w);vi=w/D;var tv=.09;ok=true;for(var k=0;k<40;k++){if(tv>D-.05){break;}let x=q+vi*tv;let m=(abs(rv_gy_f(x))-wall)*.60;
   // vuoto = fuori dalla lamina
   if(rv_gy_f(x)*rv_gy_f(c)<0||m<.004){ok=false;break;}tv+=max(m,.03);}
  if(ok){break;}ko++;if(ko>3){break;}}
 if(!ok){return o;}
 let n0=normalize(rv_gy_g(q));let inc=sin(q.x)*sin(q.y)+sin(q.y)*sin(q.z)+sin(q.z)*sin(q.x);let ri=abs(fract(inc*clamp($grooves,1.,40.))-.5)*2;let filo=pow(ri,9.0);
 let inc2=cos(q.x)*cos(q.y)*cos(q.z)+.3*sin(2*q.x+q.y);let filo2=pow(abs(fract(inc2*clamp($grooves,1.,40.)*.8)-.5)*2,16.0);
 let n=n0*sign(dot(n0,vi)+1e-6);o.p=(q-vec3f(PI*.5,0,0))*S;let nv=clamp(dot(n,vi),0,1);let neb=exp(-D*.26);let fr=pow(1-nv,2.5);
 let L1=normalize(ry*.75-rx*.55-rz*.2);
 // Trace a short path towards the key light. Recessed grooves receive less light.
 var shade=1.;var st=.055;
 for(var j=0;j<7;j++){let gap=abs(rv_gy_f(q+n*.04+L1*st))-wall;shade=min(shade,clamp(4*gap/st,0.,1.));st+=max(.06,.55*gap);if(st>2.||shade<=0.){break;}}
 let dif=pow(max(0.0,dot(n,L1)),1.4)*(.18+.82*shade);let av=sm((D-.25)*1.6);let voc=clamp($voice,0.,1.)*exp(-D*.35);
 // luce uguale sullo schermo: chi e' vicino e' piu' rado, quindi piu' forte
 let dens=select(clamp(1.7/(D*D+.5),.10,1.6)*select(select(5.0,1.5,f<.80),.8,f<.42),1.25,rag);let k=nor*av*dens*(.72+1.25*pow(g,4.0))*(.48+.52*shade);
 o.w=k*(neb*(.05+.55*dif*dif+.75*filo*(.25+1.6*kc+voc)+.55*fr)+.25*filo2*kc);
 o.r=k*neb*(.10+.75*dif+.85*filo*(.6+kc)+.45*fr+.5*filo2);
 o.k=k*(.12+.55*(1-dif)*neb+.55*filo2+.45*fr);return o;}
`
}

export const researchWorlds=[mandelbulb,cathedral,attractor,superformula,chladni,gyroid]
