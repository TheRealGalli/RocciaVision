import {portraitVolume} from './portrait-volume.js'
const shader=`
struct Params {camera:vec4f, pose:vec4f, time:vec4f, motion:vec4f};
@group(0) @binding(0) var<uniform> p:Params;
@group(0) @binding(1) var art:texture_2d<f32>;
@group(0) @binding(2) var linearSampler:sampler;
@group(0) @binding(3) var roles:texture_2d<u32>;
struct Vert { @builtin(position) pos:vec4f, @location(0) v:vec3f,@location(1) artUV:vec4f,@location(2) @interpolate(flat) kind:i32,@location(3) orig:vec3f };
fn spin(d:vec2f,a:f32)->vec2f{return vec2f(cos(a)*d.x+sin(a)*d.y,-sin(a)*d.x+cos(a)*d.y);}
fn hash(q:vec2f)->f32{
 let i=vec2u(vec2i(floor(q)) + vec2i(70000));
 var h=(i.x*374761393u)^(i.y*668265263u);h=(h^(h>>13u))*1274126177u;
 return f32(h^(h>>16u))/4294967296.;
}
fn smoothNoise(q:vec2f)->f32{
 let a=floor(q);let b=fract(q);let s=b*b*(3.-2.*b);
 return mix(mix(hash(a),hash(a+vec2f(1,0)),s.x),mix(hash(a+vec2f(0,1)),hash(a+vec2f(1)),s.x),s.y);
}
@vertex fn model(@location(0) g:vec4f,@location(1) uv:vec4f)->Vert{
 var o:Vert;
 let k=i32(g.w);
 var pt=g.xyz;var artUV=uv;
 let t=p.time.x;let a=p.camera.x;
 let breath=sin(t*1.63);
 if(k==1){
   let jaw=p.motion.x*smoothstep(710.,845.,pt.y)*smoothstep(-30.,205.,pt.z);
   pt.y+=jaw*17.;pt.z-=jaw*6.;
   pt.z+=p.motion.y*8.*exp(-pow((abs(pt.x)-141.)/57.,2.)-pow((pt.y-620.)/62.,2.));
 }
 if(k==2 || k==3){
   pt.x+=p.motion.z*sin(t*2.7+pt.y*.012)*select(1.6,6.,k==2&&uv.z>.5);
 }
 let cranium=select(0.,1.,k==1||k==2||k==3||k==7||k==8||k==14);
 if(k==12 || k==13){
    let side=sign(pt.x);
    let wave=(.068+.047*breath+.053*p.motion.w)*select(.55,1.,side<0.);
    let elbow=vec2f(1900.,0.);
    let fore=spin(pt.yz-elbow,-wave*smoothstep(1760.,1970.,pt.y))+elbow;
    pt=vec3f(pt.x,fore);
 }
 if(k<9||k==12||k==13){pt.y+=(-7.*breath+4.*p.motion.w)*(1.-smoothstep(1220.,2320.,pt.y));}
 let head=cranium+select(0.,1.-smoothstep(640.,975.,pt.y),k==4);
 let neck=vec2f(790.,-70.);
 let tilt=spin(pt.yz-neck,p.pose.y*head)+neck;
 let rot=spin(vec2f(pt.x,tilt.y+70.),p.pose.x*head);
 pt=vec3f(rot.x,tilt.x,rot.y-70.);
 let eye=spin(pt.xz,a);
 let cam=spin(vec2f(pt.y-p.camera.y,eye.y),p.pose.z);
 let v=vec3f(eye.x,cam.x,cam.y);
 let z=p.camera.z-v.z;
 let s=p.camera.w;
 let screen=vec2f((v.x-p.pose.w)*s/540.,-v.y*s/675.);
 o.pos=vec4f(screen, z*.94-220.,z);
 o.artUV=artUV;o.v=v;o.kind=k;o.orig=g.xyz;
 return o;
}
@fragment fn paint(i:Vert)->@location(0) vec4f{
 let k=i.kind;let v=i.v;let u=i.artUV;let g=i.orig;
 let cx=dpdx(v);let cy=dpdy(v);
 var n=normalize(cross(cx,cy));
 let eye=normalize(vec3f(-v.x,-v.y,p.camera.z-v.z));
 if(dot(eye,n)<0.){n=-n;}
 let gl=abs(dot(eye,n));let rim=pow(1.-clamp(gl,0.,1.),2.);
 let lightDir=normalize(vec3f(-.73,-.84,.39));
 let key=max(0.,dot(lightDir,n));
 let edge=max(0.,dot(n,normalize(vec3f(-.92,-.65,-.42))));
 let noise=hash(i.pos.xy)-.5;
 let fleck=hash(floor(g.xy+g.z*.23))-.5;
 let ran=noise*.33+fleck*.67;
 let uv=u.xy/vec2f(1080.,1350.);
 let ink=textureSampleLevel(art,linearSampler,uv,0.).rgb;
 let id=textureLoad(roles,vec2i(clamp(uv,vec2f(0),vec2f(.9999))*vec2f(textureDimensions(roles))),0).r;
 let cool=vec3f(.64,.79,1.);
 let yaw=abs(sin(p.camera.x));
 var col=vec3f(.01);
 if(k==1){
   let side=1.-smoothstep(.15,.55,u.z);
   let stubble=1.-.39*smoothstep(627.,795.,g.y);
   let skin=vec3f(.054+.54*key+.11*edge)*stubble;
   let ang=smoothstep(.04,.53,u.z);
   let layerGlass=smoothstep(412.,428.,g.y)*(1.-smoothstep(571.,604.,g.y))*smoothstep(9.,44.,abs(g.x));
   let under=textureSampleLevel(art,linearSampler,vec2f(540.+.88*g.x,603.+.72*(g.y-501.))/vec2f(1080.,1350.),0.).rgb;
   let orbit=exp(-pow(abs((abs(g.x)-109.)/87.),2.)-pow(abs((g.y-493.)/55.),2.));
   let shadow=mix(under,skin,.18)*(.86-.74*orbit)+vec3f(.15*noise);
   let corrected=mix(ink,shadow,layerGlass);
   let printed=abs(g.x)<45.&&(id==9u||id==5u);
   let lit=select(corrected,skin*.68,id==0u || id==2u || id==3u || printed);
   
   col=mix(skin,lit*(.73+.39*key)+.034*key,ang);
   col*=mix(1.,.51+.35*edge,side);
   col+=cool*rim*(.17+.29*edge)*yaw;
   col+=vec3f(noise*.22*side);
 }else if(k==2){
   let phase=u.x*282.+3.*sin(u.y*13.+u.x*14.);
   let wave=.5+.5*cos(phase);
   let comb=pow(wave,6.)+pow(.5+.5*cos(phase*2.7),10.)*.56;
   let streak=pow(max(0.,dot(n,normalize(vec3f(-.66,-.81,.11)))),4.);
   let gloss=.022+streak*(.047+.19*comb)+(.15+.45*comb)*rim*edge;
   col=vec3f(gloss)*(.74+ran*.68)*vec3f(.88,.92,1.);
 }else if(k==3){
   if(id!=4u||g.y>504.+15.*sin(.057*g.x)){discard;}
   col=ink*(.77+.3*key)*smoothstep(-.05,.44,cos(p.camera.x+p.pose.x));
 }else if(k==4){
   let jawline=smoothstep(700.,941.,g.y);
   let tendon=exp(-pow(abs(abs(g.x)-123.+.31*(g.y-740.))*.038,2.));
   col=vec3f((.035+.51*key+.19*ran)*(.22+.68*jawline)*(.39+.61*smoothstep(-30.,175.,g.z))*(1.-.29*tendon));
 }else if(k==7){
   let q=length(vec2f(u.z-.13*u.y,.95*u.y));
   let fold=length(vec2f(u.z+.12+u.y*.25,u.y+.18));
   let ridges=.25+.29*exp(-pow(abs(q-.84)*10.,2.))-.22*exp(-pow(abs(q-.57)*7.,2.))+.18*exp(-pow(abs(fold-.42)*9.,2.));
   let ear=textureSampleLevel(art,linearSampler,vec2f(280.+26.*u.z+15.*u.y,594.+82.*u.y)/vec2f(1080.,1350.),0.).rgb;
   col=mix(vec3f((.16+.38*key+ran*.21)*ridges),ear*.64,.58)+rim*.08*cool;
   col*=select(1.,.28,u.w>0.);
 }else if(k==14){
   if(id!=9u&&id!=5u){discard;}
   let fb=abs(cos(p.camera.x+p.pose.x));
   let facing=smoothstep(.04,.40,fb);
   let dim=smoothstep(-.18,.19,cos(p.camera.x+p.pose.x));
   let refl=pow(1.-gl,3.);
   col=ink*(.38+.62*facing)*dim+cool*(.025+refl*.22)*dim;
 }else if(k==8){
   col=vec3f(.025+.14*key+.38*pow(key,11.))+.16*cool*rim;
 }else if(k==13){
   let veins=.5+.5*sin(g.z*.116+.014*g.y+sin(g.y*.03));
   col=vec3f(.055+.24*key+.08*ran+.025*veins)+cool*rim*.23;
 }else{
   let grain=.73+.52*ran;
   let cloth=.008+.049*key+.10*edge*edge+.22*rim*edge;
   let crease=pow(.5+.5*sin(53.*u.x+sin(11.*u.y)),8.);
   col=cool*cloth*grain*(1.-.44*crease)*(.74+.26*noise);
   if(k==6){
     let front=smoothstep(.3,.9,u.z);
     let lapel=abs(abs(g.x)-max(9.,330.-.39*(g.y-1000.)));
     col+=cool*(.14*exp(-lapel*.22)+.035*exp(-abs(g.x)*.14))*front;
   }
   if(k==5){col+=cool*.28*exp(-u.y*90.);}
   if(k==11){col+=cool*.05;}
 }
 col+=cool*(.025+.19*edge)*rim+.16*ran*sqrt(max(col,vec3f(.001)));
 if(k>=9 && k<=11){col*=1.-.2*smoothstep(4520.,4750.,g.y);}
 return vec4f(col,1.);
}
@vertex fn skyVertex(@builtin(vertex_index) n:u32)->@builtin(position) vec4f{
 return vec4f(f32((n<<1u)&2u)*2.-1.,f32(n&2u)*2.-1.,.99999,1.);
}
@fragment fn sky(@builtin(position) xy:vec4f)->@location(0) vec4f{
 let t=p.time.x;
 let v=(xy.xy/p.time.yz-.5)*vec2f(1.,1.25);
 let a=p.camera.x;
 let q=v+vec2f(.21*sin(a),.045*cos(a)+t*.001);
 let r=length(v-vec2f(.04*sin(a),-.13));
 let h=hash(xy.xy);
 let neb=smoothNoise(6.*q)+.46*smoothNoise(17.*q)+.17*smoothNoise(58.*q);
 let wave=exp(-pow(abs(q.y+.12+q.x*.46+.074*sin(8.*q.x)+.102*neb)*4.8,2.));
 let eclipse=.38+.011*sin(t*.4);
 let horizon=exp(-abs(r-eclipse)*252.)*.58+exp(-abs(r-eclipse)*31.)*.28;
 let halo=(.18+.82*smoothstep(-.4,.4,-v.x-v.y))*horizon;
 let haze=wave*pow(neb,2.4)*.36*h*h;
 let stars=pow(hash(floor(q*1180.)),475.)*.88;
 let dust=pow(hash(floor((q+vec2f(.039*sin(a),.022*t))*440.)),490.)*.46;
 let black=0.075+.925*smoothstep(eclipse-.004,eclipse+.001,r);
 let floorCurve=(4750.-p.camera.y)*p.camera.w/p.camera.z/1080.;
 let baseLight=smoothstep(4950.,6340.,p.camera.z)*exp(-abs(v.y-floorCurve)*130.)*exp(-abs(v.x)*6.);
 let ink=(haze+stars+dust)*black+halo*(.38+1.24*h)+.028*h*neb+baseLight*h*.39;
 let blue=mix(vec3f(.51,.68,1.),vec3f(.95,.97,1.),h);
 return vec4f(ink*blue,1.);
}
`
export function checkBust(c){
 const valid=(r,n)=>Array.isArray(r)&&r.length===n&&r.every(Number.isFinite)
 if(c?.format!=='vision-bust-1'||!Array.isArray(c.points)||c.points.length!==478||c.points.some(r=>!valid(r,3)||r.some(x=>Math.abs(x)>2000)))throw Error('bust needs 478 calibrated points')
 if(!Array.isArray(c.shots)||!c.shots.length||c.shots[0][0]!==0||c.shots.some((r,i)=>!valid(r,8)||r[3]<1300||r[4]<=0||i>0&&r[0]<=c.shots[i-1][0]))throw Error('bust needs ordered camera shots from zero')
}
export function cameraAt(shots,t){
 let i=0
 while(i+1<shots.length&&t>=shots[i+1][0])i++
 const a=shots[i],b=shots[i+1]
 if(!b||b[7])return a
 const x=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])))
 return a.map((v,k)=>v+(b[k]-v)*x*x*(3-2*x))
}
export async function bustPass(device,W,H,ids,c){
 const m=portraitVolume(c),dev=device,bu=GPUBufferUsage,tu=GPUTextureUsage,all=[]
 const make=(usage,src)=>{
   const b=dev.createBuffer({size:src.byteLength??src,usage:usage|bu.COPY_DST})
   if(src.byteLength)dev.queue.writeBuffer(b,0,src)
   all.push(b);return b
 }
 const tex=(format,usage)=>{
   const t=dev.createTexture({size:[W,H],format,usage})
   all.push(t);return t
 }
 const module=dev.createShaderModule({code:shader})
 const err=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error')
 if(err.length)throw Error(err.slice(0,4).map(m=>m.lineNum+' '+m.message).join('\n'))
 const vs=make(bu.VERTEX,m.vertices),is=make(bu.INDEX,m.indices),uniform=make(bu.UNIFORM,64)
 const art=tex('rgba8unorm',tu.TEXTURE_BINDING|tu.COPY_DST),roles=tex('r8uint',tu.TEXTURE_BINDING|tu.COPY_DST)
 dev.queue.writeTexture({texture:roles},ids,{bytesPerRow:W},[W,H])
 const target=tex('rgba8unorm',tu.RENDER_ATTACHMENT|tu.COPY_SRC),depth=tex('depth24plus',tu.RENDER_ATTACHMENT)
 const sampler=dev.createSampler({minFilter:'linear',magFilter:'linear'})
 const stride=Math.ceil(W/64)*256
 const read=dev.createBuffer({size:stride*H,usage:bu.COPY_DST|bu.MAP_READ})
 all.push(read)
 const create=(vertex,frag,buffers)=>dev.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:vertex,buffers},fragment:{module,entryPoint:frag,targets:[{format:'rgba8unorm'}]},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}})
 const sky=await create('skyVertex','sky',[])
 const body=await create('model','paint',[{arrayStride:32,attributes:[{offset:0,format:'float32x4',shaderLocation:0},{offset:16,format:'float32x4',shaderLocation:1}]}])
 const group=(pipeline,items)=>dev.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:items.map((resource,binding)=>({binding,resource}))})
 const a=group(sky,[{buffer:uniform}]),b=group(body,[{buffer:uniform},art.createView(),sampler,roles.createView()])
 return {free(){for(const item of all)item.destroy()},async draw(data,t,signals){
  const [,angle,y,d,f,pitch,shift]=cameraAt(c.shots,t),rad=Math.PI/180
  const get=k=>Number.isFinite(signals[k])?signals[k]:0
  dev.queue.writeBuffer(uniform,0,new Float32Array([angle*rad,y,d,f,.075*get('actturn'),-.055*get('actnod'),pitch*rad,shift,t,W,H,0,get('actgap'),get('actcheek'),get('actwind'),get('actnod')]))
  dev.queue.writeTexture({texture:art},data,{bytesPerRow:4*W},[W,H])
  const cmd=dev.createCommandEncoder()
  const pass=cmd.beginRenderPass({colorAttachments:[{view:target.createView(),clearValue:[0,0,0,1],loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'}})
  pass.setPipeline(sky);pass.setBindGroup(0,a);pass.draw(3)
  pass.setPipeline(body);pass.setBindGroup(0,b);pass.setVertexBuffer(0,vs);pass.setIndexBuffer(is,'uint32');pass.drawIndexed(m.indices.length);pass.end()
  cmd.copyTextureToBuffer({texture:target},{buffer:read,bytesPerRow:stride},[W,H])
  dev.queue.submit([cmd.finish()]);await read.mapAsync(GPUMapMode.READ)
  const src=new Uint8Array(read.getMappedRange()),out=new Uint8Array(4*W*H)
  for(let y=0;y<H;y++)out.set(src.subarray(y*stride,y*stride+4*W),y*W*4)
  read.unmap();return out
 }}
}
