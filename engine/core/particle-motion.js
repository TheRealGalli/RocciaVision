// One range table per model layer. A point belongs to one source part. A child
// inherits its parent's transform, with both pivots in the rest model's space.
import {compileString,writeStringRows} from './string-motion.js'
import {compileRigidPose,rigidPoseMatrix} from './rigid-pose.js'
import {writeRigidPoseRows} from './rigid-pose-buffer.js'
import {compileWalk,writeWalk} from './line-figure.js'
import {NR} from './gpu.js'
import {compileRig,writeRigRows} from './motion-rig.js'

export const MAX_JOINTS=32
const LAYERS=6, stride=4  // [first,last,...] then three affine rows per joint
const fields=['name','parent','firstPart','lastPart','pivot','rotate','shift','scale','string','rigid']
const part=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffff
const label=s=>typeof s==='string' && s.trim().length>0 && s.length<=64
const scalar=x=>typeof x==='string'||Number.isFinite(x)
const channel=x=>scalar(x)||x&&typeof x==='object'&&!Array.isArray(x)&&
  Object.keys(x).every(k=>k==='speed'||k==='from')&&scalar(x.speed)&&
  (x.from===undefined||Number.isFinite(x.from))

export function compileParticleMotion(spec,where='set.motion',rigidCache){
  if(spec?.kind==='walk')return compileWalk(spec)
  if(spec?.kind==='rig')return compileRig(spec,MAX_JOINTS)
  if(!Array.isArray(spec)||spec.length>MAX_JOINTS)throw Error(where+': expected up to '+MAX_JOINTS+' joints')
  const names=new Map()
  const joints=spec.map((q,id)=>{
    const at=where+'['+id+']'
    if(!q||typeof q!=='object'||Array.isArray(q))throw Error(at+': expected a joint')
    for(const k of Object.keys(q))if(!fields.includes(k))throw Error(at+'.'+k+': unknown property')
    const {name,parent,firstPart:first,lastPart:last=first}=q
    if(!part(first)||!part(last)||last<first)throw Error(at+': invalid firstPart or lastPart')
    if(name!==undefined){
      if(!label(name)||names.has(name))throw Error(at+': expected a unique name')
      names.set(name,id)
    }
    if(q.rigid!==undefined){
      for(const k of ['parent','pivot','rotate','shift','scale','string'])if(q[k]!==undefined)
        throw Error(at+'.rigid: cannot combine absolute poses with '+k)
      return {id,at,first,last,rigid:compileRigidPose(q.rigid,at,rigidCache)}
    }
    function vector(k,d=0){
      const v=q[k]===undefined?[d,d,d]:k==='scale'&&!Array.isArray(q[k])?[q[k],q[k],q[k]]:q[k]
      if(!Array.isArray(v)||v.length!==3||!v.every(channel))
        throw Error(at+'.'+k+': expected three numbers or formulas')
      // Integrated speeds must have separate clocks for each act.
      return v.map(x=>typeof x==='object'?{...x}:x)
    }
    const string=q.string===undefined?undefined:compileString(q.string,at)
    return {id,at,parent,first,last,...(string?{string}:{}),pivot:vector('pivot'),rotate:vector('rotate'),shift:vector('shift'),scale:vector('scale',1)}
  })
  // Sort once for a logarithmic lookup in the shader. Evaluation remains in
  // parent-first order even when the file lists children before their parent.
  const ranges=[...joints].sort((a,b)=>a.first-b.first)
  ranges.forEach((j,i)=>{
    if(i&&j.first<=ranges[i-1].last)throw Error(j.at+': overlapping part ranges')
    j.slot=i
  })
  const ordered=[],state=new Uint8Array(joints.length)
  function visit(j){
    if(state[j.id]===2)return
    if(state[j.id]===1)throw Error(j.at+': parent cycle')
    state[j.id]=1
    if(j.parent!==undefined){
      if(!names.has(j.parent))throw Error(j.at+': unknown parent')
      j.parentId=names.get(j.parent)
      if(joints[j.parentId].rigid)joints[j.parentId].hasChildren=true
      visit(joints[j.parentId])
    }
    ordered.push(j)
    state[j.id]=2
  }
  joints.forEach(visit)
  let slots=joints.length
  for(const j of ranges)if(j.string){
    if(ordered.stringClock&&ordered.stringClock!==j.string.clock)
      throw Error(where+': all strings in a layer must share the same clock')
    ordered.stringClock=j.string.clock
    j.aux=slots*stride
    slots+=Math.ceil((j.string.segments+1)/stride)
  }
  if(slots>MAX_JOINTS)throw Error(where+': strings and joints require '+slots+' slots, maximum '+MAX_JOINTS+'. Lower string.segments.')
  if(slots>joints.length)ordered.slots=slots
  if(ordered.slots||joints.some(j=>j.rigid))ordered.physical=true
  return ordered
}

// Allocate only the capacity required by the scene. The fixed 190 rows include
// facial controls and the 8 finish rows. Each dynamic span ends in forTail
// optional material rows. 32 joints and 9 extra rows use 32,576 bytes for
// two exposures with NR=190, under the 32 KiB budget.
// Four or five rows for a local wet source, one for an assembly. Their
// two 10-bit row indices fit exactly in the unused float of the joint
// header. Zero denotes absence. Bit 20 marks three heat rows always
// located at the very end. Bit 21 selects the macro coating response.
// Bit 22 selects downhill wet trails. All 23 bits fit exactly in a float32.
export const WET_FLOW_BIT=1<<22
export function writeMaterialRows(p,P,wet,assembly,motionCount=0,heat=null,detail=false,gravity=false){
  const layer=(P-34)/10,span=(p.length-NR-LAYERS)/LAYERS
  const wetCount=wet?.length??0,count=wetCount+Number(!!assembly)+(heat?3:0)
  if(!Number.isInteger(layer)||layer<0||layer>=LAYERS||!Number.isInteger(span)||
     span<stride*motionCount+count||p.length>1024||heat&&heat.length!==3)
    throw Error('model: dynamic material row overflow')
  const start=NR+LAYERS+(layer+1)*span-count
  const wetRow=wetCount?start:0,joinRow=assembly?start+wetCount:0
  p[NR+layer][3]=wetRow+1024*joinRow+(heat?1048576:0)+(detail?2097152:0)+(gravity?WET_FLOW_BIT:0)
  for(let j=0;j<wetCount;j++)p[start+j]=wet[j]
  if(assembly)p[joinRow]=assembly
  if(heat)for(let j=0;j<3;j++)p[start+count-3+j]=heat[j]
}
export const motionRows=(n,forTail=0,header=false)=>n||forTail||header?NR+LAYERS*(1+stride*n+forTail):NR

function localMatrix(j,evaluate){
  const read=k=>j[k].map((x,i)=>evaluate(x,j.at+'.'+k+'['+i+']'))
  const pivot=read('pivot'),shift=read('shift'),scale=read('scale')
  if(!scale.every(s=>s>0))throw Error(j.at+': scale must be positive')
  const [x,y,z]=read('rotate').map(v=>v*Math.PI/180)
  const {sin,cos}=Math,cx=cos(x),cy=cos(y),cz=cos(z),sx=sin(x),sy=sin(y),sz=sin(z)
  // Column vectors, scale then rotate X, Y, Z around the pivot, then shift.
  const rows=[
    [cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],
    [sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],
    [-sy,cy*sx,cy*cx]
  ]
  for(let i=0;i<3;i++){
    const r=rows[i]
    r[3]=pivot[i]+shift[i]
    for(let k=0;k<3;k++){
      r[k]*=scale[k]
      r[3]-=r[k]*pivot[k]
    }
  }
  return rows
}
function compose(parent,local){
  return parent.map(r=>r.map((_,k)=>r[0]*local[0][k]+r[1]*local[1][k]+r[2]*local[2][k]+(k===3?r[3]:0)))
}

// First model of an isolated shot. Indices address the sorted joint table,
// even when the evaluation order is parent-first.
export function motionPoint(p,slot,[x,y,z]){
  const off=p[NR][1]+stride*slot
  const f=Math.fround
  let base=0,blend=0,links=0
  if(p[off][2]===-2){
    const aux=p[off][3],r=p[aux+1]
    links=p[aux][3]
    const u=f(f(r[0])*x+f(r[1])*y+f(r[2])*z+f(r[3]))
    const t=u<1e-6?0:u>1-1e-6?links:u*links
    base=Math.min(Math.floor(t),links-1);blend=t-base
  }
  return [1,2,3].map(i=>{
    const row=p[off+i]
    const v=f(f(row[0])*x+f(row[1])*y+f(row[2])*z+f(row[3]))
    if(!links)return v
    const a=p[off][3]+1+base
    return f(v+(base?(1-blend)*f(p[a][i-1]):0)+(base+1<links?blend*f(p[a+1][i-1]):0))
  })
}

const validRow=r=>Math.abs(r[0])<=1e8&&Math.abs(r[1])<=1e8&&Math.abs(r[2])<=1e8&&
  Math.abs(r[3])<=1e8&&Math.hypot(r[0],r[1],r[2])>=1e-8

// Only stage owns fully allocated, distinct rows for each exposure.
export function writeParticleMotion(p,P,joints,evaluate=x=>x,clock,ownedRows=false){
  if(!joints.length)return
  const layer=(P-34)/10,span=(p.length-NR-LAYERS)/LAYERS
  if((joints.slots??joints.length)*stride>span)throw Error('set.motion: joint table overflow')
  const start=NR+LAYERS+layer*span,matrices=[]
  if(joints.kind==='walk'){
    p[NR+layer]=[joints.length,start,1,0]
    return writeWalk(p,start,joints,evaluate)
  }
  if(joints.kind==='rig'){
    p[NR+layer]=[joints.parts.length,start,1,0]
    return writeRigRows(p,start,joints,evaluate,clock)
  }
  p[NR+layer]=[joints.length,start,0,0]
  for(const j of joints){
    if(j.rigid&&(!Number.isFinite(clock?.time)||!Number.isFinite(clock.from??0)))
      throw Error(j.at+'.rigid: expected a video clock')
    const off=start+stride*j.slot
    if(ownedRows&&j.rigid){
      writeRigidPoseRows(j.rigid,(clock.from??0)+clock.time,p,off+1)
      for(let i=1;i<=3;i++)if(!validRow(p[off+i]))throw Error(j.at+': transform is out of range')
      if(j.hasChildren)matrices[j.id]=[p[off+1],p[off+2],p[off+3]]
      p[off]=[j.first,j.last,0,0]
      continue
    }
    const local=j.rigid?rigidPoseMatrix(j.rigid,(clock.from??0)+clock.time):localMatrix(j,evaluate)
    const m=j.parentId===undefined?local:compose(matrices[j.parentId],local)
    if(!m.every(validRow))
      throw Error(j.at+': transform is out of range')
    matrices[j.id]=m
    if(j.string)writeStringRows(p,off,start+j.aux,j,m,clock)
    else p[off]=[j.first,j.last,0,0]
    for(let i=0;i<3;i++)p[off+1+i]=m[i]
  }
}

export const particleMotionWGSL=`
 // Static membership, interpolated affine transform for the shutter interval.
 var rigPoint=false;
 var rigFiber=false;
 if(NR>${NR}){
   let head=${NR}u+(P-34u)/10u;
   let info=u.b[head];
   var lo=0u;
   var hi=u32(info.x);
   while(lo<hi){
     let mid=(lo+hi)/2u;
     let j=u32(info.y)+mid*4u;
     let range=u.b[j].xy;
     if(c.w<range.x){hi=mid;}
     else if(c.w>range.y){lo=mid+1u;}
     else{
       let blend=select(1.,hh,u.a[head].x>0.);
       var rowX=mix(u.a[j+1u],u.b[j+1u],blend);
       var rowY=mix(u.a[j+2u],u.b[j+2u],blend);
       var rowZ=mix(u.a[j+3u],u.b[j+3u],blend);
       rigPoint=info.z>0.;
       let modeRig=u.b[j].z;
       let auxRig=u32(u.b[j].w);
       var offsetRig=vec3f(0.);
       var derivativeRig=vec3f(0.);
       var gradientRig=vec3f(0.);
       if(modeRig>0.){
         // Recover a persistent direction in the bone's unit frame. The
         // Lp sphere and its implicit gradient change continuously together.
         let original=vec4f(pos,1.);
         let qRig=vec3f(dot(u.b[auxRig+1u],original),dot(u.b[auxRig+2u],original),dot(u.b[auxRig+3u],original));
         let powerRig=clamp(mix(u.a[j].z,modeRig,blend),1.05,16.);
         let rayRig=qRig/max(1e-8,max(abs(qRig.x),max(abs(qRig.y),abs(qRig.z))));
         let absRig=max(abs(rayRig),vec3f(1e-10));
         let sumRig=dot(pow(absRig,vec3f(powerRig)),vec3f(1.));
         pos=rayRig*pow(max(1e-8,sumRig),-1./powerRig);
         norm=sign(rayRig)*pow(absRig,vec3f(powerRig-1.));
       }else if(modeRig<0.){
         rigFiber=modeRig> -1.5;
         // Endpoints are affine. Add curvature strictly inside the chord.
         let chordRig=u.b[auxRig+1u];
         let sourceRig=select(C[k].xyz,pos,rigFiber);
         var alongRig=clamp(dot(chordRig,vec4f(sourceRig,1.)),0.,1.);
         if(!rigFiber && (alongRig<1e-6 || alongRig>1.-1e-6)){alongRig=round(alongRig);}
         let sagRig=mix(u.a[auxRig].xyz,u.b[auxRig].xyz,blend);
         offsetRig=4.*alongRig*(1.-alongRig)*sagRig;
         derivativeRig=4.*(1.-2.*alongRig)*sagRig;
         gradientRig=chordRig.xyz;
         let linksRig=u32(u.b[auxRig].w);
         if(linksRig>0u){
           // Interpolate neighbouring masses at the original material
           // coordinate. Both shutter samples use the same permanent IDs.
           let gRig=alongRig*f32(linksRig);
           let iRig=min(u32(gRig),linksRig-1u);
           let baseRig=auxRig+1u+iRig;
           var firstRig=vec3f(0.);
           var secondRig=vec3f(0.);
           if(iRig>0u){firstRig=mix(u.a[baseRig].xyz,u.b[baseRig].xyz,blend);}
           if(iRig+1u<linksRig){secondRig=mix(u.a[baseRig+1u].xyz,u.b[baseRig+1u].xyz,blend);}
           offsetRig+=mix(firstRig,secondRig,gRig-f32(iRig));
           derivativeRig+=(secondRig-firstRig)*f32(linksRig);
         }
       }
       let point=vec4f(pos,1.);
       pos=vec3f(dot(rowX,point),dot(rowY,point),dot(rowZ,point))+offsetRig;
       // Jacobian of the sag displacement for fiber lighting.
       rowX+=vec4f(derivativeRig.x*gradientRig,0.);
       rowY+=vec4f(derivativeRig.y*gradientRig,0.);
       rowZ+=vec4f(derivativeRig.z*gradientRig,0.);
       // Cofactors give inverse-transpose normals up to a common positive
       // factor. This is valid for non-uniform scale and inherited shear.
       let n=vec3f(dot(cross(rowY.xyz,rowZ.xyz),norm),
                   dot(cross(rowZ.xyz,rowX.xyz),norm),
                   dot(cross(rowX.xyz,rowY.xyz),norm));
       norm=n/max(1e-20,length(n));
       break;
     }
   }
 }
`
