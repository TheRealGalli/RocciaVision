// A family of seeded ridges. Samples stay attached to the same part of the rock when the camera climbs.
export default {
 name:'summit',about:'A jagged peak with layered distant ridges. Keep one seed through a climb and a mirrored landscape.',
 camera:{distance:1710,lens:1230,y:115,tilt:6},light:{exposure:1.54,glow:.29,whiteGlow:.055},
 set:{seed:[7,'ridge identity'],peak:[995,'summit height'],base:[-365,'shore altitude'],width:[1080,'half width at sea level'],ridge:[.12,'lateral ridge lean'],crag:[.79,'rock relief'],snow:[.54,'snowline 0–1'],dawn:[.4,'light behind the peak'],strata:[1,'layers of rock'],signal:['kick','raking highlights']},
 wgsl:`fn summit_r(q:vec2f,seed:f32)->f32{
 var v=q;var r=0.;var amp=.57;
 for(var j=0;j<5;j++){
  let b=1.-abs(2.*no(v.x+seed,v.y)-1.);r+=amp*b*b;v=vec2f(v.x*1.77-v.y*1.02,v.x*1.02+v.y*1.77);amp*=.52;
 }return r;
}
fn w_summit(i:u32,P:u32)->R{
 var o:R;let seed=$seed;let u=h(i,561u);let far=select(0.,1.+floor(3.*h(i,565u)),u>.76);
 let x=gauss(i,562u)*(960.+far*560.);let z=(h(i,567u)-.5)*1730.;
 let w=max(100.,$width);let r=length(vec2f(x+z*$ridge+sin(z*.008)*48.,z*.79))/w;
 let q=vec2f(x+z*.37,z+far*120.)*.006;
 let a=summit_r(q,seed);let b=summit_r(q+vec2f(.032,0),seed);
 let m=max(.0,1.-r+(.46-a)*.45*$crag*sm(r*3.1));
 let alt=select(m,(.13+.66*a+.10*sin(.005*x+far))*(.86+.044*far),far>.5);
 let y=$base+alt*$peak;let line=.5+.5*cos(y*.24+x*.037+a*14.);
 let side=sm(.26-x*.0019+(a-b)*4.7);let rock=(.14+.86*side)*(.22+.78*a);
 let snow=sm((alt-$snow+.21*(a-.5))*6.)*(.25+.75*side);
 let edge=sm(alt*13.)*sm((865.-abs(z))*.012);
 let v=edge*(rock*(.18+.36*line*$strata)+snow*.51)*mix(1.,.12,sm(far));
 o.p=vec3f(x,y,z-far*940.);o.w=v*(.52+.53*snow);o.r=v*.43;
 o.k=v*$dawn*(.18+sm(alt*2.-.54)+far*.43)*(1.+$signal);return o;
}`
}
