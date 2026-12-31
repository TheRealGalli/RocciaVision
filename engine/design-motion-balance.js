// Treat each sampled assembly as locked at that pose. No integration of
// forces, no persistence of contacts and no inference between poses.
import {fields,requireDesign as check} from './design-geometry.js'
import {poseAt,poseGrid} from './design-poses.js'
import {movingCenter} from './design-mass.js'
import {supportPlane,supportBalance} from './design-balance.js'

export function designMotionBalance(layout,nominal,parts,rows,options,value,report,detail){
 const opts=options===true?{}:options
 fields(opts,['samples','progress','floor','tolerance'],'motionBalance')
 const progress=poseGrid(opts,'motionBalance',5,17)
 const plane=supportPlane({floor:report.balance?.floor,tolerance:report.balance?.tolerance,...opts},
  report,value,'motionBalance')
 if(report.constrained)check(nominal,'motionBalance needs joints')
 // Never transfer the static audit to a new pose. The additive mass model
 // counts every declared solid once, even if it intersects another one.
 const fixed=!report.pass||!report.massProperties?.complete
  ?supportBalance(parts,report,plane,true):null
 const centerAt=fixed?null:movingCenter(parts,rows,report.unit)
 function measure(p){
  if(fixed)return fixed
  const pose=poseAt(layout,nominal,p,'motionBalance')
  const posed=parts.map(part=>pose(part.name))
  const massProperties={complete:true,centerOfMass:centerAt(posed),overlapCheck:'notChecked'}
  return supportBalance(posed,{...report,massProperties},plane,true)
 }
 const counts={inside:0,edge:0,outside:0,unresolved:0}
 const observations=[],reasons=new Map()
 let minimumObserved=null,firstSampledOutside=null
 for(const p of progress){
  const sample=measure(p)
  const {status,margin,projection,centerHeight,contactCount,reason}=sample
  counts[status]++
  const point={p,margin,status,projection}
  if(status==='unresolved'){
   if(!reasons.has(reason))reasons.set(reason,[])
   reasons.get(reason).push(p)
  }else{
   if(!minimumObserved||margin<minimumObserved.margin)minimumObserved=point
   if(status==='outside')firstSampledOutside??=point
  }
  if(detail==='summary')continue
  const row={...point,centerHeight,contactCount,reason}
  if(detail==='full'){
   const {nearest,outward,tip,effectiveTolerance,issues,issueCount}=sample
   Object.assign(row,{nearest,outward,tip,effectiveTolerance,issues,issueCount})
  }
  observations.push(row)
 }
 const status=counts.outside?'outside':counts.unresolved?'unresolved':counts.edge?'edge':'inside'
 const result={model:'quasiStatic',gravity:'-Y',continuous:false,unit:report.unit,...plane,
  overlapCheck:'notChecked',status,progress,counts,minimumObserved,firstSampledOutside,
  unresolved:Array.from(reasons,([reason,progress])=>({reason,progress}))}
 if(detail!=='summary')result.observations=observations
 return result
}
