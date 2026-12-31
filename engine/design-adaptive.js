// Nominal rigid motions on p in [0,1]. Only a restricted set of drive
// expressions gets a displacement bound. Observations alone are never a proof.
import {parse} from './formula.js'
import {fields,requireDesign as check,sub} from './design-geometry.js'

const {abs,min,max,hypot,PI}=Math
const parameter=t=>t.k==='var'&&t.n==='p'
const reverse=t=>t.k==='bin'&&t.o==='-'&&t.a.k==='num'&&t.a.v===1
function weightBounds(drive){
 const root=parse(drive)
 if(root.k==='num')return {amplitude:abs(root.v),rate:0}
 const t=reverse(root)?root.b:root
 if(parameter(t))return {amplitude:1,rate:1}
 if(t.k==='call'&&t.n==='smooth'){
  const [a,b,x]=t.a
  const linear=parameter(x)||(reverse(x)&&parameter(x.b))
  // smooth is clamped cubic Hermite. Its maximum derivative is 3/2.
  if(linear&&a.k==='num'&&b.k==='num'&&a.v>=0&&b.v<=1&&b.v>a.v)
   return {amplitude:1,rate:1.5/(b.v-a.v)}
 }
 return null
}

function bodyBound(layout,nominal,name){
 const part=layout.table.get(name).p
 // Enclose a box or cylinder in a ball. A sphere's centre alone controls
 // its occupied set, irrespective of how its surface samples rotate.
 let radius=part.size?hypot(...part.size)/2:part.height?hypot(part.radius,part.height/2):0
 let center=part.center,speed=0,scale=hypot(...center)+radius+(part.radius??0)
 const joint=nominal.get(name)
 if(joint?.stage){
   const length=hypot(...joint.travel),stage=joint.stage
   return {stage,speed:length*stage.rate,scale:scale+length}
 }
 for(let key=name;key!==undefined&&nominal.has(key);){
  const {pivot,angles,travel,drive,parent}=nominal.get(key),weight=weightBounds(drive)
  if(!weight)return {reason:'unsupportedDrive',joint:key}
  radius+=hypot(...sub(center,pivot))
  const translation=hypot(...travel),rotation=angles.reduce((s,v)=>s+abs(v),0)*PI/180
  // The axis rotations preserve lengths. Each adds at most radius times
  // angular speed to the speed inherited from the child. Propagate a ball
  // about this pivot enclosing ALL intermediate positions to the parent.
  const length=translation+radius*rotation
  speed+=weight.rate*length
  scale+=hypot(...pivot)+radius+weight.amplitude*length
  radius+=weight.amplitude*translation
  center=pivot
  key=parent
 }
 if(!Number.isFinite(speed+scale))return {reason:'numericRange',joint:name}
 return {speed,scale}
}

function pairBound(a,b){
 if(a.reason)return a
 if(b.reason)return b
 const scale=a.scale+b.scale+a.speed+b.speed
 if(!Number.isFinite(scale))return {reason:'numericRange'}
 // Keep near-tangencies unresolved in floating point.
 const guard=2048*Number.EPSILON*scale
 if(a.stage||b.stage){
   // A staged explosion has no other joints. One group translates at
   // a time, and parts in the same group have zero relative motion.
   if(a.stage===b.stage)return {speed:0,guard}
   const active=(body,l,r)=>body.stage?
     body.speed*max(0,min(r,body.stage.to)-max(l,body.stage.from)):0
   return {speed:max(a.speed,b.speed),guard,arc:(l,r)=>active(a,l,r)+active(b,l,r)}
 }
 return {speed:a.speed+b.speed,guard}
}

function interval(left,right,width,bound,threshold){
 if(bound.reason)return bound
 if(left.status!=='sampledClear'||right.status!=='sampledClear')
  return {reason:'endpointNotClear'}
 // For any p in [a,b] we have d(p) >= d(a)-L(p-a) and likewise from b.
 // Either endpoint can give a lower bound (even for skew cylinders).
 // Their average also bounds d(p), eliminating the unknown sample position.
 const g=left.gap,h=right.gap
 const travel=bound.arc?bound.arc(left.p,right.p):bound.speed*width
 const lower=max(g-travel,h-travel,(g+h-travel)/2)-bound.guard
 return lower>threshold?{lower}:{reason:'insufficientBound'}
}

export function refineMotion({layout,nominal,pairs,progress,options,minGap,tolerance,read}){
 const opts=options===true?{}:options
 fields(opts,['budget'],'motionCheck.adaptive')
 const {budget=max(17,progress.length)}=opts
 check(Number.isInteger(budget)&&budget>=progress.length&&budget<=33,
  'motionCheck.adaptive.budget must include the initial poses and be at most 33')
 const bodies=new Map()
 function bound(name){
  if(!bodies.has(name))bodies.set(name,bodyBound(layout,nominal,name))
  return bodies.get(name)
 }
 const limits=pairs.map(({a,b})=>pairBound(bound(a),bound(b)))
 const threshold=max(minGap,tolerance)
 const test=(from,to,inherited=[])=>{
  const left=read(from),right=read(to),width=to-from
  const proofs=[]
  let lower=Infinity,reason,priority=0
  for(let i=0;i<pairs.length;i++){
   // A parent span's separation proof holds on every subinterval. Avoid
   // reevaluating that pair when a different pair requests a midpoint.
   const result=inherited[i]===undefined?interval(left[i],right[i],width,limits[i],threshold):{lower:inherited[i]}
   proofs.push(result.lower)
   if(result.reason){
    // Search first between apparently clear samples. A known contact at
    // either endpoint is already reported. Never label that interval safe.
    const clear=[left[i],right[i]].filter(m=>m.status==='sampledClear').length
    const rank=clear===2?3:clear===1?2:1
    if(rank>priority){priority=rank;reason=result.reason}
   }else lower=min(lower,result.lower)
  }
  const mid=(from+to)/2
  if(mid<=from||mid>=to)priority=0
  return {from,to,priority,proofs,...(reason?{reason}:{lower})}
 }
 const initial=progress.length
 const spans=progress.slice(1).map((right,i)=>test(progress[i],right))
 while(progress.length<budget){
  let j=-1
  for(const [i,s] of spans.entries()){
   if(!s.priority)continue
   const best=spans[j]
   if(!best||s.priority>best.priority||s.priority===best.priority&&s.to-s.from>best.to-best.from)j=i
  }
  if(j<0)break
  const {from,to,proofs}=spans[j],mid=(from+to)/2
  read(mid,proofs)
  progress.splice(j+1,0,mid)
  spans.splice(j,1,test(from,mid,proofs),test(mid,to,proofs))
 }
 const separated=[],unresolved=[]
 for(const {from,to,reason,lower} of spans){
  if(reason)unresolved.push({from,to,reason})
  else separated.push({from,to,lower})
 }
 const coverage=limits.map(({arc,...limit},i)=>{
  const evaluated=progress.filter(p=>read(p)[i].method!=='interval-bound').length
  return {a:pairs[i].a,b:pairs[i].b,...limit,evaluated,allSeparated:spans.every(s=>s.proofs[i]!==undefined)}
 })
 const pairTests=coverage.reduce((total,row)=>total+row.evaluated,0)
 return {budget,initial,evaluated:progress.length,pairTests,allSeparated:!unresolved.length,
  budgetReached:progress.length===budget,threshold,separated,unresolved,
  pairs:coverage}
}
