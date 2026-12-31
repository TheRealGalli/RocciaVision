// One discrete design variable, one member and one load case. Keep just
// the baseline and the current lightest solution, not every assembly.
import {fields,requireDesign as check} from './design-geometry.js'
import {designKey} from './design-key.js'
import {checkDesignReference} from './design-surface.js'
import {designBending,displacementBoundMm} from './design-bending.js'
import {probeSweep} from './design-motion-check.js'

const metrics={maxMassKg:'massKg',maxDeflectionMm:'maxDeflectionMm',maxStressMPa:'maxStressMPa'}
const exceeds=(x,max)=>x>max&&x-max>16*Number.EPSILON*Math.max(x,max)

// A changed threshold can be evaluated from the previous measurements.
// Only one small plain-data table survives a call. Never retain a layout,
// model or caller-owned row. Counters stay outside the public response.
let previous,solves=0,hits=0
export function comparisonCacheInfo(){return {solves,hits}}

function classify(raw,limits){
 const row={...raw,failed:raw.failed.slice()}
 if(row.failed.includes('placement'))return row
 for(const [key,metric] of Object.entries(metrics)){
  if(limits[key]!==undefined&&row[metric]!==null&&exceeds(row[metric],limits[key]))row.failed.push(key)
 }
 if(limits.minLoadedGap!==undefined&&
   (row.loadedGapLower===null||row.loadedGapLower<=0||row.loadedGapLower<limits.minLoadedGap)){
  row.failed.push('minLoadedGap')
  row.status='unresolved'
 }
 if(row.status!=='unresolved'&&row.failed.length)row.status='outsideLimits'
 return row
}

export function compareDesign(args,compile){
 const {design,bending,compare}=args
 fields(compare,['param','values','check','apply','minLoadedGap',...Object.keys(metrics)],'compare')
 const {param,values,check:index,apply=false}=compare
 check(typeof param==='string'&&design?.params&&Object.hasOwn(design.params,param)&&
  Number.isFinite(design.params[param]),'compare.param needs a numeric input parameter')
 check(Array.isArray(values)&&values.length>=1&&values.length<=12&&Array.from(values).every(Number.isFinite)&&
  new Set(values).size===values.length,'compare.values needs 1..12 distinct numbers')
 check(typeof apply==='boolean','compare.apply needs a boolean')
 check(bending&&bending.variants===undefined,'compare needs bending with one material, without bending.variants')
 check(args.tune===undefined,'choose compare or tune')
 const sweep=index==='sweep'
 check(index===undefined||sweep||Number.isInteger(index)&&index>=0,'compare.check needs a check index or sweep')
 check(sweep?args.motionCheck?.sweep===true:args.motionCheck===undefined,
  'compare motion needs check:"sweep" and motionCheck.sweep:true')
 const limits={},loaded=compare.minLoadedGap!==undefined
 if(loaded){
  check(index!==undefined&&Number.isFinite(compare.minLoadedGap)&&compare.minLoadedGap>=0,
    'compare.minLoadedGap needs a check and a nonnegative finite minimum')
  limits.minLoadedGap=compare.minLoadedGap
 }
 for(const key of Object.keys(metrics))if(compare[key]!==undefined){
  check(Number.isFinite(compare[key])&&compare[key]>=0,'compare.'+key+' needs a nonnegative finite limit')
  limits[key]=compare[key]
 }
 check(Object.keys(limits).length,'compare needs a mass, stress, deflection or loaded gap limit')
 const {samples,deform,forceLimit,...load}=bending
 const solve=d=>{
  solves++
  const model=compile(d,args.bom?.contacts)
  const {report,parts,measurements}=model
  check(parts.length<=64&&measurements.length<=128&&
    report.solver.rank+report.solver.redundant<=512,'compare limit is 64 parts, 128 checks, 512 equations')
  return model
 }
 const key=designKey({design,bending:load,param,values,loaded,...(index!==undefined?{index}:{}),
  ...(sweep?{motionCheck:args.motionCheck,...(args.explode===undefined?{joints:args.joints}:{explode:args.explode})}:{})})
 const cached=key&&previous?.key===key?previous.rows:null
 if(cached)hits++
 const initial=cached?null:solve(design)
 let baseline=initial?.report.constrained?initial.parts:null
 let signature,best=null
 function measure(x,model){
  const {parts,report,layout,measurements,failed:checks,value}=model
  const row={value:x,massKg:null,totalForceN:null,maxDeflectionMm:null,maxStressMPa:null,
   ...(index!==undefined?{checkValue:null}:{}),status:'unresolved',failed:[]}
  const {failed}=row
  if(!report.constrained){failed.push('placement');return row}
  if(baseline)checkDesignReference(parts,baseline)
  else baseline=parts
  const beam=designBending(layout,load,report)
  for(const key of ['massKg','totalForceN','maxDeflectionMm','maxStressMPa'])row[key]=beam[key]
  let unknown=beam.massKg===null
  if(unknown)failed.push('density')
  if(checks.length){
   failed.push('checks')
   row.failedCount=checks.length
   row.firstFailed=checks[0].label
   if(checks.some(m=>m.value===null||m.method==='separation-bound'))unknown=true
  }
  if(report.audit&&!report.audit.pass){
   failed.push('audit')
   if(report.audit.uncertain)unknown=true
  }
  if(index!==undefined){
   let id,partial=false
   if(sweep){
    const trial=probeSweep(args,layout,value,report)
    if(loaded)check(trial.pairs.every(({a,b})=>a===beam.part||b===beam.part),
      'compare.minLoadedGap needs the beam in every sweep pair')
    id=trial.id
    row.checkValue=trial.sweep.minimum?.gap??null
    row.sweepStatus=trial.sweep.status
    if(trial.sweep.status!=='clear')failed.push('sweep')
    if(trial.sweep.unresolved){partial=true;unknown=true}
   }else{
    const m=measurements[index]
    check(m,'compare.check outside the expanded checks')
    if(loaded)check((m.kind==='gap'||m.kind==='clearance')&&
      (m.a===beam.part||m.b===beam.part)&&m.a!==m.b,
      'compare.minLoadedGap needs a gap or clearance between the beam and another part')
    id=JSON.stringify([m.label,m.kind,m.a,m.b])
    row.checkValue=m.value
    if(m.method==='separation-bound')row.lowerBound=true
   }
   check(!signature||id===signature,'compare check changed identity')
   signature=id
   if(loaded){
    row.displacementBoundMm=displacementBoundMm(beam)
    const unitMm={mm:1,cm:10,m:1000}[report.unit]
    // A lower bound below the target cannot establish a collision.
    // Never use a partial or negative nominal distance as a guarantee.
    row.loadedGapLower=row.checkValue===null||row.checkValue<0||partial?
      null:row.checkValue-row.displacementBoundMm/unitMm
   }
  }
  if(!unknown)row.status=failed.length?'outsideLimits':'withinLimits'
  return row
 }
 const raw=cached??[]
 const rows=values.map((x,i)=>{
  const candidate=x===design.params[param]?design:{...design,params:{...design.params,[param]:x}}
  let model
  if(!cached){
   try{
    model=candidate===design?initial:solve(candidate)
    raw.push(measure(x,model))
   }catch(e){throw Error('design_3d: compare.values['+i+'] '+e.message)}
  }
  const row=classify(raw[i],limits)
  if(row.status==='withinLimits'&&(!best||row.massKg<best.row.massKg))
    best={row,model,candidate}
  return row
 })
 if(key&&!cached)previous={key,rows:raw}
 const applied=apply&&best!==null
 const selected=applied?best.candidate:design
 return {design:selected,model:cached?solve(selected):applied?best.model:initial,
  result:{param,part:bending.part,unit:design.unit,limits,...(index!==undefined?{check:index}:{}),
   rows,lightest:best?.row.value??null,applied}}
}
