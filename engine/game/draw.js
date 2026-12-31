// WebGPU for decoded RVP1/RVP2 rows. +Y up, camera looks along -Z at rest.
// Angles in radians, positive yaw faces +X. Instance scale in metres per RVP
// unit. Size is a screen diameter in pixels. Point order and IDs never change.
import {CONTACT_FLOATS,CONTACT_SIDE} from './contact-map.js'
import {METRIC_KEY,isMetricInstance} from './map.js'
import {LAMP_FLOATS,LAMP_SIDE} from './lamp.js'
import {SUN_FLOATS,SUN_SIDE} from './sun.js'
import {fractureWGSL} from '../core/fracture.js'

const LIT_FRAME=60
export const GAME_FRAME_FLOATS=LIT_FRAME+20
const STRIDE=32, FRAME=24, BONE=16
const origin=[0,0,0], white=[1,1,1], clear=[0,0,0,1]
const finite=(v,label)=>{if(!Number.isFinite(v)||Math.abs(v)>1e30)throw RangeError(label);return v}
function positive(v,label){if(!(finite(v,label)>0))throw RangeError(label);return v}
function integer(v,max,label){
  if(!Number.isInteger(v)||v<1||v>max)throw RangeError(label)
  return v
}
function vector(v,label){
  finite(v[0],label);finite(v[1],label);finite(v[2],label)
  return v
}
function basis(a,i,s){
  const yaw=finite(s.yaw??0,'yaw'),pitch=finite(s.pitch??0,'pitch'),roll=finite(s.roll??0,'roll')
  const x=Math.cos(yaw),z=Math.sin(yaw),p=Math.sin(pitch),q=Math.cos(pitch),c=Math.cos(roll),r=Math.sin(roll)
  const pos=vector(s.position??origin,'position')
  a[i]=x*c-z*p*r;a[i+1]=q*r;a[i+2]=z*c+x*p*r;a[i+3]=pos[0]
  a[i+4]=-x*r-z*p*c;a[i+5]=q*c;a[i+6]=-z*r+x*p*c;a[i+7]=pos[1]
  a[i+8]=-z*q;a[i+9]=-p;a[i+10]=x*q;a[i+11]=pos[2]
}

// A compact optional tail on the same camera uniform. Light directions point
// from the surface toward the emitter. RGB is linear, in [0,1]. Positions,
// radius and camera-axis fog distance are world metres. Attenuation reaches
// zero with zero slope at radius. No shader recompilation or per-light pass.
const defaultSun=[1,2,1], defaultSky=[.36,.36,.36], defaultGround=[.16,.16,.16]
const defaultFog=[.2,.23,.28], emptyLights=[]
function bounded(v,min,max,label){
  if(!Number.isFinite(v)||v<min||v>max)throw RangeError('lighting.'+label)
  return v
}
function rgb(frame,i,color,intensity=1){
  bounded(intensity,0,16,'intensity')
  if(color?.length!==3)throw RangeError('lighting.color')
  for(let k=0;k<3;k++)frame[i+k]=bounded(color[k],0,1,'color')*intensity
}
function record(v,name){
  if(!v||typeof v!=='object'||Array.isArray(v))throw TypeError('lighting.'+name)
  return v
}
function packLighting(a,l){
  a[21]=a[22]=a[23]=a[39]=0
  if(l==null)return
  record(l,'options')
  const points=l.points??emptyLights
  if(!Array.isArray(points)||points.length>2)throw RangeError('lighting.points')
  const custom=l.directional!=null||l.sky!=null||l.ground!=null
  const fog=l.fog
  if(!custom&&!points.length&&fog==null)return
  a[21]=1
  a[22]=points.length
  a[35]=+custom
  if(custom){
    const sun=l.directional==null?null:record(l.directional,'directional')
    const dir=sun?.direction??defaultSun
    if(dir.length!==3)throw RangeError('lighting.direction')
    vector(dir,'lighting.direction')
    const len=bounded(Math.hypot(dir[0],dir[1],dir[2]),1e-8,1e8,'direction')
    for(let k=0;k<3;k++)a[24+k]=dir[k]/len
    rgb(a,28,sun?.color??white,sun?.intensity??1)
    rgb(a,32,l.sky??defaultSky)
    rgb(a,36,l.ground??defaultGround)
  }
  if(fog!=null){
    record(fog,'fog')
    const start=bounded(fog.start??0,0,1e6,'fog.start')
    const end=bounded(fog.end??100,start+.001,1e6,'fog.end')
    a[23]=bounded(fog.strength??1,0,1,'fog.strength')
    a[27]=start;a[31]=1/(end-start)
    rgb(a,40,fog.color??defaultFog)
  }
  for(let k=0;k<points.length;k++){
    const light=record(points[k],'point')
    const pos=light.position,offset=44+k*8
    if(pos?.length!==3)throw RangeError('lighting.position')
    for(let j=0;j<3;j++)a[offset+j]=bounded(pos[j],-1e6,1e6,'position')-a[4*j+3]
    a[offset+3]=1/bounded(light.radius??4,.001,1e6,'radius')**2
    rgb(a,offset+4,light.color??white,light.intensity??1)
    a[offset+7]=light.shadow===undefined?0:bounded(light.shadow,0,1,'point.shadow')
    if(a[offset+7]>0)a[39]=1
  }
}

const skyDefaults={
  zenith:[.038,.095,.17],horizon:[.57,.66,.72],nadir:[.07,.062,.059],
  sunColor:[1,.92,.75],sunRadius:.018
}
function skyVector(v,key,direction=false){
  if(v?.length!==3)throw TypeError('sky.'+key)
  for(let k=0;k<3;k++){
    if(!Number.isFinite(v[k])||(!direction&&(v[k]<0||v[k]>1)))throw RangeError('sky.'+key)
  }
  if(direction){
    const len=Math.hypot(v[0],v[1],v[2])
    if(len<1e-8||len>1e8)throw RangeError('sky.'+key)
    return len
  }
  return 1
}
function packSky(sky,a){
  if(sky===undefined)return
  if(!sky||typeof sky!=='object'||Array.isArray(sky))throw TypeError('sky')
  for(const key in sky)if(key!=='sunDirection'&&!Object.hasOwn(skyDefaults,key))throw Error('sky.'+key)
  const {zenith=skyDefaults.zenith,horizon=skyDefaults.horizon,nadir=skyDefaults.nadir,
    sunDirection,sunColor=skyDefaults.sunColor,sunRadius=skyDefaults.sunRadius}=sky
  skyVector(zenith,'zenith');skyVector(horizon,'horizon');skyVector(nadir,'nadir')
  skyVector(sunColor,'sunColor')
  const len=sunDirection===undefined?0:skyVector(sunDirection,'sunDirection',true)
  if(!Number.isFinite(sunRadius)||sunRadius<.0001||sunRadius>Math.PI/2)throw RangeError('sky.sunRadius')
  if(!a)return
  a.set(zenith,60);a.set(horizon,64);a.set(nadir,68);a.set(sunColor,76)
  // Chord length is well conditioned even for sub-degree angular radii.
  a[75]=len?2*Math.sin(sunRadius*.5):0
  if(len)for(let k=0;k<3;k++)a[72+k]=sunDirection[k]/len
}
export function validateSky(sky){
  packSky(sky)
  return sky
}

// A nonempty array overrides the global impact even before its first active
// tick. Only active records require the conservative off-screen fallback.
function hasImpact(instance){
  const list=instance.partImpacts
  if(list==null)return (instance.impact?.age??0)>0
  if(!Array.isArray(list)||list.length>8)throw RangeError('partImpacts: expected up to 8 entries')
  if(!list.length)return (instance.impact?.age??0)>0
  let active=false
  for(let i=0;i<list.length;i++){
    const id=list[i]?.id
    if(!Number.isInteger(id)||id<0||id>0xffffff)throw RangeError('partImpacts: invalid RVP part id')
    for(let j=0;j<i;j++)if(list[j].id===id)throw RangeError('partImpacts: duplicate part id')
    if(finite(list[i].age??0,'partImpacts.age')>0)active=true
  }
  return active
}

// For an axis-aligned metric solid the support in a plane's direction
// is the dot product of its dimensions with half the absolute normal.
// Prepare five normals once. The parallel near and far planes share one.
function frustum(planes,f,hx,hy){
  for(let k=0;k<3;k++){
    const back=f[k+8],rx=f[k],ry=f[k+4]
    planes[k]=Math.abs(back)*.5
    planes[3+k]=Math.abs(rx+hx*back)*.5
    planes[6+k]=Math.abs(rx-hx*back)*.5
    planes[9+k]=Math.abs(ry+hy*back)*.5
    planes[12+k]=Math.abs(ry-hy*back)*.5
  }
}
function support(p,i,d){return p[i]*d[0]+p[i+1]*d[1]+p[i+2]*d[2]}

// CPU planner also runs without an adapter. Reuse its scratch records each frame.
export function createDrawPlan({maxInstances=1024,pointBudget=250000}={}){
  integer(maxInstances,65536,'maxInstances')
  integer(pointBudget,100000000,'pointBudget')
  const frame=new Float32Array(GAME_FRAME_FLOATS),pool=[],items=[]
  const planes=new Float64Array(15)
  const group=(a,b)=>a.asset.id-b.asset.id||a.quads-b.quads||a.count-b.count
  function plan(assets,width,height,camera,instances,options={}){
    integer(width,65536,'width');integer(height,65536,'height')
    const budget=integer(options.pointBudget??pointBudget,100000000,'pointBudget')
    const pointScale=positive(options.pointScale??1,'pointScale')
    if(pointScale>1)throw RangeError('pointScale > 1')
    const near=positive(camera.near??.03,'near'),far=positive(camera.far??1000,'far')
    if(far<=near)throw RangeError('far <= near')
    const ortho=camera.orthoHeight!=null, fov=positive(camera.fov??Math.PI/3,'fov')
    if(fov>=Math.PI)throw RangeError('fov')
    const halfY=ortho?positive(camera.orthoHeight,'orthoHeight')/2:Math.tan(fov/2)
    const halfX=halfY*width/height
    const sx=ortho?1:Math.hypot(1,halfX),sy=ortho?1:Math.hypot(1,halfY)
    basis(frame,0,camera)
    frame[12]=1/halfX;frame[13]=1/halfY;frame[14]=ortho?1:0;frame[15]=near
    frame[16]=far/(far-near);frame[17]=1/(far-near)
    frame[18]=1/width;frame[19]=1/height
    frame[20]=positive(options.exposure??1,'exposure')
    packLighting(frame,options.lighting)
    packSky(options.sky,frame)
    let visible=0,culled=0,requested=0,dropped=0
    const eye=camera.position??origin
    frustum(planes,frame,ortho?0:halfX,ortho?0:halfY)
    for(const instance of instances){
      const asset=assets.get(instance.key)
      if(!asset)throw Error('Unknown point buffer '+String(instance.key))
      const pos=vector(instance.position??origin,'position')
      const x=pos[0]-eye[0],y=pos[1]-eye[1],z=pos[2]-eye[2]
      const d=-(x*frame[8]+y*frame[9]+z*frame[10])
      const scale=positive(instance.scale??1,'scale')
      const size=positive(instance.size??1,'size')
      if(size>64)throw RangeError('size > 64 pixels')
      const diameter=size>1?Math.max(1,size*pointScale):size
      // Rig translations and ejected particles can escape the rest sphere.
      // Without a caller-supplied conservative bound keep them visible.
      const active=hasImpact(instance)
      const radius=scale*(instance.boundsRadius!=null?positive(instance.boundsRadius,'boundsRadius'):
        active?Infinity:instance.rig?
          (instance.rig.boundsRadius?.(asset.radius)??Infinity):asset.radius)
      const u=x*frame[0]+y*frame[1]+z*frame[2]
      const v=x*frame[4]+y*frame[5]+z*frame[6]
      const plane=ortho?1:d
      const metric=asset.pairs&&isMetricInstance(instance)
      if(metric&&options.metricFrustum!==false){
        const dim=instance.dimensions,depth=support(planes,0,dim)
        // Match GPU float precision, including subtracting two large
        // positions. Pixel splats may reach beyond the farthest corner.
        const eps=1e-5+4e-7*(radius+Math.abs(x)+Math.abs(y)+Math.abs(z)+
          Math.abs(eye[0])+Math.abs(eye[1])+Math.abs(eye[2]))
        if(d+depth+eps<near||d-depth-eps>far){culled++;continue}
        const pad=instance.coverage>0?0:diameter*halfY*(ortho?1:Math.max(0,d+depth+eps))/height
        const right=halfX*plane+pad+eps*sx,top=halfY*plane+pad+eps*sy
        if(u>right+support(planes,3,dim)||-u>right+support(planes,6,dim)||
           v>top+support(planes,9,dim)||-v>top+support(planes,12,dim)){
          culled++;continue
        }
      }else{
        const pad=diameter*halfY*Math.max(0,plane)/height
        if(d+radius<near||d-radius>far||Math.abs(u)>halfX*plane+radius*sx+pad||Math.abs(v)>halfY*plane+radius*sy+pad){
          culled++;continue
        }
      }
      if(visible>=maxInstances){dropped++;continue}
      const record=pool[visible]??(pool[visible]={})
      record.inlineExtent=!!metric&&options.metricExtent!==false
      record.diameter=diameter
      record.asset=asset;record.instance=instance;record.depth=d;record.quads=+(diameter>1||instance.coverage>0)
      // A paired dispatch visits one potentially front-facing row of
      // each pair, in source order. The LOD and footprint keep the full
      // logical prefix including any unpaired last negative face.
      if(metric&&instance.coverage>0&&options.facePairs!==false)record.quads=2
      // Quantised prefix lengths keep repeated objects together, with a
      // conservative near-side projected diameter to protect close silhouettes.
      const pixels=radius*height/(halfY*(ortho?1:Math.max(near,d-radius)))
      let count=asset.count
      const want=Math.max(32,2*pixels*pixels)
      while(count>2*want)count=Math.ceil(count/2)
      record.count=count;requested+=count;items[visible++]=record
    }
    items.length=visible
    if(visible>budget){
      items.sort((a,b)=>a.depth-b.depth)
      dropped+=visible-budget;visible=items.length=budget
    }
    let points=0
    for(const item of items){
      if(requested>budget){
        item.count=visible===budget?1:1+Math.floor((item.count-1)*(budget-visible)/(requested-visible))
      }
      points+=item.count
    }
    items.sort(group)
    let drawCalls=options.sky===undefined?0:1
    for(let i=0;i<visible;i++)if(!i||group(items[i],items[i-1]))drawCalls++
    return {frame,items,stats:{visible,culled,dropped,requested,points,drawCalls}}
  }
  return plan
}

// Reuse the production fracture function, binding shot parameters to an
// individual instance instead of a global timeline. Coordinates are local.
const bindings={
  breakX:'damageHit.x',breakY:'damageHit.y',breakZ:'damageHit.z',breakRadius:'damageHit.w',
  fracture:'damageTime.x',breakImpulse:'damageTime.y',breakGravity:'damageTime.z',breakFloor:'damageTime.w',
  breakCell:'damageSurface.x',burn:'damageSurface.y'
}
const fracture=fractureWGSL
  .replace('P:u32','damageHit:vec4f,damageTime:vec4f,damageSurface:vec4f')
  .replace(/\$(\w+)/g,(_,name)=>bindings[name])
const shader=`
struct LocalLamp { relative:vec4f, energy:vec4f }
struct Frame {
 right:vec4f, up:vec4f, back:vec4f, lens:vec4f, depth:vec4f, light:vec4f,
 direction:vec4f, energy:vec4f, sky:vec4f, ground:vec4f, fog:vec4f, lamps:array<LocalLamp,2>,
 zenith:vec4f, horizon:vec4f, nadir:vec4f, sun:vec4f, sunColor:vec4f
}
struct ObjectData {
 right:vec4f, up:vec4f, back:vec4f, tint:vec4f, info:vec4f,
 hit:vec4f, clock:vec4f, surface:vec4f
}
struct Bone { x:vec4f, y:vec4f, z:vec4f, ids:vec4f }
struct Row { pos:vec4f, normal:vec4f, color:vec4f }
@group(0) @binding(0) var<uniform> camera:Frame;
@group(0) @binding(1) var<storage,read> objects:array<ObjectData>;
@group(0) @binding(2) var<storage,read> bones:array<Bone>;
struct SunMap { grid:vec4f, slope:vec4f, height:array<f32> }
@group(0) @binding(3) var<storage,read> shadow:SunMap;
@group(0) @binding(4) var<storage,read> cubeA:array<f32>;
@group(0) @binding(5) var<storage,read> cubeB:array<f32>;
struct ContactMap { grid:vec4f, reserved:vec4f, surface:array<vec2f> }
@group(0) @binding(6) var<storage,read> contact:ContactMap;
@group(1) @binding(0) var<storage,read> points:array<Row>;

// Four neighbouring rays on the major-axis face. Interpolate the depth
// tests, not the distances, to avoid blending a jamb into the far wall.
// Correct each sample against the receiver tangent plane. A tiny fixed
// bias alone would darken oblique walls that receive their own shadow.
fn lampOcclusion(index:u32,ray:vec3f,n:vec3f)->f32{
 let m=abs(ray);
 var axis=0u;
 if(m.y>m.x){axis=1u;}
 if(m.z>m[axis]){axis=2u;}
 let major=m[axis];
 if(major<1.e-6){return 0.;}
 let face=axis*2u+select(0u,1u,ray[axis]<0.);
 let u=(axis+1u)%3u;
 let v=(axis+2u)%3u;
 let side=${LAMP_SIDE}u;
 let uv=vec2f(ray[u],ray[v])/major;
 let samplePos=clamp((uv+1.)*(.5*f32(side))-.5,vec2f(0.),vec2f(f32(side-1u)));
 let base=min(vec2u(samplePos),vec2u(side-2u));
 let k=(face*side+base.y)*side+base.x;
 var depths:vec4f;
 if(index==0u){depths=vec4f(cubeA[k],cubeA[k+1u],cubeA[k+side],cubeA[k+side+1u]);}
 else{depths=vec4f(cubeB[k],cubeB[k+1u],cubeB[k+side],cubeB[k+side+1u]);}
 let w=samplePos-vec2f(base);
 let slope=vec2f(n[u],n[v])*(2./f32(side));
 let plane=-dot(ray,n);
 let q=plane/major+dot(w,slope);
 let facing=q-vec4f(0.,slope.x,slope.y,slope.x+slope.y);
 let bias=max(.00025,major*.00005);
 let inFront=depths<vec4f(major-bias);
 let mask=select(vec4f(0.),vec4f(1.),inFront & (depths*facing<vec4f(plane-bias)));
 return mix(mix(mask.x,mask.y,w.x),mix(mask.z,mask.w,w.x),w.y);
}
// A single far triangle in the same render pass. Interpolate the raw rays
// before normalizing, so pitch, roll, aspect and wide lenses remain exact.
// Parallel orthographic rays share one direction. No camera translation.
struct SkyRay { @builtin(position) clip:vec4f, @location(0) ray:vec3f }
@vertex fn atmosphere(@builtin(vertex_index) i:u32)->SkyRay{
 let ndc=array<vec2f,3>(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.))[i];
 let slope=select(ndc/camera.lens.xy,vec2f(0.),camera.lens.z>0.);
 var out:SkyRay;
 out.clip=vec4f(ndc,1.,1.);
 out.ray=camera.right.xyz*slope.x+camera.up.xyz*slope.y-camera.back.xyz;
 return out;
}
@fragment fn skyColor(in:SkyRay)->@location(0) vec4f{
 let ray=normalize(in.ray);
 let h=min(abs(ray.y),1.);
 let blend=smoothstep(0.,1.,h*(2.-h));
 let pole=select(camera.nadir.rgb,camera.zenith.rgb,ray.y>=0.);
 var color=mix(camera.horizon.rgb,pole,blend);
 let radius=camera.sun.w;
 if(radius>0.){
   let separation=length(ray-camera.sun.xyz);
   let aa=max(1.e-6,.5*fwidth(separation));
   let disc=1.-smoothstep(radius-aa,radius+aa,separation);
   let q=separation/radius;
   let halo=(.24/(1.+.22*q*q)+.07/(1.+.009*q*q))*(1.-smoothstep(.72,1.41,separation));
   color=mix(color+camera.sunColor.rgb*halo,camera.sunColor.rgb,disc);
 }
 // Fixed sub-LSB dither prevents bands on dark 8-bit backgrounds.
 let grain=fract(52.982*fract(dot(in.clip.xy,vec2f(.06711056,.00583715))))-.5;
 return vec4f(color*camera.light.x+vec3f(grain*(.98/255.)),1.);
}
fn h(i:u32,k:u32)->f32{var a=(i*374761393u)^(k*668265263u);a=(a^(a>>15u))*2246822519u;a=(a^(a>>13u))*3266489917u;return f32(a^(a>>16u))/4294967296.0;}
fn sfera(i:u32,k:u32)->vec3f{let a=h(i,k)*6.28318530718;let z=h(i,k+1u)*2-1;let s=sqrt(max(0.,1-z*z));return vec3f(s*cos(a),s*sin(a),z);}
fn ruota(v:vec3f,k:vec3f,a:f32)->vec3f{let c=cos(a);let s=sin(a);return v*c+cross(k,v)*s+k*dot(k,v)*(1-c);}
${fracture}
struct Output { @builtin(position) clip:vec4f, @location(0) color:vec3f, @location(1) uv:vec2f,
 @location(2) sunPos:vec3f, @location(3) direct:vec3f,
 @location(4) relative:vec3f, @location(5) @interpolate(flat) normal:vec3f,
 @location(6) @interpolate(flat) albedo:vec4f, @location(7) @interpolate(flat) specular:vec3f,
 @location(8) preserved:vec4f }
// Compare each height separately before filtering to avoid fictitious
// receivers between two storeys. Allow thin inlays on the solid floor.
fn contactAmount(relative:vec3f)->f32{
 let world=relative+vec3f(camera.right.w,camera.up.w,camera.back.w);
 let coord=(world.xz-contact.grid.xy)/contact.grid.z;
 let side=${CONTACT_SIDE}u;
 if(any(coord<vec2f(0.))||any(coord>=vec2f(f32(side-1u)))){return 0.;}
 let k=u32(coord.y)*side+u32(coord.x);
 let a=contact.surface[k];
 let b=contact.surface[k+1u];
 let c=contact.surface[k+side];
 let d=contact.surface[k+side+1u];
 let gap=world.y-vec4f(a.x,b.x,c.x,d.x);
 let mask=select(vec4f(0.),vec4f(a.y,b.y,c.y,d.y),
   (gap>=vec4f(-.003)) & (gap<=vec4f(.03)));
 let w=fract(coord);
 return contact.grid.w*mix(mix(mask.x,mask.y,w.x),mix(mask.z,mask.w,w.x),w.y);
}
// Evaluate direct light at the receiver rather than interpolating four
// unrelated corner tests across a large tangent splat.
fn receiver(p:Output)->vec3f{
 let ray=p.relative;
 let n=p.normal;
 let v=select(-ray*inverseSqrt(max(.0000001,dot(ray,ray))),camera.back.xyz,camera.lens.z>0.);
 var sum=vec3f(0.);
 for(var i=0u;i<u32(camera.light.z);i++){
   let lamp=camera.lamps[i];
   if(lamp.energy.w==0.){continue;}
   let delta=lamp.relative.xyz-ray;
   let dist2=dot(delta,delta);
   let weight=1.-dist2*lamp.relative.w;
   if(weight<=0.||dot(n,delta)<=0.){continue;}
   let l=delta*inverseSqrt(max(1.e-10,dist2));
   let highlight=max(0.,dot(reflect(-l,n),v));
   let h2=highlight*highlight;
   let h8=h2*h2*h2*h2;
   let local=p.albedo.xyz+p.specular*mix(.12*h8,.78*h8*h8,p.albedo.w);
   let vis=1.-lamp.energy.w*lampOcclusion(i,-delta,n);
   sum+=local*lamp.energy.rgb*(weight*weight*dot(n,l)*vis);
 }
 var gain=camera.light.x;
 if(camera.light.w>0.){
   let d=-dot(ray,camera.back.xyz);
   gain*=1.-camera.light.w*smoothstep(0.,1.,(d-camera.direction.w)*camera.energy.w);
 }
 return sum*gain;
}
fn sunlightMask(p:Output)->f32{
 let grid=p.sunPos.xy;
 let side=${SUN_SIDE}u;
 if(any(grid<vec2f(0.))||any(grid>=vec2f(f32(side-1u)))){return 0.;}
 let index=u32(grid.y)*side+u32(grid.x);
 let heights=vec4f(shadow.height[index],shadow.height[index+1u],shadow.height[index+side],shadow.height[index+side+1u]);
 let mask=select(vec4f(0.),vec4f(1.),heights>vec4f(p.sunPos.z));
 let w=fract(grid);
 return mix(mix(mask.x,mask.y,w.x),mix(mask.z,mask.w,w.x),w.y);
}
fn shade(p:Output)->vec4f{
 var color=p.color;
 if(camera.light.z>0. && camera.ground.w>0.){color+=receiver(p);}
 if((u32(camera.light.y)&2u)!=0u){color-=p.direct*sunlightMask(p);}
 if(p.preserved.w>0.){color=mix(color,p.preserved.rgb,contactAmount(p.relative));}
 return vec4f(color,1.);
}
fn project(row:u32,id:u32,corner:vec2f)->Output{
 let a=objects[id];
 let p=points[row];
 // Detached part IDs remain hidden after the last fracture has settled.
 var lo=u32(a.info.y)+u32(a.info.z);
 var hi=lo+u32(a.surface.w);
 while(lo<hi){
   let i=(lo+hi)/2u;
   let part=bones[i].ids.x;
   if(p.color.w<part){hi=i;continue;}
   if(p.color.w>part){lo=i+1u;continue;}
   var hidden:Output;
   hidden.clip=vec4f(0.,0.,-1.,1.);
   return hidden;
 }
 var pos=p.pos.xyz;
 var norm=p.normal.xyz;
 // Metric box particles cover their own tangent plane. Clip each
 // footprint before the joint stretches it so it never spans a doorway.
 var uv=corner;
 let footprint=abs(a.info.w);
 if(footprint>0.){
   let n=abs(norm);
   let tangent=n.zxy;
   let bitangent=n.yzx;
   pos=clamp(pos+(tangent*corner.x+bitangent*corner.y)*footprint,vec3f(-450.),vec3f(450.));
   let delta=(pos-p.pos.xyz)/footprint;
   uv=vec2f(dot(delta,tangent),dot(delta,bitangent));
 }
 // Immutable metric components have exactly one diagonal joint and
 // six known face IDs. Their unused fracture payload carries the scale.
 if(a.hit.w < -1.){
   let extent=a.clock.yzw;
   pos*=extent;
   let local=(extent.yzx*extent.zxy)*norm;
   norm=local*inverseSqrt(max(1.e-30,dot(local,local)));
 }
 var start=u32(a.info.y);
 var end=start+u32(a.info.z);
 while(start<end){
   let i=(start+end)/2u;
   let b=bones[i];
   if(p.color.w<b.ids.x){end=i;continue;}
   if(p.color.w>b.ids.y){start=i+1u;continue;}
   let q=vec4f(pos,1.);
   pos=vec3f(dot(b.x,q),dot(b.y,q),dot(b.z,q));
   // Cofactors preserve the normal under non-uniform scale and shear.
   let local=vec3f(dot(cross(b.y.xyz,b.z.xyz),norm),
                   dot(cross(b.z.xyz,b.x.xyz),norm),dot(cross(b.x.xyz,b.y.xyz),norm));
   norm=local*inverseSqrt(max(1.e-30,dot(local,local)));
   break;
 }
 var heat=0.;
 if(a.clock.x!=0.){
   // Positive age: original instance-wide effect. Negative: count of
   // independently timed hits in a sorted slice of the existing bone buffer.
   var damageTime=a.clock;
   var damageHit=a.hit;
   var damageSurface=a.surface;
   if(a.clock.x<0.){
     var left=u32(a.clock.y);
     var right=left+u32(-a.clock.x);
     while(left<right){
       let j=(left+right)/2u;
       let hitRecord=bones[j];
       if(p.color.w<hitRecord.ids.x){right=j;continue;}
       if(p.color.w>hitRecord.ids.x){left=j+1u;continue;}
       damageTime=hitRecord.y;
       damageHit=hitRecord.x;
       damageSurface=hitRecord.z;
       break;
     }
   }
   if(damageTime.x>0.){
     let damage=rv_break(pos,p.pos.xyz,row,damageHit,damageTime,damageSurface);
     pos=damage.pos;
     heat=damage.heat;
     if(damage.angle!=0.){norm=ruota(norm,vec3f(0.,1.,0.),damage.angle);}
   }
 }
 let basis=mat3x3f(a.right.xyz,a.up.xyz,a.back.xyz);
 let relative=vec3f(a.right.w-camera.right.w,a.up.w-camera.up.w,a.back.w-camera.back.w)
                 +basis*(pos*a.info.x);
 let d=-dot(relative,camera.back.xyz);
 let ortho=camera.lens.z>0.;
 let w=select(d,1.,ortho);
 let z=(d-camera.lens.w)*select(camera.depth.x,camera.depth.y,ortho);
 let xy=vec2f(dot(relative,camera.right.xyz),dot(relative,camera.up.xyz))*camera.lens.xy;
 var out:Output;
 out.clip=vec4f(xy+corner*select(a.tint.w,0.,footprint>0.)*camera.depth.zw*w,z,w);
 out.uv=uv;
 let n=basis*norm;
 var sun=vec3f(.408248,.816497,.408248);
 let environment=(u32(camera.light.y)&3u)!=0u && camera.sky.w>0.;
 if(environment){sun=camera.direction.xyz;}
 let v=select(-relative*inverseSqrt(max(.0000001,dot(relative,relative))),camera.back.xyz,ortho);
 if(footprint>0. && dot(n,v)<0.){
   out.clip=vec4f(0.,0.,-1.,1.);
   return out;
 }
 let ndl=max(0.,dot(n,sun));
 let edge=1.-clamp(abs(dot(n,v)),0.,1.);
 let diffuse=(.26+.78*ndl+.10*n.y)*(.52+.56*p.pos.w);
 let spec=max(0.,dot(reflect(-sun,n),v));
 let spec2=spec*spec;
 let spec8=spec2*spec2*spec2*spec2;
 let spec16=spec8*spec8;
 let metal=p.normal.w;
 let glint=mix(.12*spec8,.78*spec16*spec16,metal)+.14*edge*edge*edge;
 let surface=mix(vec3f(1.),p.color.rgb,metal*.65);
 var lit=p.color.rgb*diffuse+surface*glint;
 if(environment){
   let ambient=mix(camera.ground.rgb,camera.sky.rgb,clamp(.5+.5*n.y,0.,1.));
   let irradiance=ambient+.78*ndl*camera.energy.rgb;
   let reflection=mix(.12*spec8,.78*spec16*spec16,metal)*select(0.,1.,ndl>0.);
   if((u32(camera.light.y)&2u)!=0u){
     let step=shadow.grid.z;
     let world=relative+vec3f(camera.right.w,camera.up.w,camera.back.w)+n*(1.15*step);
     out.sunPos=vec3f((world.xz-world.y*shadow.slope.xy-shadow.grid.xy)/step,world.y+.02*step);
     let direct=(.78*ndl*camera.energy.rgb+.18*ambient)*p.color.rgb*(.52+.56*p.pos.w);
     out.direct=(direct+surface*camera.energy.rgb*reflection)*a.tint.rgb*camera.light.x*shadow.grid.w;
   }
   lit=p.color.rgb*irradiance*(.52+.56*p.pos.w)
      +surface*(camera.energy.rgb*reflection+ambient*(.54*edge*edge*edge));
 }
 if(camera.light.z>0. && camera.ground.w>0.){
   out.relative=relative;
   out.normal=n;
   out.albedo=vec4f(p.color.rgb*(.52+.56*p.pos.w)*a.tint.rgb,metal);
   out.specular=surface*a.tint.rgb;
 }
 for(var i=0u;i<u32(camera.light.z);i++){
   let lamp=camera.lamps[i];
   if(lamp.energy.w>0.){continue;}
   let delta=lamp.relative.xyz-relative;
   let dist2=dot(delta,delta);
   let weight=max(0.,1.-dist2*lamp.relative.w);
   let l=delta*inverseSqrt(max(1.e-10,dist2));
   let cosine=max(0.,dot(n,l));
   let highlight=max(0.,dot(reflect(-l,n),v));
   let h2=highlight*highlight;
   let h8=h2*h2*h2*h2;
   let local=p.color.rgb*(.52+.56*p.pos.w)+surface*mix(.12*h8,.78*h8*h8,metal);
   lit+=local*lamp.energy.rgb*(weight*weight*cosine);
 }
 // The negative hit radius marks an immutable metric instance. Other
 // splats, walls and ceilings cannot receive ground contact shadows.
 if(camera.light.y>=4. && a.hit.w<0. && n.y>.9999){
   out.relative=relative;
   out.preserved=vec4f(p.color.rgb*a.surface.z*a.tint.rgb*camera.light.x,1.);
 }
 lit+=p.color.rgb*a.surface.z;
 out.color=(lit*a.tint.rgb+heat*vec3f(1.,.32,.05))*camera.light.x;
 if(camera.light.w>0.){
   let fog=camera.light.w*smoothstep(0.,1.,(d-camera.direction.w)*camera.energy.w);
   out.direct*=1.-fog;
   if(out.preserved.w>0.){out.preserved=vec4f(mix(out.preserved.rgb,camera.fog.rgb*camera.light.x,fog),1.);}
   out.color=mix(out.color,camera.fog.rgb*camera.light.x,fog);
 }
 return out;
}
@vertex fn single(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32)->Output{
 return project(i,id,vec2f(0.));
}
@vertex fn splat(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32)->Output{
 let corners=array<vec2f,6>(vec2f(-1.,1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(1.,-1.));
 let a=objects[id];
 var row=i/6u;
 if(a.info.w<0.){
   let eye=vec3f(camera.right.w-a.right.w,camera.up.w-a.up.w,camera.back.w-a.back.w);
   let direction=select(eye,camera.back.xyz,camera.lens.z>0.);
   let axis=row%3u;
   row=2u*row+select(0u,1u,direction[axis]>0.);
   if(row>=u32(a.hit.x)){
     var hidden:Output;
     hidden.clip=vec4f(0.,0.,-1.,1.);
     return hidden;
   }
 }
 return project(row,id,corners[i%6u]);
}
@fragment fn pixel(in:Output)->@location(0) vec4f{return shade(in);}
@fragment fn disc(in:Output)->@location(0) vec4f{
 if(dot(in.uv,in.uv)>1.){discard;}
 return shade(in);
}
`

function packInstance(a,i,s,bones,cursor,count,inlineExtent){
  basis(a,i,s)
  const tint=vector(s.tint??white,'tint')
  a[i+12]=tint[0];a[i+13]=tint[1];a[i+14]=tint[2];a[i+15]=s.size??1
  a[i+16]=s.scale??1;a[i+17]=cursor;a[i+18]=0
  a[i+19]=s.coverage>0 ? 900*s.coverage/Math.sqrt(Math.max(1,count/6)) : 0
  if(inlineExtent){
    const d=s.dimensions
    a[i+25]=d[0];a[i+26]=d[1];a[i+27]=d[2]
  }else if(s.rig){
    const {ranges,matrices}=s.rig,n=ranges.length/2
    if(!Number.isInteger(n)||matrices.length!==12*n||BONE*(cursor+n)>bones.length)throw RangeError('joint capacity or malformed rig')
    a[i+18]=n
    for(let k=0;k<n;k++){
      const b=BONE*cursor++
      for(let j=0;j<12;j++)bones[b+j]=finite(matrices[12*k+j],'joint transform')
      bones[b+12]=ranges[2*k];bones[b+13]=ranges[2*k+1]
    }
  }
  const startBroken=cursor
  const emission=finite(s.emission??0,'instance.emission')
  if(emission<0||emission>4)throw RangeError('instance.emission')
  a[i+30]=emission
  if(s.broken?.length){
    const now=finite(s.time,'instance.time')
    for(const part of s.broken){
      if(now-part.at<.28)continue
      if((cursor+1)*BONE>bones.length)throw RangeError('detached part capacity')
      // Insert into the tail after the animated joints, sorted for WGSL.
      let j=cursor++
      while(j>startBroken&&bones[(j-1)*BONE+12]>part.id){
        bones[j*BONE+12]=bones[(j-1)*BONE+12];j--
      }
      bones[j*BONE+12]=part.id
    }
  }
  a[i+31]=cursor-startBroken
  if(s.partImpacts?.length)a[i+24]=0
  else packImpact(a,i+20,s.impact)
  return cursor
}

// First ten floats have the same layout for an instance-wide hit and a
// per-part hit. A nonpositive global clock remains an exact bypass.
function packImpact(a,i,impact){
  a[i+4]=Math.max(0,finite(impact?.age??0,'impact.age'))
  if(!a[i+4])return
  const p=vector(impact.center??origin,'impact.center')
  a[i]=p[0];a[i+1]=p[1];a[i+2]=p[2]
  a[i+3]=positive(impact.radius??1200,'impact.radius')
  a[i+5]=finite(impact.impulse??320,'impact.impulse')
  a[i+6]=positive(impact.gravity??980,'impact.gravity')
  a[i+7]=finite(impact.floor??-900,'impact.floor')
  a[i+8]=finite(impact.cell??0,'impact.cell')
  a[i+9]=finite(impact.burn??0,'impact.burn')
  if(a[i+5]<0||a[i+8]<0||a[i+9]<0||a[i+9]>1)throw RangeError('impact')
}

// Pack only the visible, validated records returned by createDrawPlan.
// Always reserve mandatory joint and detached-part tables for ALL objects
// before allocating optional hits. No extra pass on scenes without part hits.
export function packDrawInstances(items,data,bones,stats){
  let cursor=0,first=items.length
  stats.inlineExtents=0
  for(let i=0;i<items.length;i++){
    const {instance,count,inlineExtent}=items[i]
    cursor=packInstance(data,i*STRIDE,instance,bones,cursor,count,inlineExtent)
    if(items[i].diameter!==undefined)data[i*STRIDE+15]=items[i].diameter
    if(inlineExtent){
      data[i*STRIDE+23]=-2
      stats.inlineExtents++
    }else if(data[i*STRIDE+24]<=0)data[i*STRIDE+23]=isMetricInstance(instance)?-1:0
    if(items[i].quads===2){
      // These metric instances never have damage or broken joints.
      data[i*STRIDE+19]*=-1
      data[i*STRIDE+20]=count
    }
    if(first===items.length&&instance.partImpacts?.length)first=i
  }
  stats.joints=cursor
  stats.droppedPartImpacts=0
  for(let i=first;i<items.length;i++){
    const list=items[i].instance.partImpacts
    if(!list?.length)continue
    const base=i*STRIDE,start=cursor
    const hidden=data[base+17]+data[base+18],end=hidden+data[base+31]
    // The world supplies oldest first. Prioritize the newest visible hits
    // under pressure, sorting just the accepted records by native part ID.
    hit: for(let k=list.length-1;k>=0;k--){
      const impact=list[k]
      if(!(impact.age>0))continue
      for(let j=hidden;j<end;j++){
        const key=bones[j*BONE+12]
        if(key===impact.id)continue hit
        if(key>impact.id)break
      }
      if((cursor+1)*BONE>bones.length){
        stats.droppedPartImpacts++
        continue
      }
      let j=cursor
      while(j>start&&bones[(j-1)*BONE+12]>impact.id)j--
      if(j<cursor)bones.copyWithin((j+1)*BONE,j*BONE,cursor*BONE)
      packImpact(bones,j*BONE,impact)
      bones[j*BONE+12]=impact.id
      cursor++
    }
    if(cursor>start){
      data[base+24]=start-cursor
      data[base+25]=start
    }
  }
  stats.partImpacts=cursor-stats.joints
  return cursor
}

/**
 * register(key, rows) uploads a decoded Float32Array once. Keep its RVP prefix
 * order. draw(view, width, height, camera, instances, options) owns one pass
 * and submits it. The caller owns the GPU device and target texture.
 *
 * Instance {key, position, yaw,pitch,roll, scale, size, tint, rig?, impact?,
 * emission?}. Emission 0..4 adds the original particle color before tint/fog.
 * rig = sampled createRig() with sorted inclusive part ranges. impact = {age,
 * center, radius, impulse, gravity, floor, cell, burn}, in local RVP units and
 * seconds. Supply boundsRadius in local units to cull animated instances.
 * A nonempty partImpacts array overrides impact. Supply up to 8 unique RVP
 * part IDs, each with {id,...impact}. Every active, still visible part hit
 * uses one spare maxJoints slot. See stats.partImpacts and droppedPartImpacts.
 * options.lighting = { directional:{direction,color,intensity}, sky, ground,
 *   fog:{start,end,color,strength}, points:[{position,radius,color,intensity,shadow}] }.
 * Every field is optional except point positions. Up to two local lights.
 * Colors incl. sky and ground are [r,g,b] linear 0..1. Intensities 0..16.
 * Fog strength 0..1. No shadows or fog on the clear background.
 * options.contactMap = createContactMap(config.contactShadows)(world) after frame().
 * options.shadows = createSunMap(settings,options.lighting)(world.map).
 * options.lampMaps = createLampMaps(options.lighting)(world.map) when a
 * point has shadow > 0. Only its direct illumination is attenuated.
 * options.sky = {zenith,horizon,nadir,sunDirection,sunColor,sunRadius}.
 * RGB 0..1, sunDirection points toward a distant sun in world coordinates,
 * radius in radians [.0001,pi/2]. Omit direction for a gradient alone.
 */
export async function createRenderer({device,format='bgra8unorm',maxInstances=1024,
    maxJoints=4096,pointBudget=250000,maxBytes=128*1024*1024}={}){
  const plan=createDrawPlan({maxInstances,pointBudget})
  integer(maxJoints,262144,'maxJoints');integer(maxBytes,2**31,'maxBytes')
  const V=GPUShaderStage.VERTEX,U=GPUBufferUsage
  const binding=(binding,type)=>({binding,visibility:type==='uniform'?V|GPUShaderStage.FRAGMENT:V,buffer:{type}})
  const common=device.createBindGroupLayout({entries:[binding(0,'uniform'),binding(1,'read-only-storage'),binding(2,'read-only-storage'),
    {...binding(3,'read-only-storage'),visibility:V|GPUShaderStage.FRAGMENT},
    {...binding(4,'read-only-storage'),visibility:GPUShaderStage.FRAGMENT},
    {...binding(5,'read-only-storage'),visibility:GPUShaderStage.FRAGMENT},
    {...binding(6,'read-only-storage'),visibility:GPUShaderStage.FRAGMENT}]})
  const model=device.createBindGroupLayout({entries:[binding(0,'read-only-storage')]})
  const layout=device.createPipelineLayout({bindGroupLayouts:[common,model]})
  const module=device.createShaderModule({label:'Vision RVP game',code:shader})
  const depthFormat='depth24plus'
  const pipelines=await Promise.all([0,1].map(q=>device.createRenderPipelineAsync({
    label:q?'RVP discs':'RVP points',layout,
    vertex:{module,entryPoint:q?'splat':'single'},
    fragment:{module,entryPoint:q?'disc':'pixel',targets:[{format}]},
    primitive:{topology:q?'triangle-list':'point-list'},
    depthStencil:{depthWriteEnabled:true,depthCompare:'less-equal',format:depthFormat}
  })).concat(device.createRenderPipelineAsync({
    label:'RVP sky',layout:device.createPipelineLayout({bindGroupLayouts:[common]}),
    vertex:{module,entryPoint:'atmosphere'},
    fragment:{module,entryPoint:'skyColor',targets:[{format}]},
    primitive:{topology:'triangle-list'},
    depthStencil:{depthWriteEnabled:false,depthCompare:'always',format:depthFormat}
  })))
  const data=new Float32Array(STRIDE*maxInstances),bones=new Float32Array(BONE*maxJoints)
  const create=(size,usage)=>device.createBuffer({size,usage:usage|U.COPY_DST})
  const buffers=[create(GAME_FRAME_FLOATS*4,U.UNIFORM),create(data.byteLength,U.STORAGE),create(bones.byteLength,U.STORAGE)]
  const bind=(layout,buffers)=>device.createBindGroup({layout,entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))})
  // An unlit scene only needs a minimum-size binding for the unused map.
  buffers.push(create(48,U.STORAGE),create(4,U.STORAGE),create(4,U.STORAGE),create(48,U.STORAGE))
  const lastLamp=[null,null]
  let globals=bind(common,buffers),lastShadow,lastContact
  const assets=new Map()
  let serial=0,bytes=0,depth,depthView,closed=false
  function register(key,rows){
    if(closed)throw Error('renderer destroyed')
    if(assets.has(key)||key==null)throw Error('invalid or duplicate point buffer key')
    if(!(rows instanceof Float32Array)||!rows.length||rows.length%12)throw TypeError('expected decoded RVP rows')
    const n=rows.byteLength
    if(n+bytes>maxBytes||n>device.limits.maxStorageBufferBindingSize)throw RangeError('RVP memory budget')
    let squared=0,pairs=key===METRIC_KEY
    for(let i=0;i<rows.length;i+=12){
      const x=rows[i],y=rows[i+1],z=rows[i+2]
      squared=Math.max(squared,x*x+y*y+z*z)
      if(pairs){
        const face=i/12%6,axis=face>>1,sign=face%2?1:-1
        pairs=Math.abs(x)<=450&&Math.abs(y)<=450&&Math.abs(z)<=450&&rows[i+axis]===sign*450&&rows[i+11]===face&&rows[i+4+axis]===sign&&
          rows[i+4+(axis+1)%3]===0&&rows[i+4+(axis+2)%3]===0
      }
      for(let j=3;j<12;j++)if(!Number.isFinite(rows[i+j]))throw Error('invalid RVP attribute')
    }
    const radius=finite(Math.sqrt(squared),'RVP radius')
    const buffer=create(n,U.STORAGE)
    try{
      device.queue.writeBuffer(buffer,0,rows)
      const group=bind(model,[buffer])
      assets.set(key,{group,buffer,id:++serial,radius,count:rows.length/12,bytes:n,pairs})
      bytes+=n
      return {count:rows.length/12,radius,bytes:n}
    }catch(error){buffer.destroy();throw error}
  }
  function unregister(key){
    const item=assets.get(key)
    if(!item)return false
    item.buffer.destroy();bytes-=item.bytes
    return assets.delete(key)
  }
  function draw(view,width,height,camera,instances,options={}){
    if(closed)throw Error('renderer destroyed')
    const {frame,items,stats}=plan(assets,width,height,camera,instances,options)
    if(width>device.limits.maxTextureDimension2D||height>device.limits.maxTextureDimension2D)throw RangeError('viewport')
    const cursor=packDrawInstances(items,data,bones,stats)
    if(!depth||depth.width!==width||depth.height!==height){
      depth?.destroy()
      depth=device.createTexture({size:[width,height],format:depthFormat,usage:GPUTextureUsage.RENDER_ATTACHMENT})
      depthView=depth.createView()
    }
    const queue=device.queue
    let shadowBytes=0,lampUploadedBytes=0,lampMaps=0,rebind=false
    for(let i=0;i<frame[22];i++){
      if(!frame[51+8*i])continue
      const light=options.lighting.points[i],sample=options.lampMaps?.[i]
      const pos=sample?.position
      if(!(sample?.data instanceof Float32Array)||sample.data.length!==LAMP_FLOATS||
         sample.radius!==(light.radius??4)||!pos||pos.length!==3||pos[0]!==light.position[0]||
         pos[1]!==light.position[1]||pos[2]!==light.position[2])
        throw RangeError('lampMaps: expected matching depth for light '+i)
    }
    const contactMap=options.contactMap
    if(contactMap!=null){
      const {data,casters,firstRow,lastRow}=contactMap
      if(firstRow!==undefined||lastRow!==undefined){
        if(!Number.isInteger(firstRow)||!Number.isInteger(lastRow)||firstRow<0||firstRow>lastRow||lastRow>=CONTACT_SIDE)
          throw RangeError('contactMap: invalid row range')
      }
      if(!(data instanceof Float32Array)||data.length!==CONTACT_FLOATS||
         !Number.isFinite(data[0])||!Number.isFinite(data[1])||
         !Number.isFinite(data[2])||data[2]<=0||!(data[3]>=0&&data[3]<=1)||
         !Number.isSafeInteger(casters)||casters<0||casters>32)
        throw RangeError('contactMap: expected a valid contact field')
    }
    const shadows=options.shadows
    if(shadows){
      if(!options.lighting?.directional||!(shadows.data instanceof Float32Array)||shadows.data.length!==SUN_FLOATS)
        throw RangeError('shadows need a directional light and createSunMap data')
      if(shadows!==lastShadow){
        if(!lastShadow){
          buffers[3].destroy()
          buffers[3]=create(SUN_FLOATS*4,U.STORAGE)
          rebind=true
        }
        queue.writeBuffer(buffers[3],0,shadows.data)
        lastShadow=shadows
        shadowBytes=shadows.data.byteLength
      }
      frame[21]=2
    }
    for(let i=0;i<frame[22];i++){
      if(!frame[51+8*i])continue
      lampMaps++
      const sample=options.lampMaps[i]
      if(sample===lastLamp[i])continue
      if(!lastLamp[i]){
        buffers[4+i].destroy()
        buffers[4+i]=create(LAMP_FLOATS*4,U.STORAGE)
        rebind=true
      }
      queue.writeBuffer(buffers[4+i],0,sample.data)
      lastLamp[i]=sample
      lampUploadedBytes+=sample.data.byteLength
    }
    let contactUploadedBytes=0
    if(contactMap?.casters){
      if(contactMap!==lastContact){
        if(!lastContact){
          buffers[6].destroy()
          buffers[6]=create(CONTACT_FLOATS*4,U.STORAGE)
          rebind=true
        }
        // The CPU cache lends the same array across frames. Use the
        // immutable bounds of the last GPU submission and the new map.
        // This clears the old footprint even after skipped frames, camera
        // jumps, or an interval with zero casters and no transfer.
        const old=lastContact,field=contactMap.data
        if(old?.firstRow!==undefined&&contactMap.firstRow!==undefined){
          queue.writeBuffer(buffers[6],0,field,0,8)
          contactUploadedBytes=32
          const a=old.firstRow<contactMap.firstRow?old:contactMap
          const b=a===old?contactMap:old
          const rows=(first,last)=>{
            const index=8+first*2*CONTACT_SIDE,count=(last+1-first)*2*CONTACT_SIDE
            queue.writeBuffer(buffers[6],index*4,field,index,count)
            contactUploadedBytes+=count*4
          }
          if(b.firstRow>a.lastRow+4){
            rows(a.firstRow,a.lastRow)
            rows(b.firstRow,b.lastRow)
          }else rows(a.firstRow,Math.max(a.lastRow,b.lastRow))
        }else{
          queue.writeBuffer(buffers[6],0,field)
          contactUploadedBytes=field.byteLength
        }
        lastContact=contactMap
      }
      // Bit 2 travels in the mandatory camera prefix, so turning off
      // lighting and contact in one frame cannot leave a stale binding.
      frame[21]+=4
    }
    if(rebind)globals=bind(common,buffers)
    const frameFloats=options.sky!==undefined?GAME_FRAME_FLOATS:frame[21]?LIT_FRAME:FRAME
    queue.writeBuffer(buffers[0],0,frame,0,frameFloats)
    if(items.length)queue.writeBuffer(buffers[1],0,data,0,items.length*STRIDE)
    if(cursor)queue.writeBuffer(buffers[2],0,bones,0,cursor*BONE)
    const encoder=device.createCommandEncoder()
    const pass=encoder.beginRenderPass({
      colorAttachments:[{view,loadOp:'clear',storeOp:'store',clearValue:options.clearColor??clear}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
    })
    pass.setBindGroup(0,globals)
    let asset,mode=-1,vertices=0,submittedPoints=0
    if(options.sky!==undefined){
      pass.setPipeline(pipelines[2])
      pass.draw(3)
      vertices=3
    }
    for(let i=0;i<items.length;){
      const a=items[i]
      let next=i+1
      while(next<items.length&&items[next].asset===a.asset&&items[next].quads===a.quads&&items[next].count===a.count)next++
      if(mode!==a.quads){mode=a.quads;pass.setPipeline(pipelines[mode?1:0])}
      if(asset!==a.asset){asset=a.asset;pass.setBindGroup(1,asset.group)}
      const prefix=mode===2?Math.ceil(a.count/2):a.count
      submittedPoints+=prefix*(next-i)
      const n=prefix*(mode?6:1)
      pass.draw(n,next-i,0,i)
      vertices+=n*(next-i);i=next
    }
    pass.end();queue.submit([encoder.finish()])
    options.pickView?.capture(frame,items)
    return {...stats,vertices,submittedPoints,modelBytes:bytes,lampMaps,lampUploadedBytes,
      lampBytes:(Number(!!lastLamp[0])+Number(!!lastLamp[1]))*LAMP_FLOATS*4,
      contactBytes:lastContact?CONTACT_FLOATS*4:0,contactUploadedBytes,contactCasters:contactMap?.casters??0,
      uploadedBytes:shadowBytes+lampUploadedBytes+contactUploadedBytes+4*(frameFloats+STRIDE*items.length+BONE*cursor)}
  }
  function destroy(){
    if(closed)return
    closed=true
    for(const key of assets.keys())unregister(key)
    for(const b of buffers)b.destroy()
    depth?.destroy()
  }
  return {register,unregister,draw,destroy}
}
