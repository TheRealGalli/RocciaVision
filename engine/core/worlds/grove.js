// Analytic point samples. Branch and leaf addresses are independent of frame time and screen size.
export default {
 name:'grove',about:'Living grove. Seeded crown architecture, riverbanks, leaf blades, blossoms, growth, wind and airborne seeds.',
 set:{seed:[51,'integer grove identity'],trees:[27,'1–200, first tree at origin'],grow:[1,'0–1, roots to leaf tips'],wind:[.7,'0–2, bending and leaf flutter'],bloom:[.23,'flower fraction 0–1'],spread:[.65,'0 upright to 1 wide'],leaves:[.68,'fraction 0–1'],scaleLeaf:[1,'blade size .2–3'],lightLeaf:['.5+.25*energy','backlight'],drift:[0,'lift the seeds off the tips 0–1'],floorY:[-460,'root altitude'],heightTree:[1,'.1–2.5'],fronds:[0,'palm habit 0–1']},
 camera:{distance:1750,lens:1400,y:-70,turn:'-13+26*p'},light:{exposure:1.55,glow:.31,whiteGlow:.04},
 wgsl:`
fn grWind(x:vec3f,t:f32,w:f32)->vec3f{
 let gust=.74*sin(t*1.41+x.z*.004+x.x*.002)+.26*sin(2.33*t-x.x*.007);
 return w*vec3f(26.*gust,2.*gust,8.*sin(t+x.x*.006));
}
fn w_grove(i:u32,P:u32)->R{
 var o:R;
 let id=select(0u,1u+u32(h(i,440u)*max(0.,floor(clamp($trees,1.,200.))-1.)),h(i,441u)>.31&&$trees>=2.);
 let seed=id*2917u+u32(abs($seed)*127.)+71u;
 let center=id==0u;
 let side=select(-1.,1.,(id&1u)>0u);
 let a=h(seed,1u);
 let x=select(side*(358.+1430.*a*a),0.,center);
 let z=select(1430.-4820.*h(seed,6u),0.,center);
 let origin=vec3f(x,$floorY+min(abs(x)*.12,147.),z);
 let size=select(.44+.58*h(seed,7u),1.,center)*clamp($heightTree,.1,2.5);
 let palm=clamp($fronds,0.,1.);
 let wind=clamp($wind,0.,2.);
 let branch=u32(h(i,442u)*8192.);
 let leaf=h(i,443u)<clamp($leaves,0.,1.);
 let layer=select(min(7u,u32(8.*pow(h(i,444u),.71))),7u,leaf);
 let progress=clamp(($grow-.17*h(seed,17u)*select(1.,0.,center))*10.1-f32(layer),0.,1.);
 if(progress<.001){return o;}
 var node=seed;
 var root=origin;
 var d=normalize(vec3f(.13*(a-.5),1.,.11*(h(seed,5u)-.5)));
 var len=mix(247.,460.,palm)*size;
 var radius=26.*size;
 for(var j=0u;j<8u;j++){
  if(j>0u){
   let child=(branch>>(j-1u))&1u;
   let az=mix(6.283185*h(node,45u)+3.141593*f32(child),f32(branch%17u)*2.39996,palm);
   node=node*2u+child;
   if(j==1u&&palm>.5){node+=101u*(branch%17u);}
   let radial=vec3f(cos(az),0.,sin(az));
   let openness=clamp($spread,0.,1.);
   let split=(.34+.67*openness)*(.41+.54*h(node,38u));
   let axis=normalize(cross(d,radial)+vec3f(.00001));
   let fork=normalize(ruota(d,axis,split)+vec3f(0.,.26-.16*openness,0.));
   let ray=select(normalize(d+radial*.27-vec3f(0.,.242,0.)),normalize(radial+vec3f(0.,.53,0.)),j==1u);
   d=normalize(mix(fork,ray,palm));
  }
  if(j==layer){break;}
  root+=len*d;
  len*=select(mix(.757,.89,palm),mix(.8,.21,palm),j==0u)*(.90+.20*h(node,35u));
  radius*=.682;
 }
 let up=normalize(cross(d,vec3f(.003,.051,1.)));
 let across=cross(up,d);
 let u=h(i,445u)*progress;
 let az=6.283185*h(i,446u);
 let normal=up*cos(az)+across*sin(az);
 var point=root+d*len*u+normal*radius*(1.-.318*u);
 let facing=clamp(dot(normal,vec3f(-.83,.21,.53)),0.,1.);
 let grain=.48+.52*h(i,449u);
 let lum=(.41+.52*pow(f32(layer)/7.,1.5))*grain*progress*(.4+1.65*facing);
 o.w=lum*.75;o.r=lum*.67;o.k=lum*.39;
 if(leaf){
  // A leaf starts at a fixed petiole. All samples of a blade share its midrib and hinge.
  let idx=node*31u+u32(h(i,450u)*12.);
  let phi=6.28318*h(idx,451u);
  let blossom=h(idx,452u)<$bloom;
  let petal=floor(6.*h(i,453u));
  let theta=phi+select(0.,petal*1.04719755,blossom);
  let flap=wind*(.19*sin(4.31*tt+phi)+.11*sin(7.*tt+root.x*.11));
  let r=vec3f(cos(theta),0.,sin(theta));
  let v=vec3f(-sin(theta),0.,cos(theta));
  let tip=normalize(r+vec3f(0.,.88*h(idx,455u)-.18+flap,0.)+d*.35);
  let s=h(i,456u);
  let l=clamp($scaleLeaf,.2,3.)*size*(32.+39.*h(idx,457u))*progress;
  let width=pow(max(0.,sin(PI*s)),.68);
  let cut=h(i,458u)*2.-1.;
  let edge=abs(cut);
  let midrib=exp(-abs(cut)*31.);
  let vein=pow(.5+.5*cos(s*53.-edge*5.),9.);
  let bow=vec3f(0.,(.22-.38*s+.066*edge)*s,0.);
  let hinge=root+d*len*(.34+.66*h(idx,462u))*progress;
  point=hinge+l*(tip*s+v*cut*width*mix(.227,.105,palm)+bow)*select(1.,.55,blossom);
  let amount=clamp($drift*1.4-.4*h(idx,464u),0.,1.);
  point+=amount*vec3f(417.*sin(tt*.46+phi)+162.*amount,740.+940.*h(idx,465u),750.*cos(phi+.4*tt));
  let lit=(.19+.81*pow(.5+.5*cos(theta+flap+.64),2.))*(.45+1.6*$lightLeaf);
  let light=progress*grain*lit*(.16+.2*midrib+.095*vein+.14*edge*edge);
  o.w=light*(.17+.27*midrib);o.r=light*select(1.,.22,blossom);o.k=light*select(.04+pow(h(idx,467u),5.)*.9,2.,blossom);
 }
 let above=max(0.,(point.y-origin.y)/(850.*size));
 o.p=point+grWind(point,tt,wind)*above*above*size;
 let depth=select(.64*clamp(1.+z*.00019,.36,1.2),1.,center);
 o.w*=depth;o.r*=depth;o.k*=depth;
 return o;
}`
}
