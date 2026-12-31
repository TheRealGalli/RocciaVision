// Binary branch addresses share each ancestor. Wind is evaluated at joints, never on a detached leaf.
export default {
 name:'arbor',about:'Branching structures for trees, coral and lightning. Deterministic parent joints, staged growth and bending.',
 camera:{distance:1650,lens:1390,y:25,turn:'-14+28*p'},light:{exposure:1.35,glow:.3},
 set:{seed:[5,'branch identity'],generations:[8,'levels 1–10'],reach:[324,'trunk length'],ratio:[.74,'length retained at each fork'],fork:[.62,'fork angle in radians'],grow:[1,'growth fraction'],wind:[.08,'sway in radians'],leaves:[.6,'canopy density'],spark:['voice','tips catching light']},
 wgsl:`fn w_arbor(i:u32,P:u32)->R{
 var o:R;let n=clamp(floor($generations),1.,10.);let b=min(n-1.,floor(pow(h(i,333u),.68)*n));
 let path=u32(h(i,335u)*1024.);var root=vec3f(0,-510,0);var d=vec3f(0,1,0);var len=$reach;
 var addr=u32(abs($seed)*71.)+1u;var radius=17.;let grow=clamp($grow*n-b,0.,1.);
 for(var j=0;j<10;j++){
  let k=f32(j);if(k>b){break;}
  if(j>0){
   let sign1=(path>>u32(j-1))&1u;let side=f32(sign1)*2.-1.;
   let phi=h(addr,6u)*6.283+1.6*k;addr=addr*2u+sign1;
   let axis=normalize(cross(d,vec3f(cos(phi),.003,sin(phi)))+vec3f(.0001));
   d=normalize(ruota(d,axis,$fork*side*(.66+.6*h(addr,7u)))+vec3f(0,.15,0));
  }
  d=ruota(d,vec3f(0,0,1),sin(tt*1.13+.32*k+2.*h(addr,1u))*$wind*(.18+.09*k));
  if(k<b){root+=d*len;len*=clamp($ratio,.3,.91);radius*=.69;}
 }
 let t=h(i,337u)*grow;let leaf=b>=n-2.&&h(i,338u)<$leaves;
 let rad=select(max(.5,radius)*(1.-.35*t),24.*pow(h(i,340u),.35),leaf);
 o.p=root+len*d*t+rad*sfera(i,343u);
 let a=sm(grow*7.)*(.013+.18*pow((b+1.)/n,2.1))*(.4+h(i,345u));
 o.w=a*.44;o.r=a*.68;o.k=select(.0,a*(.8+$spark),leaf);return o;
}`
}
