// a land seen from just above it: the voice is born on the horizon as a range of mountains and comes toward you
export default{name:'terrain',about:'Low flight over a land of light. The mountains are the spectrum of the voice arriving from the horizon; kicks run away from you as a wave; a river of the main colour shows the way.',
 light:{exposure:1.35,tone:1,glow:.5,whiteGlow:.05},camera:{distance:1500,tilt:8,y:-170,lens:1000,roll:'2.5*sin(t*.31)'},
 set:{forward:[{speed:'150+190*voice+60*kick'},'distance flown, use {"speed":"..."} (100 calm, 500 fast)'],height:[640,'height of the mountains (150 dunes, 640, 1100 walls)'],valley:[330,'half width of the flat part you fly in (120 canyon - 900 plain)'],voice:[1,'how much of the mountains is the voice (0-1.6)'],land:[1,'mountains that stay when nobody sings (0-1.6)'],arrive:[900,'speed of the sound coming from the horizon, units a second (400-2500)'],
  lines:[30,'space between the lines of light (18 fine - 70 wide, 0 = only dust)'],winding:[1,'how much the valley bends (0-1.6)'],river:[1,'light of the river (0 = none, 2)'],wind:[1,'dust blown off the crests (0-2)'],wave:[1,'wave of the kick that runs on the ground (0-3)'],fog:[2700,'distance where the land fades (900 near - 5000 clear)'],mist:[.6,'low mist in the valley (0-2)'],colour:[.6,'main colour on the crests, second colour far away (0-1.5)'],ground:[200,'how far below the centre of the scene the valley lies'],fold:[0,'the land closes over you, 0 flat - 1 a pipe']},
 wgsl:`const TF=4400.0;
fn terrain_way(K:f32)->f32{return 330*sin(K*.00083)+150*sin(K*.00191+1.3);}
// coarse height is enough to know what hides what; the fine one adds the wrinkles
fn terrain_h(P:u32,x:f32,d:f32,fine:bool)->f32{let K=d+$forward;let a=abs(x);let va=max($valley,20.0);let m=.03+.97*sm((a-va*(.2+.5*no(K*.0016,3)))/(va*1.7));
 let n1=no(x*.0021+31,K*.0019);let r1=1-abs(2*n1-1);let te=tt-max(0.0,TF*.62-d)/max($arrive,50.0);let v=voce(te,clamp(pow(a/2300,.62),0,1)*.92+.03)*sm((TF*.62-d)/300+.6);
 var q=.62*$land*r1*r1*(.35+.65*n1)+$voice*v*v*(.32+1.05*n1);if(fine){let r2=1-abs(2*no(x*.0075+7,K*.0068)-1);q=q*(.80+.42*r2*r2)+.028*no(x*.021,K*.019)+.012*no(x*.07,K*.06);}else{q*=.90;}return $height*m*q+$wave*22*musica(tt-d/2400,0)*(.3+m);}
fn terrain_fold(x:f32,al:f32,wide:f32,f:f32)->vec2f{if(f<.002){return vec2f(x,al);}let R=wide/(PI*f);let a=x/R;let H=sin(a*.5);return vec2f((R-al)*sin(a),2*R*H*H+al*cos(a));}
fn w_terrain(i:u32,P:u32)->R{var o:R;let fo=$forward;let u1=pow(h(i,40u),.78);let c=p(2);let L0=floor(320*exp(u1*2.62)/60)*60;var d=fract(h(i,41u)-fo/L0)*L0;let kind=h(i,42u);let xw=min(L0*(MX/max(c.w,100.0)*1.2+.05)+190,3600);let xs=h(i,43u)*2-1;var x=xs*xw;let near=clamp(d/900,0,1);let grain=.45+2.6*pow(h(i,44u),9.0);
 let ends=sm((L0-d)/(.35*L0))*sm((d-25)/70);let ow=terrain_way(fo+260)*$winding;let fog=1/(1+pow(d/max($fog,100.0),3.2));let f=clamp($fold,0,1);var y=0.0;var w=0.0;var r=0.0;var k=0.0;var on=false;
 if(kind<.022){ // the river: three braided threads, the voice runs along them
  d=26*exp(h(i,45u)*5.1);let K=d+fo;let th=floor(h(i,46u)*3);x=70*sin(K*.0042+tt*.3)*.6+(2.5+d*.0016)*sin(K*.011+th*2.09)+gauss(i,47u)*(1.6+d*.0008);y=terrain_h(P,x,d,false)+7+2.5*cos(K*.011+th*2.09);let v=env(tt-d/2300);let e=$river*sm((TF-d)/1500)*(.45+.55*sm(d/260));r=e*(.05+.42*v*v+.26*musica(tt-d/2400,0))*grain*(.35+.65*step(.5,th));w=e*.05*v*grain;}
 else if(kind<.022+.06*min($wind,1.0)){ // wind: ribbons torn from the crests
  let s=500u+u32(h(i,45u)*230);let b1=h(s,1u);let b2=h(s,2u);let b3=h(s,3u);let e2=pow(h(i,46u),.75);d=fract(h(s,4u)-fo/3600)*3600+40;x=select(-1.0,1.0,b1>.5)*($valley*.8+1500*b2*b2);let a0=terrain_h(P,x,d,true);let q=corrente(vec3f(x+(200+760*b3)*e2*(sin(tt*.3)*.4+.9),d+fo+120*e2*(b2-.3),a0+5+(70+260*b3)*e2*e2),.0040,190*e2,tt*.16,2);x=q.x+gauss(i,47u)*(1+14*e2);d=q.y-fo;y=q.z+gauss(i,50u)*(1+14*e2);
  w=1.5*$wind*pow(1-e2,.8)*sm(e2*12)*sm(a0/max($height,1)*3.2-.3)*sm((3640-d)/900)*fog*clamp(1100/max(d,1.0),.3,1);r=w*.5*$colour*musica(tt-d/2400,4);}
 else if(kind<.10+.07*min($mist,1.0)){ // mist: lies in the valley, lifts when the voice is loud
  let e=h(i,45u);x*=.62;let K=d+fo;let n=no(x*.0032+tt*.05,K*.0026);y=terrain_h(P,x,d,false)*.7+12+(40+190*n)*e*e*(1+.6*env(tt-d/2300));w=.42*$mist*sm(n*2.4-.7)*(1-e*.7)*ends*fog;k=w*.7*$colour;w*=.8;}
 else{ // the land: half the points lie on lines, half are soil between them
  var dz=$lines;if(L0<1000){dz*=.5;}let row=h(i,48u)<.56&&dz>.5;if(row){d=round((d+fo)/dz)*dz-fo+gauss(i,49u)*(.5+d*.0006);}on=true;let K=d+fo;let al=terrain_h(P,x,d,true);y=al;
  let sl=(al-terrain_h(P,x+16,d,true))/22;let bk=(al-terrain_h(P,x,d+24,true))/60;let lu=.30+1.3*sm(.40+sl+bk);let v=clamp(al/max($height,1),0,1.2);let cut=.25+.75*sm(no(x*.006+3,K*.09)*2.6-.75);
  let base=mix(.92,1.05,sm(d/1900));w=base*ends*fog*lu*(select(.30,.95*cut,row)+1.0*v)*grain*(1+.8*$wave*musica(tt-d/2400,0)*(.35+v));let edge=sm((1-abs(xs))*5);w*=edge;
  let hot=sm(v*2.6-.55);r=w*$colour*hot*(.25+2.2*musica(tt-d/2400,4)+.8*env(tt-d/2300));k=w*$colour*1.1*(1-fog);w*=1-.35*min(1.0,$colour*hot);}
 let X=x+(terrain_way(d+fo)*$winding-ow)*(1-f);let wide=2600.0;let q=terrain_fold(x,y,wide,f);o.p=vec3f(q.x+X-x,q.y-$ground*(1-.2*f),1500-d);
 // outside the picture: no more sums
 let v=o.p-c.xyz;let z=dot(v,p(5).xyz);if(z<10||abs(dot(v,p(3).xyz))*c.w>z*(MX+60)||abs(dot(v,p(4).xyz))*c.w>z*(MY+60)){return o;}
 // the near ridges hide the far ones
 if(on&&d>120&&f<.35){let ld=1500-c.z;let lx=c.x+ow;let ly=c.y+$ground;var vis=1.0;for(var n=1;n<8;n++){let e=f32(n)/8.2;let g=e*e*.6+e*.4;let D=mix(d,ld,g);if(D<20){break;}let xx=mix(x+terrain_way(d+fo)*$winding,lx,g)-terrain_way(D+fo)*$winding;if(mix(y,ly,g)<terrain_h(P,xx,D,false)-7){vis=0;break;}}vis=mix(vis,1.0,sm(f*3));w*=vis;r*=vis;k*=vis;}
 o.w=w;o.r=r;o.k=k;return o;}`}
