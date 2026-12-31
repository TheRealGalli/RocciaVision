// One-dimensional inverse dimensioning. A sign change narrows the search,
// but only a measured residual can establish that a target was reached.
import {fields,requireDesign as check} from './design-geometry.js'
import {checkDesignReference} from './design-surface.js'
import {probeInsertion,probeSweep} from './design-motion-check.js'

export function tuneDesign(design,tune,compile,args){
 fields(tune,['param','range','check','target','epsilon'],'tune')
 const {param,range,check:index,target,epsilon=1e-9}=tune
 check(typeof param==='string'&&design?.params&&Object.hasOwn(design.params,param)&&
  Number.isFinite(design.params[param]),'tune.param needs a numeric input parameter')
 check(Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]<range[1],
  'tune.range needs increasing numbers')
 const sweep=index==='sweep',insertion=index==='insertion'
 if(insertion)check(target>=0&&Number.isInteger(args.motionCheck?.insertion)&&
    (args.explode!==undefined||args.joints!==undefined),
   'tune insertion needs motionCheck.insertion, joints or explode.steps and a nonnegative target')
 if(sweep)check(target>=0&&args.motionCheck?.sweep===true&&(args.explode!==undefined||args.joints!==undefined),
   'tune sweep needs motionCheck.sweep:true, joints or explode.steps and a nonnegative target')
 check((sweep||insertion||Number.isInteger(index)&&index>=0)&&Number.isFinite(target)&&Number.isFinite(epsilon)&&epsilon>0,
  'tune needs a check index, numeric target and positive epsilon')
 // The audit, frame and pose pairing are checked only on the final candidate.
 const {audit,frame,referenceParams,...trial}=design
 const candidate=x=>({...design.params,[param]:x})
 let baseline,signature,evaluations=0
 function probe(x){
  const {parts,report,measurements,layout,value}=compile({...trial,params:candidate(x)})
  evaluations++
  check(parts.length<=64&&measurements.length<=128&&
    report.solver.rank+report.solver.redundant<=512,'tune limit is 64 parts, 128 checks, 512 equations')
  check(!report.solver.freeCount&&!report.solver.conflictCount,'tune needs resolved positions throughout the interval')
  if(baseline)checkDesignReference(parts,baseline)
  else baseline=parts
  if(insertion){
   const fit=probeInsertion(args,layout,value,report,measurements)
   check(fit.guaranteed?.length&&fit.minimum,'tune insertion needs supported motion and guaranteed engagement')
   const id=JSON.stringify([fit.a,fit.b,measurements[fit.check].label])
   check(!signature||id===signature,'tune insertion changed identity')
   signature=id
   const measured=fit.minimum.gap
   return {x,measured,residual:measured-target}
  }
  if(sweep){
   const {sweep:result,id}=probeSweep(args,layout,value,report)
   check(!result.unresolved&&result.minimum,'tune sweep needs supported motion and pairs')
   check(!signature||id===signature,'tune sweep pairs changed identity')
   signature=id
   const measured=result.minimum.gap
   return {x,measured,residual:measured-target}
  }
  const m=measurements[index]
  check(m&&m.value!==null&&m.method!=='separation-bound','tune needs a measurable check, not a separation bound')
  check(m.kind!=='clearance'||(target>=0&&m.value>=0),'tune clearance requires separated or touching parts')
  const id=[m.label,m.a,m.b,m.kind].join('|')
  check(!signature||id===signature,'tune check changed identity')
  signature=id
  return {x,measured:m.value,residual:m.value-target}
 }
 let low=probe(range[0]),high=probe(range[1])
 const endpoints=[low.measured,high.measured]
 const distance=p=>Math.abs(p.residual)
 let best=distance(low)<=distance(high)?low:high
 const bracketed=Math.sign(low.residual)!==Math.sign(high.residual)
 for(let i=0;bracketed&&distance(best)>epsilon&&i<56;i++){
  const x=(low.x+high.x)/2
  if(x===low.x||x===high.x)break
  const mid=probe(x)
  if(distance(mid)<distance(best))best=mid
  if(Math.sign(low.residual)===Math.sign(mid.residual))low=mid
  else high=mid
 }
 const reached=distance(best)<=epsilon
 return {candidate:{...design,params:candidate(best.x)},status:{
  param,check:index,target,epsilon,range:[...range],endpoints,evaluations,reached,
  value:best.x,measured:best.measured,residual:best.residual,
  ...(!reached?{reason:bracketed?'target residual above epsilon':'target not bracketed'}:{})
 }}
}
