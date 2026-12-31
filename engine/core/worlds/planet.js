// a planet made of lines of light. Its axis is y; "roll" leans it. The voice becomes relief that runs around it
import{here}from'./blackhole.js'
export default{name:'planet',about:'Planet of light lines: lit from one side, turning, with relief carved by the voice that runs around it. "ring" peels lines off the equator into a ring like Saturn. It hides what is behind it.',
 light:{exposure:1.5,tone:1,glow:'.55+.25*kick',whiteGlow:.10},camera:{distance:1560,tilt:16,turn:{speed:'3',from:-14}},common:{roll:-28},
 set:{size:[413,'radius (150-900)'],stripes:[210,'lines from pole to pole (60 bold - 400 fine)'],bend:[1,'how much the lines wander (0 ruled - 2.5 marble)'],roughness:[.5,'mountains and craters, always there (0 smooth - 1.5)'],voice:[.10,'height of the relief of the voice, part of the radius (0-0.3)'],spin:[{speed:'.20*(1+.8*kick)'},'rotation in radians, use {"speed":"..."}'],
  sunTurn:[-52,'where the light comes from, degrees left/right'],sunTilt:[16,'light from below/above, degrees'],night:[.045,'light on the dark side (0-0.4)'],edge:[1,'thin bright rim (0-2.5)'],colour:[.5,'main colour in the shadows and on the crests of the voice (0-1.5)'],swell:[1,'breathing on the kick, and its wave of light over the surface (0-2)'],
  ring:[0,'0 none, 1 whole: lines leave the equator one after the other; tie it to time or to the kick'],ringInner:[1.42,'inner edge of the ring, in radii'],ringOuter:[2.35,'outer edge of the ring, in radii']},
 sheet(p,n,c){if(p[15][3]&&p[15][0]>0)return;const e=Math.max(0,here(c)*2.2-1.2),R=n.size*c.com.scale*e*e*(3-2*e)/2.6*.985;if(R>.5&&R>p[15][3]){p[12]=[c.com.x,c.com.y,c.com.z,0];p[15]=[0,0,0,R]}},
 wgsl:`
fn pl_inv(a:vec3f,v:vec3f)->vec3f{var q=v;var c=cos(a.x);var s=sin(a.x);q=vec3f(q.x*c-q.z*s,q.y,q.z*c+q.x*s);c=cos(a.y);s=sin(a.y);q=vec3f(q.x,q.y*c+q.z*s,q.z*c-q.y*s);c=cos(a.z);s=sin(a.z);return vec3f(q.x*c+q.y*s,q.y*c-q.x*s,q.z);}
fn pl_pol(r:f32,a:f32,y:f32)->vec3f{return vec3f(cos(a)*r,y,-sin(a)*r);}
fn pl_turn(x:f32)->f32{return x-2*PI*round(x/(2*PI));}
// every parallel is a band of the voice: it starts on one meridian and runs around
fn pl_voice(la:f32,fi:f32)->f32{let t=tt-abs(pl_turn(fi-2.2))*.46;let q=clamp(.06+abs(la),0,.95);let v=(voce(t,q)+voce(t-.028,q)+voce(t-.056,q)+voce(t-.084,q))*.275;return v*v;}
fn pl_seen(P:vec3f,ra:f32,cam:vec3f)->f32{let v=P-cam;let l=length(v);let d=v/l;let tc=dot(-cam,d);if(l<tc){return 1;}return smoothstep(ra*.985,ra*1.004,sqrt(max(dot(cam,cam)-tc*tc,0)));}
fn pl_shade(P:vec3f,ra:f32,L:vec3f)->f32{let a=dot(P,L);if(a>0){return 1;}let w=.07+.13*min(-a/ra,2.6);return mix(.12,1.0,smoothstep(ra*(1-w),ra*(1+w),length(P-L*a)));}
fn w_planet(i:u32,P:u32)->R{var o:R;let rot=p(P+3u).xyz;let cam=pl_inv(rot,p(2).xyz-p(P+2u).xyz)/p(P+1u).y;let DC=length(cam);let tc=cam/DC;let st=$sunTurn*PI/180;let se=$sunTilt*PI/180;let L=pl_inv(rot,vec3f(sin(st)*cos(se),sin(se),cos(st)*cos(se)));
 let kk=(musica(tt,0)+musica(tt-.033,0))*.5*$swell;let ra=$size*(1+.04*kk);let cov=min(PI*pow(ra*p(2).w/DC*p(P+1u).y,2.0)/(f32(NP)*max(.05,p(P+1u).w)),2.2);
 // the place on the sphere: lines (two points in three) and dust
 let NL=max(8.0,floor($stripes));let j=floor(h(i,51u)*NL);var la=select(h(i,54u)*2-1,((j+.5+gauss(i,52u)*.20)/NL)*2-1,h(i,53u)<.68);la=clamp(la,-.9995,.9995);var fi=h(i,55u)*2*PI-$spin;var pz=1.0;var k=0.0;var e=0.0;let ka=h(i,56u);
 if(h(i,50u)<.30&&$ring>0){let fr=$ring*1.25-ka;e=clamp(fr/.25,0,1);pz=1+clamp((fr+.10)/.10,0,1);k=clamp((e-.25)/.75,0,1);k=k*k*k*(k*(6*k-15)+10);}
 if(e<=0){let s=sqrt(1-la*la);if(dot(pl_pol(s,fi,la),tc)<0){la=-la;fi+=PI;pz=2-pz;}}
 let m=fi+$spin;let s0=sqrt(1-la*la);let q=pl_pol(s0,m,la);let g1=nd(q*2.1+vec3f(5));let g2=nd(q*vec3f(5.2,8.5,5.2)+g1.w*2.0);
 let lb=clamp(la+$bend*s0*(.11*(g1.w-.5)+.030*(g2.w-.5)),-.9995,.9995);let v=pl_voice(lb,fi)*$voice;let ridge=1-abs(2*g2.w-1);let up=$roughness*(.050*(g1.w-.5)+.040*(ridge*ridge-.4));
 // grain of the surface: long streaks along the lines, some lines strong and most of them faint
 let a1=nd(vec3f(q.x*2.6,lb*NL*.085,q.z*2.6)+11).w;let a2=nd(vec3f(q.x*7,lb*NL*.34,q.z*7)+3).w;var al=(.12+1.35*sm((a1-.36)/.34)*(.18+1.2*sm((a2-.40)/.28)))*(.42+4.6*pow(h(i,57u),7.0));
 let sl=g1.xyz*.55+g2.xyz*vec3f(1,1.6,1)*(1-2*step(.5,g2.w))*.16;let sr=ruota(sl,vec3f(0,1,0),-$spin);let rs=sqrt(1-lb*lb);var n=pl_pol(rs,fi,lb);let n2=normalize(n-$roughness*(sr-n*dot(sr,n)));
 let kw=musica(tt-(1-dot(n,L))*.42,0)*$swell;let rr=mix($ringOuter,$ringInner,pow(ka,.75))*ra+gauss(i,58u)*2.5;let w=voce(tt-(rr-ra)/900,abs(fract(fi/PI*1.5)*2-1)*.9+.03);let w2=w*w;var ro=ra*rs*(1+v+up);var y=ra*lb*(1+v+up);
 if(e>0){let ly=lb*(1-sm(e/.55));fi-=k*$spin*1.5*(pow(rr/(ra*$ringInner),-1.5)-.4);ro=mix(ra*sqrt(1-ly*ly)*(1+v+up),rr,k);y=ra*ly*(1-k)*(1+v+up)+k*(gauss(i,59u)*3+w2*ra*.11+(musica(tt-(rr-ra)/1500,0)-.5*musica(tt-(rr-ra)/1500-.1,0))*ra*.07*$swell);}
 o.p=pl_pol(ro,fi,y);let co=dot(n,normalize(cam-o.p));let vi=smoothstep(.0,.10,co)*max(co,.0)*cov*pz;let lu=$night+pow(max(0,dot(n2,L)),1.8)*(1.15+.5*kw);let bo=pow(1-clamp(co,0,1),4.0)*$edge*.7*smoothstep(-.6,.5,dot(n,L));let cr=v/max($voice,.001);let da=smoothstep(-.40,.50,dot(n,L));
 let ws=al*vi*(lu*2.6+bo+cr*(.07+1.5*da)*$voice*9);let wc=al*vi*$colour*(.10+lu*.55+bo+cr*2.6*(.12+.88*da)+.5*kw*da);
 if(k>0){let gp=no(ka*23+4,2);let gr=(.10+1.0*sm((gp-.34)/.22))*(.35+.9*sm((no(ka*180,m*.9)-.30)/.4))*(.4+4.4*pow(h(i,57u),7.0));let kc=musica(tt-(rr-ra)/1500,0);let vr=pl_seen(o.p,ra,cam)*min(cov*3,1.6)*mix(1.0,sm((1-ka)*12)*sm(ka*9),.8);let sh=pl_shade(o.p,ra,L);o.w=mix(ws,gr*(.34+.5*kc+1.1*w2)*vr*sh,k);o.r=mix(wc,gr*$colour*(.5+1.1*kc+2.6*w2)*vr*mix(.4,1.0,sh),k);}else{o.w=ws;o.r=wc;}
 o.k=o.r*.35*da;return o;}`}
