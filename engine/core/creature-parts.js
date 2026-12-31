// Offline only. A source ID may contain several unrelated limbs. Only an
// unambiguous fit to authored paths can separate their particles.
const check=(ok,msg)=>{if(!ok)throw Error('creature parts: '+msg)}
const idOK=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffff
const vector=p=>Array.isArray(p)&&p.length===3&&[0,1,2].every(i=>Number.isFinite(p[i]))
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const tokens={
 antenna:['antenna','antennas','antennae','antenne','feeler','feelers'],
 leg:['leg','legs','foreleg','forelegs','midleg','midlegs','hindleg','hindlegs','zampa','zampe'],
 wing:['wing','wings','forewing','forewings','hindwing','hindwings','ala','ali']
}
function roleOf(name){
 const words=name.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z]+/)
 const match=Object.keys(tokens).filter(role=>tokens[role].some(word=>words.includes(word)))
 return match.length===1?match[0]:null
}
function unit(a){
 check(vector(a),'expected an XYZ direction')
 const m=Math.hypot(...a)
 check(m>0&&Number.isFinite(m),'invalid direction')
 return a.map(x=>x/m)
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
function line(a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],d=dx*dx+dy*dy+dz*dz
 check(d>0&&Number.isFinite(d),'degenerate guide segment')
 return {a,dx,dy,dz,d}
}
function fit(g,x,y,z){
 let best=Infinity,segment=-1,u=0
 for(let j=0;j<g.lines.length;j++){
  const {a,dx,dy,dz,d}=g.lines[j]
  const X=x-a[0],Y=y-a[1],Z=z-a[2]
  const s=Math.max(0,Math.min(1,(X*dx+Y*dy+Z*dz)/d))
  const error=(X-dx*s)**2+(Y-dy*s)**2+(Z-dz*s)**2
  if(error<best){best=error;segment=j;u=s}
 }
 return best<=g.radius*g.radius?{segment,u,error:Math.sqrt(best)}:null
}

// RVP rows by default. Names and guides are source evidence, never inferred
// from arbitrary part numbers or from a fitted box/cylinder alone.
export function creatureParts(rows,{guides=[],partsByName={},stride=12,idOffset=11,lateral=[1,0,0],dorsal=[0,0,1],origin=[0,0,0]}={}){
 check(Number.isSafeInteger(stride)&&stride>=4&&Number.isSafeInteger(idOffset)&&idOffset>=3&&idOffset<stride,'invalid row layout')
 check(rows instanceof Float32Array&&rows.length>0&&rows.length%stride===0,'expected complete Float32 rows')
 const l=unit(lateral),z=unit(dorsal)
 check(vector(origin)&&Math.abs(dot(l,z))<1e-6,'invalid origin or non-orthogonal frame')
 const forward=unit([z[1]*l[2]-z[2]*l[1],z[2]*l[0]-z[0]*l[2],z[0]*l[1]-z[1]*l[0]])
 const offset=dot(origin,l)
 const reflect=p=>p.map((x,i)=>x-2*(dot(p,l)-offset)*l[i])
 const direction={leg:l,antenna:z,wing:forward}
 check(partsByName&&typeof partsByName==='object'&&!Array.isArray(partsByName),'invalid partsByName')
 check(Array.isArray(guides)&&guides.length<=64,'expected up to 64 guides')
 const sources=new Map(),groups=[]
 function source(id){
  check(idOK(id),'invalid source ID')
  if(!sources.has(id))sources.set(id,{id,names:[],groups:[],count:0,unmatched:0,ambiguous:0})
  return sources.get(id)
 }
 for(const [name,id] of Object.entries(partsByName)){
  check(name.trim(),'empty part name')
  source(id).names.push({name,role:roleOf(name)})
 }
 for(const spec of guides){
  const {name,joints,radius}=spec??{}
  check(typeof name==='string'&&name.trim(),'missing guide name')
  const known=Object.hasOwn(partsByName,name)?partsByName[name]:undefined
  const id=spec.id===undefined?known:spec.id
  check(known===undefined||known===id,'guide ID conflicts with partsByName')
  check(Array.isArray(joints)&&joints.length>=2&&joints.length<=65&&Array.from(joints).every(vector),'expected 2..65 XYZ joints')
  check(Number.isFinite(radius)&&radius>0&&Number.isFinite(radius*radius),'invalid guide radius')
  const pts=joints.map(p=>p.slice()),lines=pts.slice(1).map((p,i)=>line(pts[i],p))
  const positions=pts.map(p=>dot(p,l)-offset)
  const side=Math.min(...positions)>=0&&Math.max(...positions)>0?1:
    Math.max(...positions)<=0&&Math.min(...positions)<0?-1:0
  source(id).groups.push(groups.length)
  groups.push({id,name,role:roleOf(name),joints:pts,side,radius,lines,samples:lines.map(()=>0),
   count:0,maxDistance:0,start:1,end:0,mean:[0,0,0],min:new Array(3).fill(Infinity),max:new Array(3).fill(-Infinity)})
 }
 const n=rows.length/stride,groupAt=new Int16Array(n).fill(-1),segmentAt=new Int8Array(n).fill(-1),u=new Float32Array(n)
 for(let i=0,k=0;i<n;i++,k+=stride){
  const id=rows[k+idOffset],x=rows[k],y=rows[k+1],z=rows[k+2]
  if(!idOK(id)||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw Error('creature parts: invalid row '+i)
  const src=sources.get(id)
  if(!src)continue
  src.count++
  let index=-1,hit
  for(const j of src.groups){
   const q=fit(groups[j],x,y,z)
   if(!q)continue
   if(hit){index=-2;break}
   index=j;hit=q
  }
  if(index<0){if(index===-2)src.ambiguous++;else src.unmatched++;continue}
  const group=groups[index]
  groupAt[i]=index;segmentAt[i]=hit.segment;u[i]=hit.u
  group.count++;group.samples[hit.segment]++;group.maxDistance=Math.max(group.maxDistance,hit.error)
  if(hit.segment===0)group.start=Math.min(group.start,hit.u)
  if(hit.segment===group.lines.length-1)group.end=Math.max(group.end,hit.u)
  for(let d=0;d<3;d++){
   group.mean[d]+=(rows[k+d]-group.mean[d])/group.count
   group.min[d]=Math.min(group.min[d],rows[k+d]);group.max[d]=Math.max(group.max[d],rows[k+d])
  }
 }
 for(const g of groups){
  delete g.lines
  if(!g.count)g.min=g.max=g.mean=null
  const s=sources.get(g.id)
  g.shared=s.groups.length>1
  g.status=!g.count?'missing':!g.role?'unknown':s.ambiguous?'ambiguous':s.unmatched?'unmatched':
    g.samples.some(v=>!v)||g.count<3||g.start>.25||g.end<.75?'sparse':'ready'
  if(!g.count)g.start=g.end=null
  g.anchor=g.status==='ready'?g.joints[0].slice():null
  g.mirror=null
 }
 // Report a mirror only for reciprocal, unique matches of the entire chain.
 const candidates=groups.map(g=>{
  if(!g.anchor||!g.side)return []
  const tolerance=1e-4*g.joints.slice(1).reduce((s,p,i)=>s+dist(p,g.joints[i]),0)
  const found=[]
  groups.forEach((h,j)=>{
   if(!h.anchor||h.side!==-g.side||h.role!==g.role||h.joints.length!==g.joints.length)return
   const margin=g.radius+h.radius+tolerance
   if(dist(reflect(g.mean),h.mean)>margin)return
   if(g.joints.every((p,i)=>dist(reflect(p),h.joints[i])<=tolerance))found.push(j)
  })
  return found
 })
 for(let i=0;i<groups.length;i++){
  const g=groups[i],peers=candidates[i]
  if(peers.length===1&&candidates[peers[0]].length===1)g.mirror=peers[0]
  if(!g.anchor)continue
  // Optional artistic starting points in degrees and beats, not measurements.
  const [degrees,delayBeats]={antenna:[7,.06],leg:[5,.04],wing:[12,0]}[g.role]
  g.suggestion={degrees,axis:direction[g.role].slice(),delayBeats:delayBeats+(g.mirror!==null&&g.side===1 ? .025 : 0)}
 }
 return {sources:[...sources.values()],groups,groupAt,segmentAt,u}
}

// Read a normalized envelope at a delayed instant. Return native joint
// commands only for an exclusive ID. A shared ID needs per-point binding.
export function creaturePose(map,{seconds,bpm,sample}){
 check(Number.isFinite(seconds)&&seconds>=0&&Number.isFinite(bpm)&&bpm>0&&typeof sample==='function','invalid clock or signal')
 const poses=[]
 map.groups.forEach((g,index)=>{
  if(g.status!=='ready')return
  const {degrees,axis,delayBeats}=g.suggestion
  const t=seconds-delayBeats*60/bpm
  const value=t<0?0:sample(t,g.role,index)
  check(Number.isFinite(value)&&value>=0&&value<=1,'expected a normalized signal')
  const rotate=[0,0,0]
  const angle=value?degrees*value*(g.role==='leg'?1:g.side||1):0
  const cardinal=axis.findIndex(v=>Math.abs(v)>1-1e-12)
  if(angle&&cardinal>=0)rotate[cardinal]=angle*Math.sign(axis[cardinal])
  const pivot=g.anchor.slice()
  poses.push({group:index,axis:axis.slice(),angle,pivot,
   motion:g.shared||cardinal<0?null:{firstPart:g.id,lastPart:g.id,pivot,rotate}})
 })
 return poses
}
