// Fixed-step perception, movement and attack intent. Positions in metres, angles
// in radians. A brain belongs to one actor. No clock, randomness or renderer IO.
import {createAimIndex} from './aim.js'
const {abs,min,max,sqrt,sin,cos,atan2,PI}=Math
const TAU=2*PI
const clamp=(x,a,b)=>max(a,min(x,b))
const wrap=a=>atan2(sin(a),cos(a))
const empty=Object.freeze([])
const profiles={
 pressure:{spacing:3.3,strafe:.2},
 orbit:{spacing:8,strafe:.75},
 kite:{spacing:14,strafe:.4}
}

// Slab test for the segment t in [0,1]. For movement, extrude horizontally
// by the actor radius, filter vertically by the actor's current walkable band.
// For sight or fire, check all three axes and include grazing contacts.
function crosses(box,p,q,r,h,step,left,right,far,near){
 const lo=box.min,hi=box.max
 if(lo[0]>right||hi[0]<left||lo[2]>near||hi[2]<far)return false
 if(h&&(hi[1]<=p[1]-h+step||lo[1]>=p[1]+h))return false
 let a=0,b=1
 for(let i=0;i<3;i++){
  if(i===1&&h)continue
  const d=q[i]-p[i],u=lo[i]-r-p[i],v=hi[i]+r-p[i]
  if(d===0){
   if(u>0||v<0)return false
  }else{
   a=max(a,(d>0?u:v)/d)
   b=min(b,(d>0?v:u)/d)
   if(a>b)return false
  }
 }
 return true
}

function blocked(p,q,scene,r=0,h=0,step=0,hint,blockers){
 const tree=Array.isArray(scene)?null:scene
 const boxes=tree?tree.boxes:scene
 const left=min(p[0],q[0])-r,right=max(p[0],q[0])+r
 const far=min(p[2],q[2])-r,near=max(p[2],q[2])+r
 // Adjacent samples of a compound target often share cover. Test the
 // previous blocking slot first, always against the current box and ray.
 // Neither the old geometry nor a visibility decision is retained.
 const last=hint?.occluder
 if(last<boxes.length&&crosses(boxes[last],p,q,r,h,step,left,right,far,near))return true
 let hit=false
 const limit=tree?tree.first:boxes.length
 for(let i=0;i<limit;i++){
  if(i===last||!crosses(boxes[i],p,q,r,h,step,left,right,far,near))continue
  if(blockers){retain(blockers,boxes[i],i);hit=true;continue}
  if(hint)hint.occluder=i
  return true
 }
 if(!tree)return hit
 const {nodes,order}=tree
 for(let i=0,end=nodes[0].next;i<end;){
  const node=nodes[i++]
  if(!crosses(node,p,q,r,h,step,left,right,far,near)){i=node.next;continue}
  if(node.next!==i)continue
  for(let j=node.low;j<node.high;j++){
   const index=order[j]
   if(index===last||!crosses(boxes[index],p,q,r,h,step,left,right,far,near))continue
   if(blockers){retain(blockers,boxes[index],index);hit=true;continue}
   if(hint)hint.occluder=index
   return true
  }
 }
 return hit
}

const dist=(a,b)=>sqrt((a[0]-b[0])**2+(a[2]-b[2])**2)

// Metric walls expose the two jambs in width order, followed by an optional
// lintel. Detect the traversable strip from the current collider snapshot, so
// a door can move or widen without requiring a new brain or a navmesh rebuild.
// A sight ray through the strip is insufficient: the entire motor must fit.
function passage(p,q,scene,r,h,step,point,exit,pass){
 let best=Infinity,axis=-1,wide=Infinity
 const tree=Array.isArray(scene)?null:scene
 const boxes=tree?tree.boxes:scene
 // Preserve input order, including a possible pair across the live prefix.
 const prefix=tree?tree.first:boxes.length-1
 const count=prefix+(tree?tree.doors.length:0)
 for(let slot=1;slot<=count;slot++){
  const i=slot<=prefix?slot:tree.doors[slot-prefix-1]
  const a=boxes[i-1],b=boxes[i]
  if(!a.elementId||a.elementId!==b.elementId||a.min[1]!==b.min[1])continue
  if(a.max[1]<=p[1]-h+step||a.min[1]>=p[1]+h)continue
  const k=b.min[0]>a.max[0]?0:2,j=2-k
  const slack=(b.min[k]-a.max[k])*.5-r
  if(slack< -1e-8||a.min[j]!==b.min[j]||a.max[j]!==b.max[j])continue
  const sign=Math.sign(q[j]-p[j])
  const into=(sign>0?a.min[j]-r:a.max[j]+r),out=(sign>0?a.max[j]+r:a.min[j]-r)
  const remaining=sign*(out-p[j])
  if(!sign||remaining<=1e-8||remaining>=best||sign*(q[j]-out)<0)continue
  const entry=max(0,sign*(into-p[j]))
  const mid=(b.min[k]+a.max[k])*.5
  const slope=(q[k]-p[k])/abs(q[j]-p[j])
  const front=p[k]+slope*entry,back=p[k]+slope*remaining
  // Leave wide, unobstructed approaches free for lateral combat movement.
  if(max(front,back)<a.min[k]-r||min(front,back)>b.max[k]+r)continue
  if(max(abs(front-mid),abs(back-mid))+.6<slack){
   // A clear line to the target may still cut a jamb on the way to
   // the centre of a second, narrower opening. Keep one fallback.
   if(remaining<wide){
    wide=remaining
    pass.wideAxis=k
    pass.wideMid=mid
    pass.wideEntry=entry
    pass.wideSign=sign
    pass.wideSlack=slack
   }
   continue
  }
  best=remaining
  axis=k
  pass.mid=mid
  pass.entry=entry
  pass.sign=sign
  pass.slack=max(0,slack)
 }
 if(axis<0)return -1
 // At most two approaches, even on a long sequence of walls.
 point[axis]=pass.mid
 point[2-axis]=p[2-axis]+pass.sign*pass.entry
 point[1]=exit[1]=p[1]
 const radius=max(0,r-1e-8),half=max(1e-10,h-1e-8)
 let obstruction=blocked(p,point,scene,radius,half,step)
 if(obstruction&&wide<best){
  axis=pass.wideAxis
  best=wide
  pass.mid=pass.wideMid
  pass.entry=pass.wideEntry
  pass.sign=pass.wideSign
  pass.slack=pass.wideSlack
  point[axis]=pass.mid
  point[2-axis]=p[2-axis]+pass.sign*pass.entry
  obstruction=blocked(p,point,scene,radius,half,step)
 }
 if(obstruction){
  // An attached jamb can project into the approach. Try aligning on
  // this side before advancing, still sweeping the full motor through
  // both legs. Exact-width openings leave no room for a padded detour.
  if(pass.entry<=1e-8)return -1
  pass.entry=0
  point[2-axis]=p[2-axis]
  if(blocked(p,point,scene,radius,half,step))return -1
 }
 exit[axis]=pass.mid
 exit[2-axis]=p[2-axis]+pass.sign*best
 if(blocked(point,exit,scene,radius,half,step))return -1
 return axis
}

// Equal distances use the original slot, independent of tree traversal.
function retain({near,p,exclude},box,index){
 if(exclude){
  for(const v of exclude)if(v.index===index)return
  for(const v of near)if(v.index===index)return
 }
 const a=box.min,b=box.max
 const dx=max(a[0]-p[0],p[0]-b[0],0),dz=max(a[2]-p[2],p[2]-b[2],0)
 const d=dx*dx+dz*dz
 let i=near.length
 while(i>0&&(near[i-1].d>d||near[i-1].d===d&&near[i-1].index>index))i--
 if(i<8){
  near.splice(i,0,{box,d,index})
  if(near.length>8)near.pop()
 }
}

// Give actual obstructions priority over unrelated nearby props. If a
// second obstacle seals a corner or a leg of the detour, its own corners
// can be tried in a second search. Both graphs are capped at 34 nodes.
function route(p,q,boxes,r,h,step){
 const direct=[]
 blocked(p,q,boxes,r,h,step,undefined,{near:direct,p})
 const extra=direct.length<8?{near:[],p,exclude:direct}:undefined
 const path=around(direct,p,q,boxes,r,h,step,extra)
 if(path.length)return path
 if(!extra?.near.length)return path
 return around(direct.concat(extra.near.slice(0,8-direct.length)),p,q,boxes,r,h,step)
}
function around(near,p,q,boxes,r,h,step,extra){
 const nodes=[p,q],pad=r+.14
 for(const {box:{min:a,max:b}} of near){
  for(const x of [a[0]-pad,b[0]+pad])for(const z of [a[2]-pad,b[2]+pad]){
   const pt=[x,p[1],z]
   if(!blocked(pt,pt,boxes,r,h,step,undefined,extra))nodes.push(pt)
  }
 }
 const n=nodes.length,cost=new Float64Array(n).fill(Infinity)
 const score=new Float64Array(n).fill(Infinity),prev=new Int8Array(n),closed=new Uint8Array(n)
 cost[0]=score[0]=0
 for(let k=0;k<n;k++){
  let best=Infinity,i=-1
  for(let j=0;j<n;j++)if(!closed[j]&&score[j]<best){best=score[j];i=j}
  if(i<0)break
  if(i===1){
   const path=[]
   for(let j=prev[i];j!==0;j=prev[j])path.push(nodes[j])
   return path
  }
  closed[i]=1
  for(let j=1;j<n;j++){
   if(i===j||closed[j]||i===0&&j===1)continue
   const g=cost[i]+dist(nodes[i],nodes[j])
   if(g>=cost[j]||blocked(nodes[i],nodes[j],boxes,r,h,step,undefined,extra))continue
   cost[j]=g
   score[j]=g+dist(nodes[j],q)
   prev[j]=i
  }
 }
 return []
}

function visibleDistance2(p,q,boxes,sight,yaw,fov,hint){
 const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],d=x*x+y*y+z*z
 if(d>sight*sight||fov<TAU&&(x||z)&&abs(wrap(atan2(x,-z)-yaw))>fov*.5)return Infinity
 return blocked(p,q,boxes,0,0,0,hint)?Infinity:d
}

const aimIndexes=new WeakMap()
// Shared by brains observing the same pose. Enclose the real centres, never
// the optional parent sphere. A parent can be smaller than its children.
export function createSightBounds(){
 const corners=Array.from({length:8},()=>[0,0,0])
 let index
 return function measure(parts){
  let count=0,x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  for(const part of parts){
   if(part.health<=0)continue
   const list=part.spheres
   for(let i=0;i<(list?list.length:1);i++){
    const c=(list?list[i]:part).center
    x0=min(x0,c[0]);y0=min(y0,c[1]);z0=min(z0,c[2])
    x1=max(x1,c[0]);y1=max(y1,c[1]);z1=max(z1,c[2])
    count++
   }
  }
  if(count>=384&&count<=16384){
   index??=createAimIndex()
   index.begin(count,x0,y0,z0,x1,y1,z1)
   aimIndexes.set(corners,index)
  }else if(index)aimIndexes.delete(corners)
  if(count<16)return
  for(let i=0;i<8;i++){
   const c=corners[i]
   c[0]=i&1?x1:x0;c[1]=i&2?y1:y0;c[2]=i&4?z1:z0
  }
  return corners
 }
}

// From one eye the region behind a single convex box is convex. If all
// eight corners are behind that same box, so are all enclosed centres.
// Never combine shadows of different boxes: a slit can expose a limb.
function covered(p,corners,box){
 for(let i=0;i<8;i++){
  const q=corners[i]
  if(!crosses(box,p,q,0,0,0,min(p[0],q[0]),max(p[0],q[0]),min(p[2],q[2]),max(p[2],q[2])))return false
 }
 return true
}

// Keep a lock while its centre is exposed and in range, even if a different
// part momentarily appears larger. Never substitute the compound's bounding
// sphere. An empty centre can be both visible and completely unhittable.
function selectPart(p,target,boxes,sight,yaw,fov,range,track,corners){
 const parts=target.parts,limit=range*range
 if(track.actor===target.id){
  for(const part of parts){
   if(part.id!==track.part||part.health<=0)continue
   const shape=part.spheres?part.spheres[track.index]:track.index===undefined?part:null
   const d=shape?visibleDistance2(p,shape.center,boxes,sight,yaw,fov,track):Infinity
   if(d!==Infinity&&d<=limit){
    track.nextPart=part.id
    track.nextIndex=track.index
    return shape
   }
   break
  }
 }
 // Build only on reacquisition. Stable locks and full cover do not need
 // a second scan through the shared pose.
 const group=corners&&aimIndexes.get(corners)
 if(group?.prepare(parts))return closestExposed(group,p,parts,boxes,sight,yaw,fov,limit,track)
 // Prefer reachable centres, then largest apparent radius. Independent
 // tie breaks keep the lock reproducible across part array permutations.
 let pick=null,score=Infinity,near=false,id,index
 for(const part of parts){
  if(part.health<=0)continue
  const list=part.spheres
  for(let i=0;i<(list?list.length:1);i++){
   const shape=list?list[i]:part
   const q=shape.center,x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],d=x*x+y*y+z*z
   if(d>sight*sight||d===Infinity)continue
   // Only a candidate capable of beating an already *visible* centre
   // needs the more expensive FOV and occlusion queries. The sampling
   // order and both tie breaks remain unchanged.
   const reachable=d<=limit,value=d/(shape.radius*shape.radius)
   if(near&&!reachable||near===reachable&&(value>score||value===score&&part.id>=id))continue
   if(fov<TAU&&(x||z)&&abs(wrap(atan2(x,-z)-yaw))>fov*.5)continue
   if(blocked(p,q,boxes,0,0,0,track))continue
   pick=shape
   score=value
   near=reachable
   id=part.id
   index=list?i:undefined
  }
 }
 track.nextPart=id
 track.nextIndex=index
 return pick
}

function nearest2(p,n){
 return boxDistance2(p,n.x0,n.y0,n.z0,n.x1,n.y1,n.z1)
}
function boxDistance2(p,x0,y0,z0,x1,y1,z1){
 const x=max(x0-p[0],p[0]-x1,0),y=max(y0-p[1],p[1]-y1,0),z=max(z0-p[2],p[2]-z1,0)
 return x*x+y*y+z*z
}
// In XZ each field-of-view edge defines a half-plane. Below 180 degrees
// either edge can exclude the whole box. A wider field requires both.
// Leave numerical boundary cases and directly overhead samples to atan2.
function outsideView(p,x0,x1,z0,z1,t,fov){
 x0-=p[0];x1-=p[0];z0-=p[2];z1-=p[2]
 const eps=1e-12*(1+max(abs(x0),abs(x1))+max(abs(z0),abs(z1)))
 const right=t.rx*(t.rx<0?x1:x0)+t.rz*(t.rz<0?z1:z0)>eps
 const left=t.lx*(t.lx<0?x1:x0)+t.lz*(t.lz<0?z1:z0)>eps
 return fov>PI?left&&right:left||right
}
function hiddenGroup(p,n,box,q){
 for(let i=0;i<8;i++){
  q[0]=i&1?n.x1:n.x0;q[1]=i&2?n.y1:n.y0;q[2]=i&4?n.z1:n.z0
  if(!crosses(box,p,q,0,0,0,min(p[0],q[0]),max(p[0],q[0]),min(p[2],q[2]),max(p[2],q[2])))return false
 }
 return true
}
// Traverse the more promising child first. A lower distance and an upper
// radius give an optimistic score. Only a strictly worse group may be
// skipped: equal scores must respect part ID and original sphere order.
function closestExposed(group,p,parts,scene,sight,yaw,fov,limit,track){
 const {stack,nodes,order,partAt,sphereAt,data}=group
 const boxes=Array.isArray(scene)?scene:scene.boxes
 const corner=track.corner??=[0,0,0]
 let best=-1,score=Infinity,near=false,id
 let top=0
 stack[top++]=nodes[0]
 while(top){
  const n=stack[--top],d0=nearest2(p,n)
  if(d0>sight*sight||near&&d0>limit)continue
  if(best>=0&&(near||d0>limit)){
   const bound=d0/n.r2
   if(bound>score||bound===score&&(n.id>id||n.id===id&&n.first>=best))continue
  }
  if(fov<TAU&&outsideView(p,n.x0,n.x1,n.z0,n.z1,track,fov))continue
  if(track.occluder<boxes.length&&hiddenGroup(p,n,boxes[track.occluder],corner))continue
  if(n.left){
   const l=n.left,r=n.right
   const dl=nearest2(p,l),dr=nearest2(p,r)
   const a=dl/l.r2,b=dr/r.r2
   const leftFirst=(dl<=limit)!==(dr<=limit)?dl<=limit:a<b||a===b&&(l.id<r.id||l.id===r.id&&l.first<r.first)
   stack[top++]=leftFirst?r:l
   stack[top++]=leftFirst?l:r
   continue
  }
  for(let i=n.low;i<n.high;i++){
   const row=order[i],k=row*4
   const x=data[k]-p[0],y=data[k+1]-p[1],z=data[k+2]-p[2],d=x*x+y*y+z*z
   if(d>sight*sight||d===Infinity)continue
   const reachable=d<=limit,value=d/data[k+3],part=parts[partAt[row]]
   if(near&&!reachable||near===reachable&&(value>score||value===score&&
      (part.id>id||part.id===id&&row>=best)))continue
   if(fov<TAU&&(x||z)&&abs(wrap(atan2(x,-z)-yaw))>fov*.5)continue
   const q=part.spheres?part.spheres[sphereAt[row]]:part
   if(blocked(p,q.center,scene,0,0,0,track))continue
   best=row;score=value;near=reachable;id=part.id
  }
 }
 if(best<0)return null
 const part=parts[partAt[best]]
 track.nextPart=part.id
 track.nextIndex=part.spheres?sphereAt[best]:undefined
 return part.spheres?part.spheres[track.nextIndex]:part
}

// Constant-speed intercept. Refuse impossible or arbitrarily long leads.
function leadTime(p,q,v,speed,limit){
 if(!speed||!v)return 0
 const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2]
 const a=v[0]**2+v[1]**2+v[2]**2-speed*speed
 const b=x*v[0]+y*v[1]+z*v[2],c=x*x+y*y+z*z
 const d=b*b-a*c
 if(d<0)return 0
 const den=sqrt(d)-b
 return den>0?min(c/den,limit):0
}

function allyInLine(p,q,allies,self,target){
 const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2]
 const n=x*x+y*y+z*z
 if(!n)return true
 for(const f of allies){
  if(f.id===self.id||f.id===target.id||f.health<=0)continue
  const u=f.center[0]-p[0],v=f.center[1]-p[1],w=f.center[2]-p[2]
  const t=clamp((x*u+y*v+z*w)/n,0,1)
  if((x*t-u)**2+(y*t-v)**2+(z*t-w)**2<=(f.radius+.05)**2)return true
 }
 return false
}

/**
 * createBrain({style,seed,dimension,sight,fov,range,spacing,reaction,
 *   telegraph,burst,recovery,memory,turnRate,yaw,pitch,projectileSpeed,aimParts})
 * step(dt,self,target,boxes=[],neighbors=[]) consumes one simulation tick.
 * Actors {id,center:[x,y,z],radius,health,velocity?,height?}, one potential
 * target (or null) and friendly neighbors. Boxes {min:[...],max:[...]}.
 * Set aimParts:true to aim only at active part centres when parts exist.
 * An observed part sets aimPart, plus aimSphere (zero based) for compounds.
 * Returns local input for createMotor plus aim, trigger, state, visibility
 * and attack charge 0..1. fire is held while a burst is safe. FOV is full
 * horizontal angle in radians. In XY mode x is a world axis, z is always 0.
 * World supplies optional metric stairs. Other drops need map hints.
 */
export function createBrain(options={}){
 const {
  style='orbit',seed=0,dimension=3,sight=50,fov=TAU,range=32,
  spacing=profiles[style]?.spacing,reaction=.16,telegraph=.32,burst=.25,recovery=.72,
  memory=3,turnRate=5.5,projectileSpeed=0,maxLead=.75,stepHeight=.35
 }=options
 if(!Object.hasOwn(profiles,style)||![2,3].includes(dimension)||!Number.isSafeInteger(seed))
  throw Error('brain: invalid style, dimension or seed')
 for(const [k,v] of Object.entries({sight,fov,range,spacing,reaction,telegraph,burst,recovery,memory,
  turnRate,projectileSpeed,maxLead,stepHeight,yaw:options.yaw??0,pitch:options.pitch??0})){
  if(!Number.isFinite(v)||(k!=='yaw'&&k!=='pitch'&&v<0))throw Error('brain: invalid '+k)
 }
 if(!fov||fov>TAU||!turnRate||!burst)throw Error('brain: invalid fov, turnRate or burst')
 if(options.cooperate!==undefined&&typeof options.cooperate!=='boolean')throw Error('brain: invalid cooperate')
 if(options.aimParts!==undefined&&typeof options.aimParts!=='boolean')throw Error('brain: invalid aimParts')
 const track=options.aimParts?{actor:null,center:[0,0,0],velocity:[0,0,0]}:null
 const xy=dimension===2,cycle=telegraph+burst+recovery,standOff=min(spacing,.85*range)
 let yaw,pitch,seenId=null,lost=Infinity,engaged=0,age=0,phase,routeTime=0,jumpTime=0
 let path=[],plan=null,lastFeet,lastSupport,lastRadius
 const last=[0,0,0],aim=[0,0,0],probe=[0,0,0],exit=[0,0,0],pass={}
 // Keep a private copy only for a permitted shot. The steering probes
 // below reuse their vectors. A later hidden tick cannot use this sample.
 let launch,armed=false,observedVelocity
 function aimFrom(origin,out,delay=0){
  if(!armed)return false
  for(let k=0;k<3;k++)out[k]=launch[k]+observedVelocity[k]*delay
  const lead=leadTime(origin,out,observedVelocity,projectileSpeed,maxLead)
  if(lead)for(let k=0;k<3;k++)out[k]+=observedVelocity[k]*lead
  return true
 }

 function step(dt,self,target,solids=empty,neighbors=empty,rhythm,stairs,tree,corners){
  armed=false
  const boxes=tree&&tree.first<solids.length?tree:solids
  if(!Number.isFinite(dt)||dt<=0)throw Error('brain: dt must be positive')
  if(yaw===undefined){
   yaw=wrap(options.yaw??self.yaw??0)
   pitch=clamp(options.pitch??self.pitch??0,-PI/2,PI/2)
   let bits=Math.imul(self.id^seed,0x9e3779b1)
   bits=Math.imul(bits^(bits>>>16),0x85ebca6b)
   phase=(bits>>>0)*TAU/4294967296
  }
  const p=self.center,q=target?.center
  const out={x:0,z:0,yaw,pitch,jump:false,dash:false,fire:false,state:'idle',visible:false,telegraph:0}
  if(self.health<=0){
   seenId=null
   path.length=0
   if(track)track.actor=null
   out.state='dead'
   return out
  }
  age+=dt
  jumpTime-=dt
  routeTime-=dt
  // Only the perception gate may read a hidden target's position. Use a
  // private snapshot of the last observation, never a borrowed actor array.
  const detailed=track&&target?.parts?.length
  let focus=null,goalPoint=q,velocity,lead=0
  if(q&&self.id!==target.id){
   if(detailed){
    let outside=false
    if(corners){
     const a=corners[0],b=corners[7]
     outside=boxDistance2(p,a[0],a[1],a[2],b[0],b[1],b[2])>sight*sight
    }
    if(!outside&&corners&&fov<TAU){
     track.rx=cos(yaw+fov*.5);track.rz=sin(yaw+fov*.5)
     track.lx=-cos(yaw-fov*.5);track.lz=-sin(yaw-fov*.5)
     outside=outsideView(p,corners[0][0],corners[7][0],corners[0][2],corners[7][2],track,fov)
    }
    // On first acquisition a single probe can find a common screen before
    // a large compound forces a full search. It cannot grant visibility.
    if(!outside&&corners&&track.actor===null&&!(track.occluder<solids.length))
     blocked(p,corners[0],boxes,0,0,0,track)
    if(!outside&&(!corners||!(track.occluder<solids.length)||!covered(p,corners,solids[track.occluder])))
     focus=selectPart(p,target,boxes,sight,yaw,fov,range,track,corners)
    // Steer toward the visible body, not the predicted animated limb.
    // If only a tip peeks out, its observed position is all we know.
    if(focus&&visibleDistance2(p,q,boxes,sight,yaw,fov,track)===Infinity)goalPoint=focus.center
   }else if(visibleDistance2(p,q,boxes,sight,yaw,fov)!==Infinity)focus=target
   if(focus){
    if(target.health>0)out.visible=true
    else if(seenId===target.id)seenId=null
   }
  }
  if(track&&(!out.visible||!detailed))track.actor=null
  if(out.visible){
   if(seenId!==target.id||lost>0){
    engaged=0
    routeTime=0
    path.length=0
   }
   seenId=target.id
   // Do not infer the floor of a hidden body from an exposed limb.
   if(stairs&&goalPoint===q){
    lastFeet=q[1]-(target.height??self.height)*.5
    lastRadius=target.motor?.radius??0
    lastSupport=stairs.support(target.motor?.groundId,q,lastFeet,lastRadius,target.velocity?.[1])
   }else lastFeet=lastSupport=undefined
   lost=0
   if(detailed){
    out.aimPart=track.nextPart
    if(track.nextIndex!==undefined)out.aimSphere=track.nextIndex
    // Use consecutive observations only. A sphere's previousCenter may
    // have been behind cover or belong to an earlier, interrupted lock.
    const same=track.actor===target.id&&track.part===out.aimPart&&track.index===out.aimSphere
    for(let i=0;i<3;i++){
     if(same)track.velocity[i]=(focus.center[i]-track.center[i])/dt
     track.center[i]=focus.center[i]
    }
    track.actor=target.id
    track.part=out.aimPart
    track.index=out.aimSphere
    if(same)velocity=track.velocity
   }else velocity=target.velocity
   lead=leadTime(p,focus.center,velocity,projectileSpeed,maxLead)
   for(let i=0;i<3;i++){
    last[i]=goalPoint[i]
    aim[i]=focus.center[i]+(lead?velocity[i]*lead:0)
   }
  }else{
   engaged=0
   lost+=dt
   if(seenId===null||lost>memory){
    seenId=null
    path.length=0
    // Follow an unobstructed nearby ally's doorway cue for one tick. Only
    // the geometric exit is shared. Never share target position or fire.
    if(!options.cooperate||!self.bodyContact||xy)return out
    let cue
    for(const friend of neighbors){
     if(!friend.passage||friend===self||friend.health<=0||!friend.bodyContact||!friend.brain)continue
     const {axis,sign,mid,end}=friend.passage
     if((end-p[2-axis])*sign<=0||abs(mid-p[axis])>1.5||dist(p,friend.center)>3||
       abs(friend.center[1]-p[1])>1||blocked(p,friend.center,boxes))continue
     cue=friend.passage
     break
    }
    if(!cue)return out
    last[cue.axis]=cue.mid;last[1]=p[1];last[2-cue.axis]=cue.end+cue.sign
    out.state='assist'
   }else out.state='search'
   for(let i=0;i<3;i++)aim[i]=last[i]
  }

  const dx=aim[0]-p[0],dy=aim[1]-p[1],dz=aim[2]-p[2]
  const flat=sqrt(dx*dx+dz*dz),length=sqrt(flat*flat+dy*dy)
  const facing=flat>1e-8?atan2(dx,-dz):yaw,elevation=atan2(dy,flat)
  const limit=turnRate*dt
  yaw=wrap(yaw+clamp(wrap(facing-yaw),-limit,limit))
  pitch+=clamp(elevation-pitch,-limit,limit)
  out.yaw=yaw
  out.pitch=pitch
  const sy=sin(yaw),cy=cos(yaw)
  if(out.visible){
   if(length>range||length<1e-8){
    engaged=0
    out.state='pursue'
   }else{
    // Begin reaction on observation. Interrupt the whole chain on loss
    // of sight, even for one tick. Weapon cadence remains combat's job.
    if(!engaged)plan=null
    const t=engaged-reaction
    engaged+=dt
    let clock=(t+1e-9)%cycle
    // Score time is shared by all agents. Quantise the start of the entire
    // burst once per engagement, preserving lead time and LOS checks.
    if(options.sync&&t>=-1e-9){
     if(!rhythm)throw Error('brain: sync requires rhythm')
     const now=rhythm.time
     if(!plan||now+1e-9>=plan.at+burst+recovery)
       plan=rhythm.attack(now,{...options.sync,lead:telegraph})
     out.attackAt=plan.at
     clock=now+1e-9-plan.at+telegraph
    }
    if(t< -1e-9)out.state='react'
    else if(clock<0)out.state='wait'
    else if(clock<telegraph){
     out.state='windup'
     out.telegraph=clock/telegraph
    }else if(clock<telegraph+burst){
     out.state='burst'
     out.telegraph=1
     const c=cos(pitch)
     const ax=length*sy*c,ay=length*sin(pitch),az=-length*cy*c
     const error=(dx-ax)**2+(dy-ay)**2+(dz-az)**2
     if(error<=(focus.radius*.85)**2){
      probe[0]=p[0]+ax;probe[1]=p[1]+ay;probe[2]=p[2]+az
      out.fire=!blocked(p,probe,boxes)&&!allyInLine(p,probe,neighbors,self,target)
      if(out.fire&&self.muzzle){
       launch??=[0,0,0]
       observedVelocity??=[0,0,0]
       for(let i=0;i<3;i++){
        observedVelocity[i]=velocity?.[i]??0
        launch[i]=probe[i]-observedVelocity[i]*lead
       }
       armed=true
      }
     }
    }else out.state='recover'
   }
  }

  const radius=self.motor?.radius??self.radius
  const r=max(0,radius-1e-5),h=(self.height??radius*2)*.5
  const clearance=min(h*.9,stepHeight)
  const gap=xy?abs(p[0]-last[0]):dist(p,last),sign=sin(age*2.15+phase)>=0?1:-1
  if(stairs&&lastFeet!==undefined&&out.state!=='assist'&&
     stairs.steer(self,last,lastFeet,lastSupport,lastRadius,out,neighbors,out.visible?standOff:0,sy,cy)){
   path.length=0
   routeTime=0
   return out
  }
  if(xy){
   out.x=clamp((gap-(out.visible?standOff:0))*.65,-1,1)*Math.sign(last[0]-p[0])
   if(abs(out.x)>.1&&jumpTime<=0){
    probe[0]=p[0]+Math.sign(out.x)*.85;probe[1]=p[1];probe[2]=p[2]
    if(blocked(p,probe,boxes,r,h,clearance)){
     out.jump=true
     jumpTime=.85
    }
   }
   return out
  }

  let goal=last
  const close=out.visible&&gap<=standOff
  if(!close){
   const axis=passage(p,last,boxes,radius,h,clearance,probe,exit,pass)
   if(axis>=0){
    if(self.bodyContact&&options.cooperate&&out.state!=='assist')
      out.passage={axis,sign:pass.sign,mid:pass.mid,end:exit[2-axis]}
    // Aim the body independently of the weapon, suppressing orbit until
    // the rear edge clears the far face. Brake laterally before the jamb.
    path.length=0
    routeTime=0
    const err=pass.mid-p[axis],distance=abs(err)
    const speed=max(.01,self.spec?.motor?.maxSpeed??8)
    const accel=self.spec?.motor?.acceleration??56
    // Two agents with the same arrival time would both steer toward the
    // middle and pin each other to the jambs. Yield to the nearest body,
    // with an ID tie-break, before occupying a single-file opening.
    if(self.bodyContact&&pass.slack<radius+.12){
     const j=2-axis
     for(const friend of neighbors){
      if(friend===self||!friend.bodyContact||!friend.brain||friend.health<=0||friend.recoveryPending)continue
      const lead=(friend.center[j]-p[j])*pass.sign
      const span=radius+friend.motor.radius
      if(lead<-.01||lead>span+.14||abs(lead)<=.01&&friend.id>self.id||
         abs(friend.center[1]-p[1])>=h+friend.height*.5||
         abs(friend.center[axis]-pass.mid)>span+.6)continue
      // Only step aside when longitudinal separation is still too small.
      // Keep firing decisions and aim independent of the yielding movement.
      if(lead<span&&pass.entry<.9&&distance<span+.05){
       const aside=(err>0?-1:1)*min(1,(span+.05-distance)/(speed*dt),sqrt(1.3*accel*(span+.05-distance))/speed)
       out.x=axis===0?aside*cy:aside*sy
       out.z=axis===0?aside*sy:-aside*cy
      }
      return out
     }
    }
    const lateral=distance<1e-8?0:Math.sign(err)*min(1,sqrt(1.3*accel*distance)/speed,
      distance/(speed*dt),distance/max(.15,pass.entry*.7))
    // Near the face, keep acceleration available for lateral correction.
    // Pushing into the jamb at full speed would starve it every tick.
    const delta=lateral*speed-(self.velocity?.[axis]??0)
    const capacity=sqrt(max(0,(accel*dt)**2-delta*delta))
    const along=pass.sign*(self.velocity?.[2-axis]??0)
    const budget=pass.entry<.015&&(pass.slack<1e-5||distance>pass.slack)&&abs(delta)>1e-12?max(0,along+.9*capacity)/speed:1
    const forward=pass.sign*min(1,budget,(pass.entry+.05)/(max(0,distance-pass.slack)+.05))
    const vx=axis===0?lateral:forward,vz=axis===0?forward:lateral
    const norm=max(1,sqrt(vx*vx+vz*vz))
    out.x=(vx*cy+vz*sy)/norm
    out.z=(vx*sy-vz*cy)/norm
    return out
   }
  }
  if(!close&&blocked(p,last,boxes,r,h,clearance)){
   while(path.length&&dist(p,path.at(-1))<.095)path.pop()
   if(path.length&&blocked(p,path.at(-1),boxes,r,h,clearance)){
    path.length=0
    routeTime=0
   }
   if(!path.length&&routeTime<=0){
    path=route(p,last,boxes,r,h,clearance)
    routeTime=.25+phase*.025
   }
   if(!path.length)return out
   goal=path.at(-1)
  }else path.length=0
  const d=dist(p,goal)
  if(d<1e-6)return out
  const approach=goal!==last?1:out.visible?clamp((d-standOff)*.65,-1,1):min(1,d)
  const side=out.visible&&goal===last&&gap<range?sign*profiles[style].strafe:0
  const fx=(goal[0]-p[0])/d,fz=(goal[2]-p[2])/d
  let vx=approach*fx-side*fz,vz=approach*fz+side*fx
  for(const friend of neighbors){
   if(friend.health<=0||friend.id===self.id||friend.id===seenId)continue
   const x=p[0]-friend.center[0],z=p[2]-friend.center[2],n=sqrt(x*x+z*z)
   const space=self.radius+friend.radius+.6
   if(n>=space||abs(p[1]-friend.center[1])>2*h)continue
   if(n>1e-6){
    vx+=x*(1/n-1/space)
    vz+=z*(1/n-1/space)
   }else vx+=friend.id<self.id?1:-1
  }
  // Suppress a strafe into a wall without steering away from the waypoint.
  probe[0]=p[0]+vx*.48;probe[1]=p[1];probe[2]=p[2]+vz*.48
  if((side||neighbors.length||approach<0)&&blocked(p,probe,boxes,r,h,clearance)){
   vx=fx*approach
   vz=fz*approach
   if(approach<0){
    probe[0]=p[0]+vx*.48;probe[2]=p[2]+vz*.48
    if(blocked(p,probe,boxes,r,h,clearance)){
     // Backed up against a wall: try both tangents before braking.
     for(const k of [sign,-sign,0]){
      vx=-fz*k
      vz=fx*k
      probe[0]=p[0]+vx*.48;probe[2]=p[2]+vz*.48
      if(!blocked(p,probe,boxes,r,h,clearance))break
     }
    }
   }
  }
  const norm=max(1,sqrt(vx*vx+vz*vz))
  out.x=(vx*cy+vz*sy)/norm
  out.z=(vx*sy-vz*cy)/norm
  return out
 }
 return {step,aimFrom}
}
