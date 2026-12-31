// Seven physical bays, extending from +2 to -5 bay lengths along Z.
// The nave recalls the clustered piers and twelve-petal tracery of Trittico 14.
// A point keeps one bay, one architectural element and its recursive address.
export default {
 name:'room',
 about:'A walkable nave, coffered hall and offset labyrinth. Recursive window openings, pointed ribs and stone tiles respond to a travelling impulse. Move the camera down -Z through the clear central aisle.',
 camera:{distance:1750,lens:900,turn:0,tilt:0,z:'-2900*smooth(0,1,p)'},
 light:{exposure:1.55,glow:.31,whiteGlow:.055,tone:.9},
 set:{
   form:[0,'0 cathedral, 1 square hall, 2 alternating labyrinth. Intermediate values bend the same ribs'],
   width:[1780,'internal width, 600–6000 units'],
   height:[1800,'floor to crown, 600–6000. Floor Y is -0.36 times height'],
   bay:[1100,'depth of each of seven bays, 400–4000. Aisle along -Z'],
   levels:[4,'0–6 recursive levels in walls, altar screen and ceiling'],
   recess:[1,'0–2 depth of stepped coffers and embrasures'],
   opening:[.7,'0.3–0.9 fraction of the width between pillars'],
   floor:[1,'floor brightness, set to 0 for an independent floor layer'],
   wave:[1,'0–2 strength of the travelling kick'],
   speed:[1500,'speed from the centre of the floor, units per second'],
   voice:[.4,'0–2 vocal spectrum resonating in the ribs'],
   loose:[0,'0–1 release and reassemble without changing point IDs'],
   bright:[1,'0–5 light of the entire architecture']
 },
 wgsl:`
// Address a surviving cell of the carpet directly rather than discarding
// particles that land in a window. Each smaller frame is set further back.
fn roomPanel(id:u32,uv:vec2f,levels:f32)->vec4f {
  var point=uv;
  var relief=0.;
  var edge=0.;
  for(var j=6u;j>0u;j--){
    let f=sm(levels-f32(j-1u));
    if(f<=0.){continue;}
    let n=min(7u,u32(8.*h(id,649u+j)));
    let m=n+select(0u,1u,n>=4u);
    let tile=vec2f(f32(m%3u),f32(m/3u))-1.;
    let side=max(abs(point.x),abs(point.y));
    let frame=sm((side-.435)*15.);
    relief=relief*(1.-f*(2./3.))+f*(.036+.072*abs(tile.x*tile.y))*(1.-frame);
    edge=edge*(1.-f*.55)+frame*f;
    point=mix(point,(point+tile)/3.,f);
  }
  return vec4f(point,relief,edge);
}
fn w_room(i:u32,P:u32)->R {
  var o:R;
  let width=clamp($width,600.,6000.);
  let height=clamp($height,600.,6000.);
  let bay=clamp($bay,400.,4000.);
  let levels=clamp($levels,0.,6.);
  let recess=clamp($recess,0.,2.);
  let half=.5*width;
  let low=-.36*height;
  let hall=sm($form);
  let maze=sm($form-1.);
  let span=half*clamp($opening,.3,.9);
  let gate=span*(1.-.39*maze);
  let b=min(6u,u32(7.*h(i,603u)));
  let start=(2.-f32(b))*bay;
  let signX=select(-1.,1.,h(i,604u)<.5);
  let center=select(-1.,1.,(b&1u)==0u)*.31*span*maze;
  let a=h(i,605u);
  let v=h(i,606u);
  let s=h(i,607u);
  let j=h(i,608u);
  let group=h(i,609u);
  var q=vec3f(0.);
  var brightness=1.;
  var accent=.2;
  var resonant=0.;
  if(group<.23){
    // Slabs are raised as complete units. A continuous front can pass into
    // adjacent walls. The very edge of each joint catches the side light.
    q=vec3f((a-.5)*width,low,start-v*bay);
    let tile=vec2f(a*10.,(f32(b)+v)*6.);
    let margin=abs(fract(tile)-.5);
    let joint=sm((max(margin.x,margin.y)-.44)*17.);
    let alternate=fract(.5*(floor(tile.x)+floor(tile.y)))*2.;
    brightness=(.095+.84*alternate+1.6*joint)*clamp($floor,0.,4.);
    accent=.13;
  }else if(group<.58){
    // Square panel or curved vault. The empty centres of the panels form
    // skylights. Coordinates run all the way to the adjacent bay.
    let f=roomPanel(i,vec2f(a,v)-.5,levels);
    if(group<.45){
      q=vec3f(signX*(half+recess*f.z*bay),low+(.5+f.y)*height,start-(.5+f.x)*bay);
      brightness=(.39+.98*f.w)*select(.62,1.,signX>0.);
    }else{
      let vault=.37*(1.-hall)*pow(abs(f.x)*2.,2.);
      q=vec3f(f.x*width,low+height*(1.-vault+recess*f.z*.56),start-(.5+f.y)*bay);
      brightness=.29+.88*f.w;
    }
    accent=.46;
  }else if(group<.89){
    // Fluted piers and transverse ribs. A family of ribs spans each bay
    // diagonally. In the labyrinth these same points open into staggered walls.
    let theta=a*PI*2.;
    let ridge=cos(theta*10.);
    let spring=mix(.50,.83,hall)*height;
    let foot=sm((.105-v)*19.)+sm((v-.93)*22.);
    let r=(.027+.006*ridge+.022*foot)*min(width,height);
    var x=signX*gate;
    var y=v*spring;
    var z=start-bay;
    if(group>.746){
      x=signX*gate*mix(1.-v*v,1.-v,hall);
      y=mix(spring,height*.956,mix(v,1.,hall));
      let cross=select(0.,1.,s<.47);
      z+=cross*bay*v*.5*(1.-hall);
      x+=signX*r*.5*cos(theta);
      y+=r*.48*sin(theta);
      z+=r*.37*cos(theta);
      brightness=.39+.66*abs(cos(theta));
    }else{
      x+=r*cos(theta);
      z+=r*sin(theta);
      brightness=.37+.7*pow(abs(ridge),6.)+.49*foot;
    }
    if(j<.51){
      let arch=select(0.,1.,group>.746);
      x=mix(x,signX*half-center,(1.-arch)*s*maze);
      y=mix(y,height,arch*s*maze);
    }
    q=vec3f(x+center,y+low,z);
    resonant=1.;
    accent=.24;
  }else{
    // One tracery pattern distributed across the real side openings and
    // the end wall. Petals turn into nested square frames in the hall.
    let theta=2.*PI*a;
    let ray=vec2f(cos(theta),sin(theta));
    let petal=.21+.63*abs(cos(6.*theta));
    let arc=select(petal,.96,v<.28);
    let square=select(.65,1.,v<.48)/max(abs(ray.x),abs(ray.y));
    let xy=ray*(mix(arc,square,hall)+.042*(s-.5));
    if(j<.68){
      let uv=xy*min(height,bay)*.164;
      q=vec3f(signX*(half+recess*bay*.16),low+height*.5+uv.y,start-bay*.5+uv.x);
      brightness=1.16;
    }else{
      let uv=xy*min(half,height*.43)*.64;
      q=vec3f(uv.x,low+height*.43+uv.y,-5.08*bay);
      brightness=.44;
    }
    resonant=1.;
    accent=.72;
    if(j>.9){
      let f=roomPanel(i,vec2f(a,v)-.5,levels);
      q=vec3f(width*f.x,low+height*(.5+f.y),-bay*(5.2+recess*f.z));
      brightness=.08+.21*f.w;
    }
  }
  let signal=q-vec3f(0.,low,0.);
  var origin=signal;
  if(group<.23){
    let step=vec2f(width/10.,bay/6.);
    let tile=(floor(q.xz/step)+.5)*step;
    origin=vec3f(tile.x,0.,tile.y);
  }
  let past=tt-length(origin)/clamp($speed,100.,12000.);
  let hit=clamp($wave,0.,2.)*musica(past,0);
  let throat=resonant*clamp($voice,0.,2.)*voce(past,signal.y/height);
  let lift=hit-.5*clamp($wave,0.,2.)*musica(past-.13,0);
  let floorPoint=group<.23;
  let wallSide=select(signX,sign(q.x),group>=.89);
  q.y+=min(height,1800.)*(select(.011,.036,floorPoint)*lift+.018*throat);
  q.x+=wallSide*select(0.,1.,!floorPoint)*min(width,1800.)*.014*lift;
  let release=clamp($loose,0.,1.);
  if(release>0.){
    q+=sfera(i,613u)*(.03+.25*s)*width*release;
    q=corrente(q,.0016,221.*release,.12*tt,2);
  }
  o.p=q;
  let worldQ=giro(q*p(P+1u).y,p(P+3u).xyz)+p(P+2u).xyz;
  let distanceToEye=length(p(2).xyz-worldQ);
  let attenuation=1./(1.+pow(distanceToEye/(2.4*bay),3.1));
  let grain=.54+1.84*pow(h(i,616u),5.);
  let energy=brightness*attenuation*grain*clamp($bright,0.,5.);
  o.w=energy*(.46+.47*throat+.32*hit);
  o.r=energy*(accent+.65*hit);
  o.k=energy*(.08+.39*throat);
  return o;
}`
}
