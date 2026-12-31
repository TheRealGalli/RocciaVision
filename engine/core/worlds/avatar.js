// A calibrated frontal photograph on a shallow 3D shell. The rest projection
// lies on the source rays. All articulations use the model world's voice clock.
import {avatarRig} from '../avatar-rig.js'
import {compileFace,sampleFace} from '../face.js'
import {faceRows} from '../face-rig.js'
const tracks=new WeakMap()
export default {
  name:'avatar',color:true,takes:['scene','face'],
  about:'A frontal photo with 14 landmarks, a hinged jaw, lips, lids and brows. Use the face tool and guide. Coordinates and left/right are as viewed.',
  light:{exposure:1,tone:0,glow:0,whiteGlow:0},
  set:{
    articulation:[1,'vowel strength 0..1'],relief:[1,'depth of the head 0..1'],
    drive:[1,'blend the whole performance 0..1'],gaze:[0,'horizontal eye direction -1..1'],
    blinkLeft:[0,'extra closure on image left'],blinkRight:[0,'extra closure on image right'],
    browLeft:[0,'extra left brow lift -1..1'],browRight:[0,'extra right brow lift -1..1'],
    grinLeft:[0,'left corner lift -1..1'],grinRight:[0,'right corner lift -1..1'],
    yaw:[0,'local turn in degrees, keep within 8'],nod:[0,'local nod in degrees, keep within 6'],
    cloud:[0,'release points into orbit 0..1'],phase:[0,'spiral 0 to globe 1'],accent:[0,'orbital pulse 0..1']
  },
  data({set,W,H,U}){return avatarRig(set.scene?.landmarks,W,H,U)},
  sheet(p,v,{P,T,given}){
    const face=given.face
    if(face.rig!==undefined)throw new Error('avatar: use scene.landmarks instead of a 3D rig')
    if(!tracks.has(face))tracks.set(face,compileFace(face))
    const pose=sampleFace(tracks.get(face),T)
    for(const k of ['A','EI','OU'])pose[k]*=Math.min(1,Math.max(0,v.articulation))
    for(const k in pose)pose[k]*=Math.min(1,Math.max(0,v.drive))
    ;[p[P+8],p[P+9]]=faceRows(pose)
    return pose
  },
  wgsl:`
fn avFall(d:vec2f,r:vec2f)->f32{let v=d/r;return exp(-dot(v,v));}
fn w_avatar(i:u32,P:u32)->R{
  var o:R;let k0=u32(u.b[P].z);
  let eyes=C[k0];let brows=C[k0+3u];let corners=C[k0+4u];
  let lips=C[k0+5u].xy;let chin=C[k0+5u].zw;let nose=C[k0+6u];
  let a=p(P+8u);let e=p(P+9u);let q=vec2f(f32(i%W)-MX,f32(i/W)-MY)/U;
  let axis=(eyes.xy+eyes.zw)*.5;let span=eyes.z-eyes.x;
  let tall=chin.y-axis.y;let centre=mix(axis,chin,.12);
  let r=(q-centre)/vec2f(.76*span,.99*tall);
  let radius=length(r);let head=1-smoothstep(.88,1.26,radius);
  let right=q.x>=axis.x;let lids=C[k0+select(1u,2u,right)];
  let eye=.5*(lids.xy+lids.zw);let corner=select(eyes.xy,eyes.zw,right);
  let width=max(.08*span,abs(eye.x-corner.x));let halfH=.5*(lids.w-lids.y);
  let eyeD=q-eye;let brow=select(brows.xy,brows.zw,right);
  let aperture=1-smoothstep(.68,1.19,length(eyeD/vec2f(width,2.4*halfH)));
  let frame=nose.z*(1-smoothstep(.73,.88,abs(q.x-axis.x)/span))*
    (1-smoothstep(.19,.28,abs(q.y-axis.y)/span));
  let dome=.46*span*sqrt(max(0.0,1.0-dot(r,r)));
  let ridge=.17*span*avFall(q-nose.xy,span*vec2f(.14,.28));
  let socket=.055*span*avFall(eyeD,span*vec2f(.18,.12));
  let z=clamp($relief,0,1)*mix(dome+ridge-socket,span*(.57-.26*r.x*r.x),frame);
  let home=vec3f(q*(1-z/1500),z);
  var pos=home;
  let blink=clamp(e.y+select($blinkLeft,$blinkRight,right),0,1);
  let lift=clamp(e.z+select($browLeft,$browRight,right),-1,1);
  let smile=clamp(e.w+mix($grinLeft,$grinRight,smoothstep(-.4,.4,(q.x-lips.x)/nose.w)),-1,1);
  let bzone=avFall(q-brow,vec2f(.21,.085)*span)*(1-nose.z*smoothstep(-.08,-.05,(q.y-axis.y)/span));
  pos.y-=lift*.057*span*bzone;
  pos.y+=blink*aperture*(.24*halfH-clamp(eyeD.y,-halfH,halfH))*.85;
  pos.x+=clamp($gaze,-1,1)*width*.23*avFall(eyeD,vec2f(.56*width,1.36*halfH))*(1-blink);
  let cheek=avFall(q-mix(eye,lips,.53)-vec2f(select(-.17,.17,right)*span,0),span*vec2f(.24,.23));
  pos.y-=smile*span*.041*cheek;
  pos.z+=smile*span*.025*cheek;
  // Each half of the lip seam follows its own corner. A hinge below
  // the ears swings the chin back while the lower lip follows the jaw.
  let d=q-lips;let side=d.x>0;let edge=select(corners.xy,corners.zw,side);
  let x=d.x/(edge.x-lips.x);let w=nose.w;
  let v=d.y-(edge.y-lips.y)*sm(clamp(x,0,1));
  let oral=1-smoothstep(.14,1.06,x*x);
  let lip=avFall(vec2f(d.x,v),w*vec2f(1.16,.45));
  let mandible=smoothstep(-.03,.82,v/w)*(1-smoothstep(.72,1.85,(q.y-lips.y)/(chin.y-lips.y)))*
    (1-smoothstep(1.18,2.42,abs(d.x)/w));
  let hinge=vec3f(centre.x,axis.y+.28*tall,-.19*span);
  let jaw=hinge+ruota(home-hinge,vec3f(1,0,0),-.325*a.x)-home;
  pos+=jaw*mandible;
  let gap=(.61*a.x+.30*a.y)*w*oral;
  let sub=(h(i,709u)-.5)*1.32/U;
  let along=clamp(.5+(v+sub)/(.105*w),0,1);
  let nearLip=1-smoothstep(.055,.91,abs(v)/w);
  let lower=gap*(along-.17)-mandible*jaw.y*oral;
  pos.y+=nearLip*lower;
  pos.y-=w*smile*.23*avFall(vec2f(abs(d.x)-w,v),w*vec2f(.58,.52));
  pos.y-=w*.085*max(0.0,e.x)*lip*along;
  pos.x+=d.x*a.z*lip*1.41;
  pos.z+=w*a.w*lip;
  // Points between the lips form the dark cavity, upper incisors and
  // tongue. The opening tapers to zero at the corners, preserving contact.
  let inside=(1-smoothstep(.04,.066,abs(v)/w))*smoothstep(.024,.116,gap/w);
  let bite=1-smoothstep(.08,.27,abs(along-.16)+.14*x*x);
  let tongue=smoothstep(.52,.92,along)*(1-smoothstep(.36,.75,x));
  let shade=1-.81*smoothstep(-.45,.65,d.x/w);
  let enamel=(.36+.26*h(i,710u))*bite*(1-3.1*max(0.0,a.w))*(1-smoothstep(.5,.85,x));
  let mouth=(max(0.0,enamel)+.12*tongue)*shade;
  pos.z-=inside*w*(.11+.19*sin(PI*along));
  let pivot=vec3f(centre,.14*span);
  pos=mix(pos,pivot+ruota(ruota(pos-pivot,vec3f(1,0,0),$nod*PI/180),vec3f(0,1,0),$yaw*PI/180),head);
  o.p=vec3f(pos.x,-pos.y,pos.z);
  let fold=1-smoothstep(.67,1.12,abs(eyeD.y)/halfH);
  let underJaw=avFall(vec2f(d.x,v-1.22*(chin.y-lips.y)),vec2f(2*w,.52*w));
  o.o=(1-.984*blink*aperture*fold)*(1-.62*a.x*underJaw);
  o.o*=1-.56*a.x*nearLip*oral*smoothstep(.05,.4,abs(v)/w);
  if(inside>0.0){
    o.h=1;o.c=mix(unpack4x8unorm(bitcast<u32>(G[i].y)).rgb,vec3f(mouth),inside);
    o.o+=inside*min(2.9,6.0*gap/w);
  }
  if($cloud>0){
    let seed=h(i,721u);let pulse=$accent;
    let m=sm(($cloud-.26*seed-.09*(1-head))/.65);
    let u0=h(i,727u);let k=h(i,732u);
    let theta=floor(k*3)*2.0944+u0*6.67+1.1*h(i,725u)+tt*.43;
    let dist=54+sqrt(u0)*(553+36*pulse)+gauss(i,730u)*37;
    let disk=vec3f(dist*cos(theta),gauss(i,713u)*34,dist*sin(theta));
    let orbit=ruota(ruota(disk,vec3f(1,0,0),.35+.19*sin(tt*.41)),vec3f(0,0,1),.6+tt*.042);
    let normal=sfera(i,741u);
    let stripes=pow(.5+.5*cos(normal.y*112+.53*cos(normal.x*3)),4);
    let globe=ruota(normal,vec3f(0,0,1),-.34)*(351+14*stripes+17*pulse);
    let phase=sm($phase);
    let targetPos=select(mix(orbit,globe,phase),sfera(i,718u)*(1000+seed*970),k>.80);
    o.p=mix(o.p,targetPos,m)+4*m*(1-m)*(sfera(i,737u)*78+vec3f(q.y,q.x,0)*.47);
    let stars=(.19+pow(seed,7)*1.6)*(.9+.12*cos(seed*113+tt*1.6));
    o.o*=mix(1.0,stars*mix(1.0,.23+(.49+2.94*stripes)*sm((globe.z-globe.x)*.003),phase),m);
  }
  return o;
}`
}
