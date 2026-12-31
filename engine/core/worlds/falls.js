export default {
 name:'falls',about:'Water threads between two worlds. Let gravity run backwards, twist into a vortex or separate into spray.',
 camera:{distance:1490,lens:1160,turn:'32*p',tilt:'-10+30*p'},light:{exposure:1.41,glow:.38},
 set:{threads:[86,'number of streams'],rise:[{speed:'190+150*energy'},'travel distance, negative for rain'],width:[390,'radius'],height:[2260,'full vertical span'],twist:[1.2,'revolutions'],neck:[.6,'pinch in the waist'],spray:[44,'width of droplets'],flow:[58,'turbulence'],flash:['kick','ripple triggered by music']},
 wgsl:`fn w_falls(i:u32,P:u32)->R{
  var o:R;let n=max(1.,floor($threads));let j=min(u32(n-1.),u32(h(i,750u)*n));let height=max($height,10.);
  let t=fract(h(i,753u)+$rise*(.72+.34*h(j,756u))/height);
  let u=(t-.5)*2.;let a=h(j,755u)*2.*PI+u*$twist*PI+tt*.11;
  let r=(.59+.42*h(j,757u))*$width*(1.-$neck*(1.-u*u));let y=u*height*.5;
  let b=pow(h(i,761u),4.);let s=$spray*(.04+1.6*b);
  let p0=vec3f(cos(a)*r,y,sin(a)*r)+s*sfera(i,758u);
  o.p=corrente(p0,.0027,$flow,tt*.18,2);
  let w=sm((1.-abs(u))*6.)*(.052+.27*h(j,759u))*(.32+.8*b)*(1.+$flash*sm(1.-abs(u)*3.));
  o.w=w*.59;o.r=w*(1.-t);o.k=w*t;return o;
 }`
}
