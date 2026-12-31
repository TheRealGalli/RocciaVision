// Uniform solids in SI. Contacts do not merge parts. Every part contributes
// its nominal volume once, even when two parts occupy the same space.
import {eigen} from './mesh.js'
import {add,sub,mul,dot,basis,requireDesign as check} from './design-geometry.js'

export function designVolume({size,radius:r,height:h,innerRadius:ri}){
 return size?size[0]*size[1]*size[2]:h?Math.PI*(r-ri)*(r+ri)*h:4*Math.PI*r**3/3
}
function localMoments(p,mass,metres){
 const factor=mass*metres**2
 if(p.size){
  const [x,y,z]=p.size.map(x=>x*x)
  return mul([y+z,x+z,x+y],factor/12)
 }
 if(p.height){
  const radial=p.radius**2+p.innerRadius**2
  const side=factor*(3*radial+p.height**2)/12
  return [side,factor*radial/2,side]
 }
 return Array(3).fill(.4*factor*p.radius**2)
}

// Compensate for small contributions beside a much larger body.
export function sum(items,term){
 let total=0,error=0
 for(const item of items){
  const x=term(item),next=total+x
  error+=Math.abs(total)>=Math.abs(x)?(total-next)+x:(x-next)+total
  total=next
 }
 return total+error
}

function principal(tensor,items){
 // Scale before using the engine's absolute Jacobi threshold. This preserves
 // the orientation of small assemblies (e.g. a millimetre-scale fitting).
 const scale=Math.max(...tensor.map((row,i)=>row[i]))
 const a=tensor.flat().map(n=>n/scale),v=new Float64Array(9)
 eigen(a,v)
 const order=[0,1,2].sort((i,j)=>a[4*i]-a[4*j])
 const axes=order.map(i=>[v[i],v[3+i],v[6+i]])
 if((order[0]+1)%3!==order[1])axes[2]=mul(axes[2],-1)
 // Project the positive contributions instead of subtracting nearly equal
 // tensor entries when the whole assembly is long and slender.
 const moments=axes.map(dir=>sum(items,({p,mass,principalMoments,d})=>{
  const [x,y,z]=d,[u,w,t]=dir
  const radial2=(y*t-z*w)**2+(z*u-x*t)**2+(x*w-y*u)**2
  return mass*radial2+principalMoments.reduce((s,n,i)=>s+n*dot(p.axes[i],dir)**2,0)
 }))
 return {principalAxes:axes,principalMoments:moments}
}

function centroid(items,metres){
 const mass=sum(items,q=>q.mass)
 const origin=items.reduce((a,b)=>a.mass>=b.mass?a:b).p.center
 // Accumulate in a nearby frame. The tensor is about the mass centre,
 // independent of the global origin and of the particle normalization.
 const offset=basis.map((_,k)=>sum(items,q=>q.mass*(q.p.center[k]-origin[k]))/mass)
 return {mass,origin,offset,centerOfMass:mul(add(origin,offset),metres)}
}

// Cache the fixed mass weights once. Poses only require a centroid, never
// a new inertia tensor or a principal axis decomposition.
export function movingCenter(parts,rows,unit){
 const metres={mm:.001,cm:.01,m:1}[unit]
 const items=parts.map((p,i)=>({mass:rows[i].volume*metres**3*p.density}))
 return posed=>{
  for(let i=0;i<items.length;i++)items[i].p=posed[i]
  return centroid(items,metres).centerOfMass
 }
}

function assembly(items,metres){
 const {mass,origin,offset,centerOfMass}=centroid(items,metres)
 for(const q of items)q.d=mul(sub(sub(q.p.center,origin),offset),metres)
 const inertiaTensor=basis.map((_,j)=>basis.map((_,k)=>sum(items,({p,d,mass,principalMoments})=>{
  // Rotate each principal tensor into world XYZ, then translate it with
  // the parallel-axis theorem. Avoid |d|²-d[j]² on diagonal entries.
  const shift=j===k?d[(j+1)%3]**2+d[(j+2)%3]**2:-d[j]*d[k]
  return mass*shift+principalMoments.reduce((s,n,i)=>s+n*(p.axes[i][j]*p.axes[i][k]),0)
 })))
 return {mass,centerOfMass,inertiaTensor,...principal(inertiaTensor,items)}
}

export function designMass(parts,report,full){
 const metres={mm:.001,cm:.01,m:1}[report.unit]
 const items=[],missing=[]
 const rows=parts.map(p=>{
  const volume=designVolume(p),volumeM3=volume*metres**3
  const info=full?{volume,volumeM3}:{volume}
  if(p.density===undefined){
   missing.push(p.name)
   return info
  }
  const mass=volumeM3*p.density,principalMoments=localMoments(p,mass,metres)
  check(mass>0&&principalMoments.every(x=>Number.isFinite(x)&&x>0),p.name+' density outside numeric range')
  items.push({p,mass,principalMoments})
  if(full){
   Object.assign(info,{mass,principalMoments})
   if(report.constrained)info.centerOfMass=mul(p.center,metres)
  }
  return info
 })
 if(!items.length||!report.constrained)return rows
 const {audit}=report
 const overlapCheck=parts.length===1?'single':!audit?'notChecked':!audit.pass?'auditFailed':
  audit.ignored?'excludedPairs':'passedWithinTolerance'
 const complete=missing.length===0
 const totals=assembly(items,metres)
 const scope=complete?totals:{known:totals,missing}
 report.massProperties={model:'additive',overlapCheck,complete,
  sumVolumeM3:sum(parts,p=>designVolume(p)*metres**3),...scope}
 if(!complete)report.warnings.push('Partial mass properties. Only parts with density are included in known.')
 if(!['single','passedWithinTolerance'].includes(overlapCheck))
  report.warnings.push('Additive mass properties. Overlapping material counts once per part. Review the clearance audit.')
 return rows
}
