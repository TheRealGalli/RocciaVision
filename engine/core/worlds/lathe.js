// Radius profile sampled at eight heights. A single axis can turn hardware, vessels and chess pieces.
export default {
 name:'lathe',about:'Turn eight radius samples around an axis. Use for vessels, engine bells, rockets and chess pieces.',
 camera:{distance:1700,tilt:7,lens:1520},light:{exposure:1.37,glow:.26},
 set:{...Object.fromEntries([126,95,115,115,114,106,65,1].map((v,i)=>['r'+i,[v,'radius at height '+i+'/7']])),
 ...Object.fromEntries(Array.from({length:6},(_,i)=>['u'+(i+1),[(i+1)/7,'increasing axial position 0–1 for the corresponding radius']])),
 ovalRadius:[0,'positive for an analytic ellipsoid of revolution, overrides radial samples'],boosters:[0,'0 single shell, 1 pair of side boosters'],height:[850,'height along the axis'],facets:[36,'sides 3–128'],spin:[{speed:'.38+.24*kick'},'axial rotation in radians'],bands:[15,'horizontal grooves'],jet:[0,'exhaust length'],thrust:['kick','engine brightness']},
 wgsl:`fn w_lathe(i:u32,P:u32)->R{
 var o:R;let rs=array<f32,8>($r0,$r1,$r2,$r3,$r4,$r5,$r6,$r7);
 let t=h(i,551u)*.99999;let a=h(i,552u)*2.*PI;let knots=array<f32,8>(0.,$u1,$u2,$u3,$u4,$u5,$u6,1.);
 var index=0;
 for(var j=1;j<=6;j++){if(t>=knots[j]){index=j;}}
 let f=clamp((t-knots[index])/max(.000001,knots[index+1]-knots[index]),0.,1.);
 let radius=select(max(0.,mix(rs[index],rs[index+1],f)),2.*$ovalRadius*sqrt(max(0.,t*(1.-t))),$ovalRadius>0.);let half=PI/clamp(floor($facets),3.,128.);
 let theta=a+$spin;let face=theta-(fract(a/(2.*half))-.5)*2.*half;
 let r=radius*cos(half)/cos(theta-face);
 let v=vec2f(cos(theta),sin(theta));
 let key=pow(max(0.,cos(face-2.17)),5.)+.16*pow(max(0.,cos(face+.26)),9.);
 let edge=sm((fract(t*$bands)-.93)*17.);let j=h(i,555u);
 let light=(.012+.2*key+.073*edge)*(.3+j)*max(.12,radius/max(9.,max($ovalRadius,max($r0,$r3))*1.20));
 o.p=vec3f(v.x*r,(t-.5)*$height,v.y*r);o.w=light*.83;o.r=light*.47;o.k=light*edge;
 if($jet>0.&&h(i,553u)<.24){
 let q=pow(t,1.25);let flame=corrente(vec3f(v.x*j*$r0*.55,-q*$jet,v.y*j*$r0*.55),.015,q*88.,tt,2);
 o.p=flame-vec3f(0,$height*.5,0);o.w=.084*(1.-q);o.k=.4*(1.-q)*(.57+$thrust);o.r=.08*q;
 }
 if($boosters>.5){let slot=h(i,558u);if(slot<.46){
  let side=select(-1.,1.,slot>.23);
  o.p=vec3f(o.p.x*.71+side*max(1.,$r0)*1.75,(o.p.y+$height*.5)*.72-$height*.5,o.p.z*.71);
  o.w*=.69;o.r*=.76;
 }}return o;
}`
}
