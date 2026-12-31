// A continuous portrait in cloud space. A fixed sample follows one trajectory through
// all four shapes. The extra particles become the two incised horns and the orbits.
export const metamorphShader=`
fn w_portrait(i:u32,P:u32,f0:u32,n:f32)->R{
  var o:R;
  let form=clamp($form,0,3);
  let seed=h(i,301u);
  let ball=1-sm((form-.46)/.54);
  let human=sm(form-1);
  let demon=sm(form-2);
  let mask=(1-ball)*(1-human);
  let up=vec3f(0,1,0);
  let g=$spin*PI/180;
  let z=$size/900;
  let r=f0+1u+3u*u32(n);
  let jaw=p(P+8u);let act=p(P+9u);
  let brass=vec3f(1,.59,.22);
  let cold=vec3f(.42,.73,1);
  let ivory=vec3f(1,.92,.79);
  let az=$light*PI/180;let el=$high*PI/180;
  let L=vec3f(sin(az)*cos(el),sin(el),cos(az)*cos(el));
  let dusk=mix(cold,brass,sm(form*.96));
  let energy=clamp($voice,0,1);
  let kick=clamp($open,0,1);
  let wake=sm(z/.62);
  // A pair of slightly inclined, beaded orbits behind the head. Nothing drifts across the mouth.
  if(seed<.052){
    let u0=h(i,302u);let a=u0*2*PI+tt*.115;
    let band=floor(h(i,303u)*3);
    let wave=sin(a*7+tt*1.6);
    let radius=508+band*14+gauss(i,309u)*(2.0+15.0*band)+wave*7*energy+kick*22;
    var q=vec3f(radius*cos(a),radius*sin(a),0);
    q=ruota(q,up,.46*sin(tt*.149)+.28*band);
    q=ruota(q,vec3f(1,0,0),.32*cos(tt*.157)+.7*ball);
    if(q.z<0 && length(q.xy*vec2f(1.38,1))<440){return o;}
    let v=.35+.65*pow(max(0.0,cos(a*3+tt*.52)),4);
    o.p=q*z;o.h=.001;o.c=mix(dusk,ivory,h(i,323u)*.5);
    o.o=v*wake*$rim*(.12+ball*.4+kick*.25+mask*.22)*(1-.66*demon)*$bright;
    return o;
  }
  let k=f0+1u+rv_model_row(i,n)*3u;
  let a=C[k];let b=C[k+1u];let c=C[k+2u];
  var pos=a.xyz;var norm=b.xyz;var ao=a.w;var albedo=c.rgb;
  let side=select(-1.0,1.0,a.x>0);
  let eye=c.w>=5 && c.w<=7;
  var emission=vec3f(0);
  // Recessed upper incisors. The aperture and the corners move with the lips.
  // Limit visibility to the gap so teeth never show through a sealed mouth.
  if(seed>=.135 && seed<.139){
    if(human<.01 || jaw.x<.025){return o;}
    let v=h(i,407u);let ux=h(i,408u)*2-1;
    let width=1+jaw.z;
    let x=ux*55*width;
    let arc=1-sm((abs(ux)*.65-.22)/.86);
    let tooth=abs(fract(ux*2.85)-.5);
    let fang=(1-sm(abs(abs(ux)-.72)/.155))*demon;
    let top=-230+87*jaw.y*arc;
    let deep=min(87*jaw.x*arc*.72,12+12*fang-7*tooth*tooth);
    let y=top-deep*v;
    o.p=ruota(vec3f(x,y,244-.003*x*x+jaw.w*78),up,g)*z;
    let visible=human*sm(jaw.x/.16)*sm((1-abs(ux))/.39);
    o.c=mix(ivory,brass,demon*.35);o.h=.001;
    o.o=.062*visible*(.22+.78*v)*(1-.55*sm((tooth-.38)/.12))*$bright;
    return o;
  }
  let horn=seed<.135;
  if(horn){
    if(demon<.001){return o;}
    let u0=h(i,321u);let u1=(1-sqrt(1-u0))*demon;
    let angle=h(i,322u)*2*PI;
    // Cubic taper, an outward sweep and a recurved ivory tip.
    let A=vec3f(178,224,151);let B=vec3f(425,310,170);
    let D=vec3f(433,484,-96);let E=vec3f(302,685,-130);
    let ab=mix(A,B,u1);let bd=mix(B,D,u1);let de=mix(D,E,u1);
    let p0=mix(ab,bd,u1);let p1=mix(bd,de,u1);
    let centre=mix(p0,p1,u1);
    let tangent=normalize(p1-p0);
    let axis=normalize(cross(tangent,vec3f(0,0,1)));
    let radial=axis*cos(angle)+cross(tangent,axis)*sin(angle);
    let groove=u1*147+1.25*sin(angle*3+u1*8);
    let wide=(1-u1)*(.93+.07*cos(groove)+.036*cos(angle*8+u1*7));
    let reflect=vec3f(side,1,1);
    pos=(centre+radial*(76*wide*sm(demon*3)))*reflect;
    norm=normalize(radial+tangent*(.18+.45*sin(groove)))*reflect;
    albedo=mix(vec3f(.29,.25,.23),ivory,.27+.65*u1);
    ao=.56+.25*cos(groove);emission=brass*.11*pow(max(0.0,cos(groove)),10)*demon;
  }else{
    let base=a.xyz;
    let x=abs(base.x);
    let front=sm((base.z-40)/120);
    let skin=face_skin(pos,norm,C[r],C[r+1u],jaw,act);
    let delta=skin.pos-base;
    let uv=vec3f(base.x*.00336,base.y*.00232,(base.z+48)*.003);
    let sphere=normalize(uv+vec3f(0,.248*sm(form/.32)*sm(1-abs(uv.y)*.71),0));
    let line=sin(65*asin(clamp(sphere.y,-.999,.999))+.68*sin(sphere.x*7+tt*.84)+energy*1.4);
    let speak=sm(form/.32);
    let aroundLips=front*(1-sm((x-75)/60))*(1-sm((abs(base.y+230)-46)/92));
    let ripple=sin(length(base.xy-vec2f(0,-230))*.042-tt*8);
    let surface=sphere*(391+line*1.8+energy*14*ripple+kick*7);
    let tiltEye=front*sm((base.y+35)/54)*(1-sm((base.y-135)/126));
    var sculpt=base;
    sculpt.x*=1+mask*.085;
    sculpt.y+=mask*(.08*base.y+.16*x)*tiltEye;
    sculpt.z+=mask*(26*tiltEye-15*front);
    // An angled brow ridge, swept ears and a descending chin, driven by the same surface.
    sculpt.y+=demon*((x-104)*.32*tiltEye-37*sm((-base.y-293)/141));
    sculpt.x*=1+demon*(.13*tiltEye-.15*sm((-base.y-210)/210));
    sculpt.z+=demon*(25*tiltEye+22*sm((-base.y-290)/110)*front);
    if(c.w==4){
      if(ball>.99 || side*sin(g)>.45){return o;}
      let a0=sm((base.y+70)/145);
      sculpt+=vec3f(side*110,130,0)*a0*a0*demon;
      ao*=human;
    }
    let lipPower=1+.46*ball;
    let spherical=surface+(delta*lipPower+vec3f(0,0,12))*aroundLips*speak;
    pos=mix(sculpt+delta,spherical,ball);
    let globeNormal=normalize(sphere+(skin.nor-b.xyz)*aroundLips*speak*.65);
    norm=normalize(mix(skin.nor,globeNormal,ball));
    let bevel=sm(1-abs(line))*.78;
    ao=mix(ao*skin.shadow,(.26+bevel)*(1-.84*aroundLips*speak*(1-skin.shadow)),ball);
    albedo=mix(mix(vec3f(1,.63,.24),albedo,human),cold,ball);
    let etch=abs(sin(.083*x+.025*base.y+sin(.023*base.y)*2.1));
    let inlay=mask*front*sm((base.y-113)/50)*sm((etch-.93)/.07);
    emission+=brass*inlay*.42;
    if(eye){
      // Gaze travels over the globe. Repaint the iris on the exposed surface only.
      let q=vec2f(base.x-side*108-11*$gaze,base.y-37-2*sin(tt*.49));
      let rad=length(q);
      let iris=1-sm((rad-19)/2.5);
      let pupil=1-sm((length(q*vec2f(1+demon*2,1))-(8.5+3*demon))/1.8);
      let gleam=1-sm(length(q-vec2f(-5.4,6.1))/5);
      albedo=mix(ivory,mix(vec3f(.20,.41,.42),brass,demon),iris)*(1-.995*pupil);
      let see=human*(1-sm((act.y-.4)/.55));
      ao*=mix(1,see,1-ball);
      emission+=(ivory*gleam*1.4+iris*(1-pupil)*(.14*cold+brass*demon*1.65))*see;
    }
    if(c.w==8){ao*=.12+.88*ball;}
    if(c.w==3){ao*=.5+.5*ball;}
    if(c.w==1){albedo=mix(albedo,vec3f(.7,.37,.21),human*.42);}
    let vein=abs(sin(.028*abs(pos.x)+.026*pos.y+1.65*sin(.044*pos.y+pos.x*.016)));
    let temple=sm((x-140)/95)*sm((base.y+210)/160);
    emission+=brass*(1-sm(vein/.095))*temple*demon*.65;
    albedo*=1-demon*.44;
  }
  pos+=sfera(i,54u)*1.12;
  if($loose>0){
    let pull=sm(clamp($loose*1.5-h(i,402u)*.5,0,1));
    pos=ruota(pos,up,pull*(1.9+pos.y*.006))+pull*sfera(i,404u)*(95+250*h(i,405u));
  }
  o.p=ruota(pos,up,g)*z;
  let N=ruota(norm,up,g);let V=normalize(p(2).xyz-o.p);
  let f=dot(N,V);if(f<.015){return o;}
  let di=max(0.0,dot(N,L));let H=normalize(V+L);
  let spec=pow(max(0.0,dot(N,H)),mix(19.0,68.0,mask))*(.36+1.35*mask+.39*demon)*$shine;
  let edge=pow(1-f,2.4)*$rim;
  let wet=vec3f(.52,.78,1)*edge*(.5+.5*max(-N.x,0.0));
  let faceLight=albedo*((1-$shade)+di*1.02+.044*N.y)*ao;
  let lit=faceLight+ao*(spec*ivory+wet)+emission;
  let strength=select(clamp(z*z*.34,.006,1.4),.38,cella)*$bright*sm(f*5);
  let color=max(vec3f(.001),lit);
  let intensity=max(max(color.r,color.g),color.b);
  o.c=color/intensity;o.h=.001;
  o.o=strength*intensity*select(1.0,sm(demon*3.0),horn);
  return o;
}`
