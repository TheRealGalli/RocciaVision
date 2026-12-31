// Directional trochoidal waves. Move a shared patch of water along z without reseeding its crests.
export default {
 name:'swell',about:'A low ocean of moving points. Bend the horizon into a cylinder, flip a second sea overhead or freeze both at the same instant.',
 camera:{distance:1250,lens:960,y:160,tilt:6},light:{exposure:1.55,glow:.46,whiteGlow:.08},
 set:{run:[{speed:'190+85*energy'},'distance travelled'],clock:['T','wave time in seconds'],amplitude:[68,'height of crests'],length:[400,'primary wavelength'],chop:[.62,'horizontal displacement 0–1'],curl:[0,'bend across the view, 0 flat to 1 arch'],foam:[1,'whitecaps'],glint:[.1,'sun direction, -1 to 1'],pulse:['kick','sparkle on accents'],detail:[1,'ripple brightness']},
 wgsl:`fn w_swell(i:u32,P:u32)->R {
 var o:R;let u=h(i,211u);let z0=h(i,212u)*5400.0;
 let z=fract((z0-$run)/5400)*5400;let x=(u-.5)*4100;
 let q=vec2f(x,z0);var off=vec2f(0);var elev=0.;var slope=vec2f(0);
 let speed=$clock;let l=max($length,35.);
 for(var j=0;j<5;j++){
   let f=f32(j);let k=(6.28318/l)*exp2(.83*f);let a=sin(f*13.4+5.9)*.95;
   let dir=vec2f(sin(a),cos(a));let phase=k*dot(q,dir)+sqrt(k*520.)*speed+f*7.;
   let amp=exp2(-1.04*f)*.62;elev+=amp*sin(phase);off+=dir*amp*cos(phase);
   slope+=dir*cos(phase)*amp*k*48.;
 }
 let a=$amplitude;let crest=sm((elev-.28)*2.1);let fine=fb(x*.023,z0*.087+speed);
 o.p=vec3f(x+off.x*a*$chop,a*elev+$curl*x*x*.00059+fine*5,1100-z-off.y*a*$chop);
 let sunspot=exp(-abs(x/max(z,320.)-$glint+slope.x*.31)*10.);
 let edge=sm(z/370.)*sm((5400-z)/700.)*sm((2050-abs(x))/400.);
 let lum=edge*(.49+.76*pow(z/5400,1.3)+1.77*exp(-z/950.));
 let line=pow(max(0.,1.-abs(slope.y-.12+fine*.31)),10.);
 let silver=lum*(.023+.24*line*$detail+.60*crest*fine*$foam);
 o.w=silver*(.2+.6*crest);o.r=silver*.58;
 o.k=lum*sunspot*(line*1.35+.24*crest)*(.9+1.7*$pulse);return o;
}`
}
