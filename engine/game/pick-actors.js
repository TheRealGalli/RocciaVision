// Pick the fitted volumes at the pose submitted to WebGPU. The map and
// actor geometry use the same camera-depth parameter. A volume describes
// a part's rest cloud, not individual protruding or ejected particles.
import {createPrecision,updatePrecision,precisionTime,precisionNormal} from './precision.js'

// The optional authored parent sphere can be smaller than its children.
// Derive a conservative local bound from the actual centres instead.
function enclose(spheres){
  if(!spheres||spheres.length<8)return null
  const mid=[0,0,0]
  for(let k=0;k<3;k++){
    let lo=Infinity,hi=-Infinity
    for(const s of spheres){
      lo=Math.min(lo,s.anchor[k])
      hi=Math.max(hi,s.anchor[k])
    }
    mid[k]=(lo+hi)*.5
  }
  let span=0,radius=0
  for(const s of spheres){
    const [x,y,z]=s.anchor
    span=Math.max(span,Math.hypot(x-mid[0],y-mid[1],z-mid[2]))
    radius=Math.max(radius,s.restRadius)
  }
  return {mid,span,radius,x:0,y:0,z:0,r:0}
}
function model(actor){
  const parts=[]
  let size=0
  for(const p of actor.parts){
    const count=p.spheres?.length??1
    parts.push({id:p.id,start:size,count,bound:null,stretch:1,computed:-1})
    size+=4*count
  }
  if(!parts.length){
    parts.push({id:null,start:0,count:1,bound:null})
    size=4
  }
  return {actor,parts,size,rest:null,id:actor.id,centers:null,computed:-1}
}
function cacheRest(def){
  // Only for actors actually submitted. An invisible first-person body
  // can have the largest fitted cloud in the world and cost no extra rows.
  const rest=def.rest=new Float64Array(def.size)
  let i=0
  for(let j=0;j<def.actor.parts.length;j++){
    const p=def.actor.parts[j],part=def.parts[j]
    part.bound=enclose(p.spheres)
    if(p.cylinder||p.box)part.shape={geometry:createPrecision(p,def.actor.scale),center:null}
    for(const sphere of p.spheres??[p]){
      rest.set(sphere.anchor,i)
      rest[i+3]=sphere.restRadius
      i+=4
    }
  }
}
function poseFor(def){
  if(!def.rest)cacheRest(def)
  return {def,active:new Uint8Array(def.parts.length),rig:def.actor.rig?.createPoseBuffer(),
    frame:-1,x:0,y:0,z:0,yaw:0,scale:1,radius:0,c:1,s:0}
}
function capture(p,frame){
  const a=p.def.actor,v=a.visual
  p.frame=frame
  p.x=v.position[0];p.y=v.position[1];p.z=v.position[2]
  p.yaw=v.yaw??0;p.scale=v.scale
  p.radius=a.radius
  if(p.rig)p.rig.matrices.set(v.rig.matrices)
  if(!a.parts.length)p.active[0]=Number(a.health>0)
  else for(let j=0;j<a.parts.length;j++)p.active[j]=Number(a.health>0&&a.parts[j].health!==0)
}

function expand(p,part,tmp){
  if(part.computed===p.frame)return
  const {start,count,id,stretch}=part
  const {rest,centers:out}=p.def
  for(let i=start;i<start+4*count;i+=4){
    tmp[0]=rest[i];tmp[1]=rest[i+1];tmp[2]=rest[i+2]
    if(p.rig)p.rig.point(id,tmp,tmp)
    out[i]=p.x+p.c*tmp[0]-p.s*tmp[2]
    out[i+1]=p.y+p.scale*tmp[1]
    out[i+2]=p.z+p.s*tmp[0]+p.c*tmp[2]
    out[i+3]=rest[i+3]*stretch
  }
  part.computed=p.frame
}

// Compute world centres only if the caller actually wants actor hits.
// The session can only read one completed frame at a time. One temporary
// buffer per actor therefore suffices even with two more draws in flight.
function prepare(p,tmp){
  const {def,rig}=p
  if(def.computed===p.frame)return
  const {parts,rest}=def
  const out=def.centers??=new Float64Array(rest.length)
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  p.c=c*p.scale;p.s=s*p.scale
  for(let j=0;j<parts.length;j++){
    if(!p.active[j])continue
    const part=parts[j],{id,bound,shape}=part
    if(id===null){
      out[0]=p.x;out[1]=p.y;out[2]=p.z;out[3]=p.radius
      continue
    }
    part.stretch=rig?.stretch(id)??1
    // Keep the axis and centre on the submitted pose, independent of the
    // live collider and of any newer frame still in flight. One volume
    // occupies slot zero for locate, even with an opening through its centre.
    if(shape){
      shape.center??=out.subarray(part.start,part.start+3)
      updatePrecision(shape.geometry,rig,id,c,s,true)
    }
    if(!bound){expand(p,part,tmp);continue}
    const mid=rig?rig.point(id,bound.mid,tmp):bound.mid
    bound.x=p.x+p.c*mid[0]-p.s*mid[2]
    bound.y=p.y+p.scale*mid[1]
    bound.z=p.z+p.s*mid[0]+p.c*mid[2]
    bound.r=(bound.span*p.scale+bound.radius)*part.stretch*1.000001+1e-8
  }
  def.computed=p.frame
}

// Two walls can lie on one ray. If the first entrance is clipped, restart
// at the closest approach to the bore axis between them. Starting at the
// near plane itself could place the ray in material and invent a surface.
function oppositeWall(ray,shape,far,tmp){
  const [u,v,w]=shape.geometry.axis,q=shape.center,o=ray.position,d=ray.delta
  const x=q[0]-o[0],y=q[1]-o[1],z=q[2]-o[2]
  const a=d[1]*w-d[2]*v,b=d[2]*u-d[0]*w,c=d[0]*v-d[1]*u
  const n=a*a+b*b+c*c
  if(!n)return Infinity
  const mid=((y*w-z*v)*a+(z*u-x*w)*b+(x*v-y*u)*c)/n
  if(mid<=0||mid>=far)return Infinity
  for(let k=0;k<3;k++)tmp[k]=o[k]+d[k]*mid
  ray.position=tmp
  const t=precisionTime(ray,far-mid,shape)
  return t>0?mid+t:Infinity
}

function intersect(p,origin,dir,a,near,far,hits,layers,tmp,ray){
  const {parts,centers:q,id:actor}=p.def
  const dx=dir[0],dy=dir[1],dz=dir[2]
  for(let j=0;j<parts.length;j++){
    if(!p.active[j])continue
    const {id:part,start,count,bound,shape}=parts[j]
    if(bound){
      const x=bound.x-origin[0],y=bound.y-origin[1],z=bound.z-origin[2]
      const u=y*dz-z*dy,v=z*dx-x*dz,w=x*dy-y*dx
      if(u*u+v*v+w*w>bound.r*bound.r*a)continue
      expand(p,parts[j],tmp)
    }
    let best=Infinity,index=-1
    if(shape){
      // The unnormalised camera ray parameter already measures depth.
      ray.position=origin
      best=precisionTime(ray,far,shape)
      if(best<near&&shape.geometry.innerRadius)best=oppositeWall(ray,shape,far,tmp)
      if(best<near||best>far)continue
      index=start
    }else for(let i=start;i<start+4*count;i+=4){
      const x=q[i]-origin[0],y=q[i+1]-origin[1],z=q[i+2]-origin[2],r=q[i+3]
      const b=x*dx+y*dy+z*dz
      if(b<=0||r<=0)continue
      // |dir x offset| avoids cancellation on small distant parts.
      const u=y*dz-z*dy,v=z*dx-x*dz,w=x*dy-y*dx
      const h=r*r*a-(u*u+v*v+w*w)
      if(h<0)continue
      const depth=(b-Math.sqrt(h))/a
      if(depth<near||depth>far||depth>=best)continue
      best=depth;index=i
    }
    if(index<0||hits.length===layers&&best>=hits[layers-1].depth)continue
    const point=[0,0,0],normal=[0,0,0]
    for(let k=0;k<3;k++){
      point[k]=origin[k]+dir[k]*best
      if(!shape)normal[k]=(point[k]-q[index+k])/q[index+3]
    }
    if(shape){
      ray.position=point
      ray.best=best
      precisionNormal(ray,shape,normal)
    }
    // Preserve metric cover first on ties, followed by actor/part order.
    let at=hits.length
    while(at&&hits[at-1].depth>best)at--
    hits.splice(at,0,{type:'actor',actor,part,sphere:(index-start)/4,depth:best,point,normal})
    if(hits.length>layers)hits.pop()
  }
}

export function createActorPicker(actors){
  const models=actors.map(model)
  const byVisual=new Map(models.map(d=>[d.actor.visual,d]))
  const byId=new Map(models.map(d=>[d.id,d]))
  return function createActorView(){
    const poses=new Map(),tmp=[0,0,0],visible=[]
    const ray={position:null,delta:null,direction:null,radius:0,from:1,span:0,best:0}
    let frame=-1,ready=false
    function begin(serial){
      frame=serial
      visible.length=0
      ready=false
    }
    function add(instance){
      const def=byVisual.get(instance)
      if(!def)return
      let p=poses.get(def.id)
      if(!p){p=poseFor(def);poses.set(def.id,p)}
      if(p.frame===frame)return
      capture(p,frame)
      visible.push(p)
    }
    function update(){
      if(ready)return
      visible.sort((a,b)=>a.def.id-b.def.id)
      for(const p of visible)prepare(p,tmp)
      ready=true
    }
    function hit(origin,dir,near,far,hits,layers){
      update()
      const a=dir[0]*dir[0]+dir[1]*dir[1]+dir[2]*dir[2]
      ray.direction=ray.delta=dir
      for(const p of visible)intersect(p,origin,dir,a,near,far,hits,layers,tmp,ray)
    }
    function target({actor,part,sphere=0}){
      const def=byId.get(actor)
      const result={actor,part:part??null,sphere,point:null,depth:null,uv:null,front:null,status:'missing'}
      if(!def)return result
      const j=part===undefined?0:def.parts.findIndex(q=>q.id===part)
      if(j<0||sphere>=def.parts[j].count)return result
      result.part=def.parts[j].id
      const p=poses.get(actor)
      if(!p||p.frame!==frame){result.status='notSubmitted';return result}
      if(!p.active[j]){result.status='inactive';return result}
      update()
      if(def.parts[j].bound)expand(p,def.parts[j],tmp)
      const i=def.parts[j].start+4*sphere,q=def.centers
      result.point=[q[i],q[i+1],q[i+2]]
      return result
    }
    return {begin,add,hit,target,get count(){return visible.length}}
  }
}
