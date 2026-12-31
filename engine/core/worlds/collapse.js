// everything falls: threads that spiral into one point and vanish
export default{name:'collapse',about:'A whirlpool of matter that falls in threads toward the centre and is swallowed, down to real black. "fall" is the story: 0 endless whirlpool, 1 nothing left. After it, cut to a birth ("blackhole" with born, or "bloom").',
 light:{exposure:1.35,tone:1,glow:'.55+.30*kick',whiteGlow:.08},camera:{distance:1900,tilt:40,turn:{speed:'5',from:-10}},common:{roll:16},
 set:{fall:['smooth(.10,1.01,p)','0 whirlpool that never ends, 1 all swallowed, black; by default it follows the act'],radius:[1900,'how far the matter comes from (900-3000)'],threads:[46,'big threads (12 ropes - 90)'],flow:[{speed:'.035+.06*kick'},'matter that slides inward, use {"speed":"..."}'],spin:[{speed:'.28+.25*kick'},'rotation of the whole, radians, use {"speed":"..."}'],twist:[1.7,'how much the threads wind (0 straight rays - 4)'],funnel:[360,'depth of the well in the centre (0 flat - 1200)'],thick:[.03,'thickness (0-0.4)'],
  eye:[60,'dark centre, radius (0-400)'],halo:[.06,'share that falls from every side instead of along the disc (0-1)'],pull:[1,'the kick: a wave of light that runs inward and pulls (0-2.5)'],voice:[1,'the voice lifts and lights the threads (0-2.5)'],curl:[60,'smoke in the threads (0-300)'],colour:[.6,'how much main colour (0-1)']},
 wgsl:`
fn w_collapse(i:u32,P:u32)->R{var o:R;let c=$fall;if(c>=1){return o;}let x=fract(h(i,50u)-$flow);let r0=$radius*pow(x,.6);let hal=h(i,51u)<$halo;let N=max(3.0,floor($threads));
 // two families: ropes and the finer threads between them
 let fam=h(i,52u);let M=select(N,N*3.4,fam>.55);let tn=floor(h(i,53u)*M);let T0=u32(tn)+select(0u,500u,fam>.55);let wi=select(.10,.05+.62*pow(h(i,54u),4.0),fam<.42);let lr=log(max(r0,8)/$radius);
 var a=(tn+.5+gauss(i,55u)*wi)/M*2*PI+(no(lr*1.9+f32(T0)*7.3,2)-.5)*.42+(h(T0,56u)-.5)*4/M;a+=-$twist*lr*(1+.12*(h(T0,57u)-.5))+$spin;
 let z=clamp(c*1.27+.10*lr*.5-.17*h(T0,58u)-.025*h(i,59u),0,1);let s=.12*z*z+.88*pow(z,3.6);let f=pow(max(1-s,0),1.15);a+=4.6*s+z;
 let kt=tt-($radius-r0)/1700;let kc=musica(kt,0)*$pull;let cre=kc*kc*kc;let v=voce(tt-r0/1300,abs(fract(a/PI*1.5)*2-1)*.9+.03);let v2=v*v*$voice;let ro=r0*f*(1-.055*(kc-.5*musica(kt-.1,0)*$pull));
 var y=gauss(i,60u)*r0*$thick*(.35+h(T0,61u))+v2*85*sm(r0/600)+kc*30*sm(r0/400);y=y*f*(1-.75*s);y-=$funnel*exp(-ro/($radius*.20))*(1-.8*s);
 o.p=vec3f(cos(a)*ro,y,-sin(a)*ro);if(hal){let d=sfera(i,62u);let q=ruota(d*r0*f,vec3f(0,1,0),(4.6*s+z)*(1-abs(d.y)));o.p=q;}
 if($curl>0){o.p=corrente(o.p,.0021,$curl*sm(ro/420),tt*.10,2);}
 let nx=no(f32(T0)*5.1,lr*3.4-$flow*9);let sp=(1-sm((s-.988)/.012))*(1-sm((c-.955)/.045))*sm((1-x)*7)*sm((ro/max(1.0,$eye)-.55)*1.2+select(0.0,1.0,$eye<=0));
 let near=pow(clamp($radius*.32/max(r0,60),.35,3.4),.85);var l=(.10+1.05*sm((nx-.38)/.30))*(.32+1.5*v2+.5*kc+1.3*cre)*(.35+1.9*pow(h(T0,63u),3.0))*(.42+4.6*pow(h(i,64u),7.0))*near*(1+1.2*s)*pow(max(1-s,.02),1.15)*sp;l*=select(1.0,1.15,fam<.42);if(hal){l*=.45;}
 l*=1458000.0*U*U/f32(NP)/(1+2.2*sm(c*2-1)*sm(1-ro/260));let hot=sm(near*.42-.15);let two=h(T0,65u)<.22;let cc=l*(.35+1.0*$colour)*(1-.35*hot);o.w=l*(.22+.5*hot+.4*(1-$colour)+.35*cre);o.r=select(cc,cc*.3,two);o.k=select(cc*.08,cc*.9,two);return o;}`}
