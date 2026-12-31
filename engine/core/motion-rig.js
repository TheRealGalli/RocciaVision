import {chainConfig,chainDynamics} from './rig-chain-dynamics.js'
import {stableNormal,nearPole} from './rig-pole.js'
import {fiberConfig,fiberSimulation} from './motion-rig-physics.js'
// Stateless 3D inverse kinematics. Both the RVP baker and the render stage
// evaluate this same description. Seeking never depends on a previous frame.
const zero=[0,0,0],eps=1e-8
export const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i])
export const mul=(a,s)=>a.map(v=>v*s),len=a=>Math.hypot(...a)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
export const unit=(a,fallback=[1,0,0])=>len(a)<eps?fallback:mul(a,1/len(a))
const clip=(x,l,h)=>Math.max(l,Math.min(h,x))
const smooth=t=>t*t*(3-2*t)
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
const perp=(v,x)=>sub(v,mul(x,dot(v,x)))
function normal(x,guide){
 const v=cross(x,guide)
 return unit(v,unit(cross(x,Math.abs(x[1])<.9?[0,1,0]:[0,0,1])))
}
function check(ok,msg){if(!ok)throw Error('motion_rig: '+msg)}
function fields(o,allowed,tag){
 check(o&&typeof o==='object'&&!Array.isArray(o),tag+' needs an object')
 for(const k of Object.keys(o))check(allowed.includes(k),tag+' unknown field '+k)
}
function num(v,lo,hi,tag,int=false){
 check(Number.isFinite(v)&&v>=lo&&v<=hi&&(!int||Number.isInteger(v)),tag+' requires '+lo+'..'+hi)
 return v
}
function array(v,lo,hi,tag){
 check(Array.isArray(v)&&v.length>=lo&&v.length<=hi,tag+' needs '+lo+'..'+hi+' entries')
 return v
}
function xyz(v,tag){
 return array(v,3,3,tag).map(x=>num(x,-900,900,tag))
}
// Smoothstep is monotone and has zero velocity on both sides of a hold.
function track(v,tag,times,power=false){
 const read=a=>power?[num(a,1.05,16,tag)]:xyz(a,tag)
 if(!Array.isArray(v?.[0])){
   const value=read(v)
   return ()=>value
 }
 let prev=-1
 const keys=array(v,2,64,tag).map(k=>{
   const n=power?2:4
   array(k,n,n,tag)
   const t=num(k[0],0,1,tag)
   check(t>prev,tag+' keys must increase')
   prev=t;times.add(t)
   return [t,read(power?k[1]:k.slice(1))]
 })
 return p=>{
   if(p<=keys[0][0])return keys[0][1]
   for(let i=1;i<keys.length;i++){
     const [t,b]=keys[i],[s,a]=keys[i-1]
     if(p<=t)return mix(a,b,smooth((p-s)/(t-s)))
   }
   return keys.at(-1)[1]
 }
}
function reach(lengths){
 const max=lengths.reduce((a,b)=>a+b,0)
 return [Math.max(0,2*Math.max(...lengths)-max),max]
}

// At each triangle, intersect the reach annulus of the unplaced tail with
// the two radii allowed by the next link. The last two links reduce to the
// cosine rule. Unlike lerping poses this keeps every link exactly its length.
export function solveRigChain(root,lengths,target,pole){
 const delta=sub(target,root),axis=unit(delta),guide=sub(pole,root),z=stableNormal(axis,guide)
 const [inner,outer]=reach(lengths),d=clip(len(delta),inner,outer)
 const end=add(root,mul(axis,d)),joints=[root]
 for(let i=0;i<lengths.length-1;i++){
   const a=joints[i],b=sub(end,a),x=unit(b,axis),y=cross(z,x),D=len(b),r=lengths[i]
   const [min,max]=reach(lengths.slice(i+1))
   const lo=Math.max(min,Math.abs(D-r)),hi=Math.min(max,D+r)
   // An open arch, with a bias towards the outside of the feasible annulus.
   const tail=lo+(hi-lo)*.62
   const along=D<eps?0:clip((r*r+(D-tail)*(D+tail))/(2*D),-r,r)
   const height=Math.sqrt(Math.max(0,(r-along)*(r+along)))
   joints.push(add(a,add(mul(x,along),mul(y,height))))
 }
 joints.push(end)
 return {joints,z,error:len(sub(end,target)),singular:len(delta)<eps||nearPole(axis,guide)}
}
function shapeFrame(center,x,z,size,power=2){
 return {center,axes:[x,cross(z,x),z],size,power}
}
function resolve(ref,links){
 check(typeof ref==='string'&&links.has(ref),'unknown anchor '+String(ref)+' (use chain:index from an earlier chain)')
 return links.get(ref)
}
function material(v){
 check(v===undefined||typeof v==='string'&&/^#[a-fA-F0-9]{6}$/.test(v),'expected #RRGGBB')
 return v
}
function contacts(list,times,links){
 let prev=-1
 return array(list,0,32,'contacts').map(c=>{
   fields(c,['from','to','at','ease'],'contact')
   const from=num(c.from,0,1,'contact.from'),to=num(c.to,0,1,'contact.to')
   const ease=num(c.ease===undefined?.04:c.ease,0,.5,'contact.ease')
   check(from<to&&from-ease>=prev-1e-10,'contacts and ease intervals must be ordered and disjoint')
   prev=to+ease
   for(const p of [from,to,(from+to)/2,from-ease,to+ease])times.add(clip(p,0,1))
   return {from,to,at:typeof c.at==='string'?resolve(c.at,links):xyz(c.at,'contact.at'),ease}
 })
}
function aim(chain,p,kick,point){
 let tip=add(chain.target(p),mul(chain.kick,kick))
 for(const c of chain.contacts){
   const outside=Math.max(0,c.from-p,p-c.to)
   const at=Array.isArray(c.at)?c.at:point(c.at)
   if(!outside)return {tip:at,pinned:true}
   if(outside<c.ease)tip=mix(tip,at,smooth(1-outside/c.ease))
 }
 return {tip,pinned:false}
}

export function compileRig(spec,maxSlots=32){
 fields(spec,['kind','chains','fibers','bind','clock'],'set.motion')
 check(spec.clock===undefined||spec.clock==='shot'||spec.clock==='sequence','clock must be shot or sequence')
 check(spec.kind==='rig','set.motion needs kind rig')
 const times=new Set([0,1]),names=new Set(),links=new Map(),parts=[]
 function part(type,props){parts.push({type,id:parts.length,...props})}
 const chains=array(spec.chains,1,8,'chains').map(q=>{
   fields(q,['name','root','lengths','target','pole','radius','color','jointColor','power','contacts','kick','physics','links'],'chain')
   const {name,root,lengths,target,pole,power=4,radius=24,kick=zero}=q
   check(typeof name==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,30}$/.test(name)&&!names.has(name),'invalid or duplicate chain name')
   names.add(name)
   array(lengths,1,12,name+'.lengths').forEach(x=>num(x,1,900,'length'))
   num(radius,.5,180,'radius')
   const physics=chainConfig(q.physics)
   check(q.links===undefined||typeof q.links==='boolean','links must be boolean')
   if(q.links)check(lengths.every(x=>x>2*radius)&&q.power===undefined,'links require lengths > 2 * radius and no power')
   const chain={name,physics,links:q.links,lengths:[...lengths],radius,root:typeof root==='string'?resolve(root,links):track(root,name+'.root',times),
     target:track(target,name+'.target',times),pole:xyz(pole,name+'.pole'),power:track(power,name+'.power',times,true),
     contacts:contacts(q.contacts===undefined?[]:q.contacts,times,links),kick:xyz(kick,name+'.kick')}
   for(let i=0;i<=lengths.length;i++){
     links.set(name+':'+i,{name,index:i})
     if(!q.links&&(i||typeof root!=='string'))part('joint',{name,index:i,color:material(q.jointColor)??'#91989f'})
     if(i<lengths.length)part('bone',{name,index:i,ring:q.links,dynamic:Array.isArray(power),color:material(q.color)??'#dbe4e9'})
   }
   if(physics){
     check(typeof root!=='string'&&!chain.contacts.length&&q.kick===undefined,'dynamic chains require a world root and no contacts or kick')
     check(physics.pinTip||!Array.isArray(target[0]),'free chain target sets the initial pose only, use pinTip for a moving target')
   }
   return chain
 })
 const fibers=array(spec.fibers===undefined?[]:spec.fibers,0,12,'fibers').map((q,i)=>{
   fields(q,['from','to','strands','spread','twist','bend','kick','color','physics'],'fiber')
   const physical=q.physics?.contacts===true
   const {from,to,strands=physical?1:9,spread=physical?0:18,twist=.5,bend=zero,kick=zero}=q
   check(from!==to,'a fiber requires two different anchors')
   num(strands,1,128,'strands',true);num(spread,0,300,'spread');num(twist,-16,16,'twist')
   part('fiber',{index:i,dynamic:true,physics:fiberConfig(q.physics,links),color:material(q.color)??'#ff3020',strands,spread,twist})
   return {from:resolve(from,links),to:resolve(to,links),bend:track(bend,'bend',times),kick:xyz(kick,'fiber.kick')}
 })
 const dynamic=new Set(chains.filter(c=>c.physics).map(c=>c.name))
 if(dynamic.size){
   const independent=a=>check(!dynamic.has(a.name),'dynamic joints cannot drive other anchors')
   for(const c of chains){
     if(typeof c.root!=='function')independent(c.root)
     for(const pin of c.contacts)independent(pin.at)
   }
   for(const f of fibers){independent(f.from);independent(f.to)}
   for(const part of parts)for(const s of part.physics?.spheres??[])independent(s.center)
 }
 let length=parts.length
 for(const part of parts)if(part.dynamic){
   part.extra=length++
   if(part.physics)length+=Math.ceil((part.physics.segments-1)/4)
 }
 check(length<=maxSlots,'requires '+length+' transform slots, maximum '+maxSlots)
 const simulatedFibers=parts.some(q=>q.physics),dynamicChains=dynamic.size>0
 const rig={kind:'rig',chains,fibers,parts,times:[...times],length,simulatedFibers,dynamicChains,physical:dynamicChains||simulatedFibers}
 // Bind frames belong to the immutable RVP. A later shot can move the
 // first keyframe without changing where the rest points were sampled.
 if(spec.bind===undefined)rig.rest=sampleRig(rig,0)
 else{
   const frames=array(spec.bind,parts.length,parts.length,'bind').map((f,i)=>{
     fields(f,['center','axes','size','bend','power'],'bind')
     const vec=v=>array(v,3,3,'bind vector').map(x=>num(x,-32768,32768,'bind value'))
     const center=vec(f.center),axes=array(f.axes,3,3,'bind axes').map(vec)
     const [x,y,z]=axes
     check([x,y,z].every(v=>Math.abs(len(v)-1)<1e-5)&&len(sub(cross(x,y),z))<1e-5,'invalid bind axes')
     const size=vec(f.size).map(v=>num(v,.1,32768,'bind size'))
     const power=num(f.power,1.05,16,'bind power')
     const frame={center,axes,size,power}
     if(parts[i].type==='fiber')frame.bend=vec(f.bend)
     if(parts[i].type==='bone'&&power!==chains.find(c=>c.name===parts[i].name).power(0)[0]&&!parts[i].dynamic)
       throw Error('motion_rig: use power keyframes to change a bound profile')
     return frame
   })
   rig.rest={frames}
 }
 const initial=rig.rest.poses??sampleRig(rig,0).poses
 for(const part of parts)if(part.type==='fiber'){
   const path=part.physics?.rest
   if(part.physics?.contacts&&!path){
     const f=part.physics
     check(rig.rest.frames[part.id].size[0]*f.slack>=2*f.radius*f.segments,'contact edges must be at least one diameter')
   }
   if(path){
     const f=fibers[part.index]
     for(const [a,i] of [[f.from,0],[f.to,path.length-3]]){
       const point=initial.get(a.name).joints[a.index]
       check(point.every((v,k)=>Math.abs(v-path[i+k])<=1e-5),'path endpoints must match initial anchors')
     }
   }
   check(rig.rest.frames[part.id].size[0]>=.1,'fiber anchors coincide or are too close at rest')
 }
 return rig
}
function axisFrame(from,to,rest){
 const d=sub(to,from),x=unit(d,rest?.axes[0])
 // Minimal rotation from the rest frame, independent of scrubbing order.
 let z
 if(rest){
   const [a,,n]=rest.axes,c=dot(x,a)
   z=c<-.999999?unit(perp(n,x)):unit(sub(n,mul(add(a,x),dot(n,x)/(1+c))))
 }else z=normal(x,[0,1,0])
 return shapeFrame(from,x,z,[len(d),1,1])
}
export function sampleRig(rig,p,kick=0){
 num(p,0,1,'p');kick=clip(num(kick,-1e8,1e8,'kick'),0,1)
 const poses=new Map(),point=link=>poses.get(link.name).joints[link.index]
 for(const q of rig.chains){
   const root=typeof q.root==='function'?q.root(p):point(q.root)
   const {tip,pinned}=aim(q,p,kick,point)
   const pose=solveRigChain(root,q.lengths,tip,q.pole)
   poses.set(q.name,{...pose,tip,pinned,power:q.power(p)[0],radius:q.radius})
 }
 return {poses,frames:rigFrames(rig,poses,p,kick)}
}
function rigFrames(rig,poses,p,kick){
 const point=link=>poses.get(link.name).joints[link.index]
 return rig.parts.map(part=>{
   const {type,index:i,name}=part
   if(type==='fiber'){
     const f=rig.fibers[i]
     const frame=axisFrame(point(f.from),point(f.to),rig.rest?.frames[part.id])
     // Keep sag transverse, so the projection onto the rest chord is an
     // immutable 0..1 coordinate even on a curved, twisting bundle.
     frame.bend=perp(add(f.bend(p),mul(f.kick,kick)),frame.axes[0])
     return frame
   }
   const pose=poses.get(name),{joints,power,radius:r}=pose,z=pose.axesZ?.[i]??pose.z
   const a=joints[i],b=joints[i+1],x=unit(b?sub(b,a):sub(a,joints[i-1]))
   if(type==='joint')return shapeFrame(a,x,z,[1.22*r,1.22*r,1.32*r])
   return shapeFrame(mix(a,b,.5),x,z,[len(sub(b,a))*.5,r,.73*r],power)
 })
}

export function worldVector(frame,v){
 const [a,b,c]=frame.axes,[x,y,z]=frame.size
 return add(add(mul(a,v[0]*x),mul(b,v[1]*y)),mul(c,v[2]*z))
}
export const worldPoint=(frame,v)=>add(frame.center,worldVector(frame,v))
export const worldNormal=(frame,n)=>unit(worldVector(frame,n.map((v,i)=>v/frame.size[i]**2)))
function inverse(frame){
 return frame.axes.map((axis,i)=>{
   const row=mul(axis,1/frame.size[i])
   return [...row,-dot(row,frame.center)]
 })
}
function forward(frame){
 return frame.center.map((v,i)=>[...frame.axes.map((axis,k)=>axis[i]*frame.size[k]),v])
}
function concat(a,b){
 return a.map(row=>row.map((v,k)=>row[0]*b[0][k]+row[1]*b[1][k]+row[2]*b[2][k]+(k===3?v:0)))
}
// Adjacent views of an identical recording share one solver, even on a seek
// directly into the last shot. Keys ignore JSON property order, never array order.
export function linkRigSequences(acts){
 let previous=new Map()
 for(const act of acts){
   const current=new Map()
   for(const layer of act.layers){
     const {scene,motion}=layer.given
     // Resolve walk defaults before matching cuts, so an explicit default
     // on the next shot does not break an otherwise identical gesture.
     const walk=motion?.kind==='walk'&&layer.motion.clock==='sequence'
     if(!walk&&layer.motion?.stringClock!=='sequence'&&(motion?.kind!=='rig'||motion.clock!=='sequence'))continue
     const recipe=walk?{...motion,phase:layer.motion.phase,clock:layer.motion.clock}:motion
     const key=JSON.stringify([scene,recipe],(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
       ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
     let group=current.get(key)
     if(!group){
       group=previous.get(key)??{rig:layer.motion,sequence:sequenceClock(act)}
       group.sequence.append(act)
       current.set(key,group)
     }
     layer.motion=group.rig
     layer.sequence=group.sequence
   }
   const prior=acts[act.i-1]
   // Camera-only changes also include Cinema's atmospheric layer. Keep
   // automatic scatter off only when the point allocation stays compatible.
   if(current.size&&prior?.layers.length===act.layers.length&&act.layers.every((l,j)=>{
     const before=prior.layers[j]
     return l.share===before.share&&l.B===before.B&&
       (l.B.name!=='model'||l.sequence&&l.sequence===before.sequence&&l.given.count===before.given.count)
   }))act.rigJoin=true
   previous=current
 }
}
function sequenceClock(first){
 const spans=[],from=first.from
 const clock={first:first.i,from,append({i,from,to,out,cue}){
   clock.last=i;clock.to=to;clock.out=out
   spans.push({from,to,cue})
 },progress(T){
   if(T<=from)return 0
   if(T>=clock.to)return 1
   let lo=0,hi=spans.length-1
   while(lo<hi){
     const m=(lo+hi)>>1
     if(T<spans[m].to)hi=m
     else lo=m+1
   }
   const a=spans[lo]
   // A cue can retime its own interval without replaying the whole gesture.
   const t=a.cue?a.from+(a.to-a.from)*a.cue.progress(T):T
   return (t-from)/(clock.to-from)
 }}
 return clock
}
const simulations=new WeakMap(),pendulums=new WeakMap()
export function writeRigRows(table,start,rig,evaluate,clock){
 const p=clip(evaluate('p','motion_rig.p'),0,1),kick=evaluate('kick','motion_rig.kick')
 const pose=sampleRig(rig,p,kick)
 if(rig.dynamicChains&&clock&&!clock.plan){
   let sim=pendulums.get(rig)
   if(!sim){
     const {from,hits,progress,kick,duration}=clock
     sim=chainDynamics(rig,{from,hits,progress,kick,duration},sampleRig)
     pendulums.set(rig,sim)
   }
   sim.at(clock.time,pose,clock.measure)
   pose.frames=rigFrames(rig,pose.poses,p,clip(kick,0,1))
 }
 const {frames,poses}=pose
 let ropes
 if(rig.simulatedFibers&&clock&&!clock.plan){
   let sim=simulations.get(rig)
   if(!sim){
     const {from,hits,progress,kick,duration,tail,tables,songStart}=clock
     sim=fiberSimulation(rig,{from,hits,progress,kick,duration,tail,tables,songStart},sampleRig)
     simulations.set(rig,sim)
   }
   ropes=sim.at(clock.time,pose,clock.measure)
 }
 for(const [name,q] of poses)if(q.pinned&&q.error>1e-4)
   throw Error('motion_rig: unreachable contact '+name+' at p='+p.toFixed(5))
 for(const {id,type,dynamic,extra} of rig.parts){
   const rest=rig.rest.frames[id],now=frames[id],off=start+id*4
   const inv=inverse(rest),matrix=forward(now),aux=dynamic?start+extra*4:0
   let rows=matrix
   if(type==='fiber'){
     rows=concat(matrix,inv)
     const rope=ropes?.find(q=>q.id===id)
     const delta=sub(rope?zero:now.bend,rows.map(r=>dot(r,rest.bend)))
     table[off]=[id,id,-1,aux]
     table[aux]=[...delta,0]
     table[aux+1]=inv[0]
     if(rope){
       // Store the simulated centreline relative to the moving chord.
       // Its two endpoint offsets are identically zero and need no rows.
       const {nodes}=rope,n=nodes.length/3-1
       table[aux][3]=n
       for(let i=1;i<n;i++){
         const t=i/n
         const row=[0,0,0,0]
         for(let k=0;k<3;k++)row[k]=nodes[3*i+k]-(1-t)*nodes[k]-t*nodes[3*n+k]
         table[aux+1+i]=row
       }
     }
   }else if(dynamic){
     table[off]=[id,id,now.power,aux]
     for(let i=0;i<3;i++)table[aux+i+1]=inv[i]
   }else{
     table[off]=[id,id,0,0]
     rows=concat(matrix,inv)
   }
   for(let i=0;i<3;i++)table[off+i+1]=rows[i]
 }
}
