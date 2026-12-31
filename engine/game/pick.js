// Metric surface queries. No depth readback and no dependence on physics
// bodies, external models, point density or a second simulation step.
import {isMetricInstance} from './map.js'
import {createActorPicker} from './pick-actors.js'

const check=(ok,why)=>{if(!ok)throw RangeError('pick: '+why)}
const labels=['minX','maxX','bottom','top','minZ','maxZ']
const fields=['op','id','expectedVersion','expectedFrame','points','layers','solidsOnly','actors']
const locateFields=['op','id','expectedVersion','expectedFrame','targets','actors']
function validateTargets(targets,actors=false){
  check(Array.isArray(targets)&&targets.length>0&&targets.length<=16,'expected 1..16 targets')
  for(const entry of targets){
    check(entry&&typeof entry==='object'&&!Array.isArray(entry),'invalid target')
    if(Object.hasOwn(entry,'actor')){
      check(actors&&Object.keys(entry).every(k=>k==='actor'||k==='part'||k==='sphere'),'actor target requires actors')
      const {actor,part,sphere=0}=entry
      check(Number.isSafeInteger(actor)&&actor>=0,'invalid actor')
      check(part===undefined||part===null||Number.isSafeInteger(part),'invalid part')
      check(Number.isInteger(sphere)&&sphere>=0&&sphere<64,'invalid sphere')
      continue
    }
    check(Object.keys(entry).every(k=>k==='id'||k==='component'||k==='face'),'invalid target')
    const {id,component=0,face}=entry
    check(typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(id),'invalid id')
    check(Number.isInteger(component)&&component>=0&&component<64,'invalid component')
    check(face===undefined||labels.includes(face),'invalid face')
  }
}
function validate(points,layers=1,solidsOnly=false){
  check(Number.isInteger(layers)&&layers>=1&&layers<=8,'layers must be 1..8')
  check(typeof solidsOnly==='boolean','solidsOnly must be boolean')
  check(Array.isArray(points)&&points.length>=1&&points.length<=16,'expected 1..16 points')
  for(const p of points)check(Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&
    p[0]>=0&&p[0]<=1&&p[1]>=0&&p[1]<=1,'expected normalized [u,v]')
}
export function validatePick(request){
  const locate=request?.op==='locate',keys=locate?locateFields:fields
  check((locate||request?.op==='pick')&&Object.keys(request).every(k=>keys.includes(k)),'unexpected command field')
  check(Number.isSafeInteger(request.expectedVersion)&&request.expectedVersion>=0,'expectedVersion required')
  if(request.expectedFrame!==undefined)
    check(Number.isSafeInteger(request.expectedFrame)&&request.expectedFrame>0,'invalid expectedFrame')
  check(request.actors===undefined||typeof request.actors==='boolean','actors must be boolean')
  check(!request.actors||!request.solidsOnly,'actors and solidsOnly are mutually exclusive')
  if(locate)validateTargets(request.targets,request.actors)
  else validate(request.points,request.layers,request.solidsOnly)
}

// Invert the actual float32 camera rows sent to WebGPU. Their rounded
// coefficients need not be exactly orthogonal. Parameter t then means
// camera-space depth in metres, including for off-centre perspective rays.
function inverse(f){
  check(f instanceof Float32Array&&f.length>=18,'expected draw frame')
  for(let i=0;i<18;i++)check(Number.isFinite(f[i]),'invalid frame')
  check(f[12]>0&&f[13]>0&&(f[14]===0||f[14]===1)&&f[15]>0&&f[17]>0&&f[16]/f[17]>f[15],'invalid lens')
  const rows=new Float64Array(9)
  for(let i=0;i<3;i++){
    const a=4*((i+1)%3),b=4*((i+2)%3)
    rows[i*3]=f[a+1]*f[b+2]-f[a+2]*f[b+1]
    rows[i*3+1]=f[a+2]*f[b]-f[a]*f[b+2]
    rows[i*3+2]=f[a]*f[b+1]-f[a+1]*f[b]
  }
  const determinant=f[0]*rows[0]+f[1]*rows[1]+f[2]*rows[2]
  check(Math.abs(determinant-1)<1e-5,'invalid camera basis')
  for(let i=0;i<9;i++)rows[i]/=determinant
  return rows
}

// Metric snapshots never change. Cache only on demand and let the map
// release the table with the revision. Solid stairs share exact edge
// coordinates between neighbouring treads, even on a decimal grid.
const tables=new WeakMap()
function table(snapshot){
  let cached=tables.get(snapshot)
  if(cached)return cached
  const {instances,boxes,elements}=snapshot
  const bounds=new Float64Array(instances.length*6),owners=[]
  let cursor=0,owner=0
  for(let i=0;i<instances.length;i++){
    const instance=instances[i]
    while(elements[owner].id!==instance.elementId)owner++
    const item=elements[owner]
    owners.push(item)
    const b=item.solid?boxes[cursor++]:null
    for(let k=0;k<3;k++){
      bounds[6*i+k]=b?b.min[k]:instance.position[k]-instance.dimensions[k]*.5
      bounds[6*i+k+3]=b?b.max[k]:instance.position[k]+instance.dimensions[k]*.5
    }
  }
  cached={bounds,owners}
  tables.set(snapshot,cached)
  return cached
}

function query(snapshot,frame,points,{layers=1,solidsOnly=false},submitted,actors){
  validate(points,layers,solidsOnly)
  const basis=inverse(frame),ortho=frame[14]===1
  const near=frame[15],far=frame[16]/frame[17]
  const {bounds,owners}=table(snapshot),items=snapshot.instances
  // Filter once per command, even when the caller scans a whole grid.
  // Keep the map's deterministic order, independent of GPU batch sorting.
  const candidates=new Uint16Array(items.length)
  let size=0
  for(let i=0;i<items.length;i++){
    if(solidsOnly&&!owners[i].solid||submitted&&!submitted.has(items[i]))continue
    candidates[size++]=i
  }
  const origin=new Float64Array(3),dir=new Float64Array(3)
  const depths=new Float64Array(layers),indices=new Uint16Array(layers),faces=new Uint8Array(layers)
  const result=[]
  for(const [u,v] of points){
    const x=(2*u-1)/frame[12],y=(1-2*v)/frame[13]
    for(let k=0;k<3;k++){
      const lateral=basis[k]*x+basis[k+3]*y
      origin[k]=frame[k*4+3]+(ortho?lateral:0)
      dir[k]=(ortho?0:lateral)-basis[k+6]
    }
    let count=0
    // Keep at most eight entries, sorted by depth then authored order.
    // The front face has to lie inside the clip range. In particular,
    // a clipped entrance never creates an imaginary wall at the near plane.
    next:for(let n=0;n<size;n++){
      const i=candidates[n]
      let entry=-Infinity,exit=far,face=-1
      for(let k=0;k<3;k++){
        const d=dir[k],o=origin[k],lo=bounds[i*6+k],hi=bounds[i*6+k+3]
        if(!d){
          if(o<lo||o>hi)continue next
          continue
        }
        const start=((d>0?lo:hi)-o)/d,end=((d>0?hi:lo)-o)/d
        if(start>entry){entry=start;face=k*2+Number(d<0)}
        if(end<exit)exit=end
        if(entry>exit||exit<near)continue next
      }
      if(entry<near||count===layers&&entry>=depths[count-1])continue
      let at=Math.min(count,layers-1)
      while(at>0&&depths[at-1]>entry){
        depths[at]=depths[at-1];indices[at]=indices[at-1];faces[at]=faces[at-1]
        at--
      }
      depths[at]=entry;indices[at]=i;faces[at]=face
      if(count<layers)count++
    }
    const hits=[]
    for(let j=0;j<count;j++){
      const i=indices[j],face=faces[j],depth=depths[j],item=owners[i]
      const point=[0,0,0],normal=[0,0,0],axis=face>>1
      for(let k=0;k<3;k++)point[k]=origin[k]+dir[k]*depth
      point[axis]=bounds[i*6+axis+(face%2)*3]
      normal[axis]=face%2?1:-1
      hits.push({elementId:item.id,component:items[i].component,solid:item.solid,
        parent:item.attach?.to??null,face:labels[face],depth,point,normal})
    }
    actors?.hit(origin,dir,near,far,hits,layers)
    result.push({uv:[u,v],hits})
  }
  return result
}

// CPU tools can use the projection immediately after planning, before the
// planner recycles its scratch frame. This variant considers the whole map.
export function pickMetric(snapshot,frame,points,options={}){
  return query(snapshot,frame,points,options)
}

// Project one nominated point per component. Visibility here describes
// that sample only. The rest of the same element can be in plain view.
function locate(snapshot,f,targets,submitted,actors){
  validateTargets(targets,!!actors)
  inverse(f)
  const {bounds}=table(snapshot),near=f[15],far=f[16]/f[17]
  const points=[],samples=[]
  function metricTarget({id,component=0,face}){
    const item={id,component,face:face??null,point:null,depth:null,uv:null,front:null,status:'missing'}
    const index=snapshot.instances.findIndex(x=>x.elementId===id&&x.component===component)
    if(index<0)return item
    const i=6*index,point=item.point=[0,0,0]
    for(let k=0;k<3;k++)point[k]=(bounds[i+k]+bounds[i+k+3])*.5
    if(face!==undefined){
      const side=labels.indexOf(face)
      point[side>>1]=bounds[i+(side>>1)+3*(side%2)]
    }
    if(submitted&&!submitted.has(snapshot.instances[index]))item.status='notSubmitted'
    return item
  }
  const locations=targets.map(target=>{
    const item=target.actor===undefined?metricTarget(target):actors.target(target)
    const {point}=item
    if(!point)return item
    const x=point[0]-f[3],y=point[1]-f[7],z=point[2]-f[11]
    const depth=item.depth=-(f[8]*x+f[9]*y+f[10]*z)
    if(depth<near||depth>far){item.status='outside';return item}
    const w=f[14]?1:depth
    const u=.5+.5*(f[0]*x+f[1]*y+f[2]*z)*f[12]/w
    const v=.5-.5*(f[4]*x+f[5]*y+f[6]*z)*f[13]/w
    if(u<0||u>1||v<0||v>1){item.status='outside';return item}
    item.uv=[u,v]
    if(item.status!=='notSubmitted')item.status='clipped'
    points.push(item.uv)
    samples.push(item)
    return item
  })
  if(points.length){
    const picks=query(snapshot,f,points,{},submitted,actors)
    for(let k=0;k<samples.length;k++){
      const entry=samples[k],front=entry.front=picks[k].hits[0]??null
      if(entry.status==='notSubmitted'||!front)continue
      const match=entry.actor!==undefined
        ?front.actor===entry.actor&&front.part===entry.part&&front.sphere===entry.sphere
        :front.elementId===entry.id&&front.component===entry.component&&(!entry.face||entry.face===front.face)
      if(match)entry.status='clear'
      else if(front.depth<=entry.depth+1e-8)entry.status='covered'
    }
  }
  return locations
}
export function locateMetric(snapshot,frame,targets){
  return locate(snapshot,frame,targets)
}

// Session holds at most two submissions in flight and one completed view.
// Copy the projection and submitted metric references while the renderer
// still owns the scratch draw list. No GPU buffers or mutable pose rows
// from the renderer are retained.
function slot(actors){
  const lens=new Float32Array(20),visible=[]
  return {lens,visible,actors,snapshot:null,captured:false,
    capture(frame,items){
      actors?.begin(this.frame)
      for(let i=0;i<20;i++)lens[i]=frame[i]
      let n=0
      for(let i=0;i<items.length;i++){
        const obj=items[i].instance
        if(isMetricInstance(obj))visible[n++]=obj
        else actors?.add(obj)
      }
      visible.length=n
      this.captured=true
    }}
}
export function createPickFrames(actors=[]){
  const actorView=createActorPicker(actors)
  const free=Array.from({length:3},()=>slot(actorView()))
  let current,serial=0
  function begin(snapshot,tick,alpha,width,height){
    check(free.length,'too many pending views')
    const view=free.pop()
    view.snapshot=snapshot
    view.frame=++serial
    view.tick=tick;view.alpha=alpha
    view.width=width;view.height=height
    view.captured=false
    return view
  }
  function release(view){
    view.snapshot=null
    view.captured=false
    view.visible.length=0
    free.push(view)
  }
  function complete(view){
    check(view.captured&&view!==current,'missing submission')
    if(current&&current.frame>view.frame){release(view);return}
    if(current)release(current)
    current=view
  }
  function read(snapshot,request){
    validatePick(request)
    check(request.expectedVersion===snapshot.version,'stale revision')
    check(current&&current.snapshot===snapshot,'wait for a completed frame of this revision')
    const {frame,tick,alpha,width,height,lens,visible}=current
    check(request.expectedFrame===undefined||request.expectedFrame===frame,'stale frame')
    const projection=lens[14]?'orthographic':'perspective'
    const view={frame,tick,alpha,width,height,projection,position:[lens[3],lens[7],lens[11]],
      forward:[-lens[8],-lens[9],-lens[10]],components:visible.length}
    const submitted=new Set(visible)
    const bodies=request.actors?current.actors:undefined
    if(request.actors)view.actors=bodies?.count??0
    if(request.op==='locate')return {version:snapshot.version,view,locations:locate(snapshot,lens,request.targets,submitted,bodies)}
    const picks=query(snapshot,lens,request.points,request,submitted,bodies)
    return {version:snapshot.version,view,picks}
  }
  return {begin,complete,read}
}
