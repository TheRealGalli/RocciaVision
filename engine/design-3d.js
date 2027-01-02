// One recipe for nominal checks, RVP export, preview and particle_video.
import {solid} from './machine/solid.js'
import {deformCloud} from './machine/deform.js'
import {compileBuild} from './machine/build.js'
import {compileReveal} from './machine/reveal.js'
import {restDesign} from './core/design-reference.js'
import {designBending,bendingTransform} from './design-bending.js'
import {stageLoads} from './design-stage-loads.js'
import {designExplode} from './design-explode.js'
import {designAudit} from './design-audit.js'
import {prepareContactMap} from './design-contact-map.js'
import {designBom,stagePage} from './design-bom.js'
import {designBalance} from './design-balance.js'
import {designMass} from './design-mass.js'
import {designMembers} from './design-members.js'
import {compareDesign} from './design-compare.js'
import {tuneDesign} from './design-tune.js'
import {designSection} from './design-section.js'
import {designMotionBalance} from './design-motion-balance.js'
import {designMotionCheck} from './design-motion-check.js'
import {resolveDesignJoints} from './design-joints.js'
import {designValues} from './design-values.js'
import {solveDesign} from './design-solve.js'
import {designChecks} from './design-checks.js'
import {designArea,sampleDesign,checkDesignReference} from './design-surface.js'
import {requireDesign as check,fields,add,mul,designLayout,designBounds,designFrame,nativePoint,nativePart} from './design-geometry.js'

function thinnest({size,radius:r,height:h,innerRadius:ri}){
 return size?Math.min(...size):h?Math.min(h,r-ri,ri||r):2*r
}
function fit(p){
 const common={id:p.part,anchor:p.center}
 if(p.size)return {...common,box:{axes:p.axes,halfSize:mul(p.size,.5)}}
 if(p.height)return {...common,cylinder:{axis:p.axes[1],radius:p.radius,innerRadius:p.innerRadius,halfHeight:p.height*.5}}
}

function compile(design,contacts){
 fields(design,['unit','params','parts','members','constraints','checks','audit','frame','tolerance','referenceParams'],'design')
 const {unit,constraints=[],checks=[],members=[]}=design
 check(['m','cm','mm'].includes(unit),'choose m, cm or mm')
 const {params,value}=designValues(design.params)
 const tolerance=design.tolerance===undefined?1e-9:value(design.tolerance,'tolerance')
 check(tolerance>=0,'expected nonnegative tolerance')
 const layout=designLayout(design.parts,value)
 const {table,equations}=layout
 layout.expand(constraints,'constraints',layout.constrain)
 const {centers,free,conflicts,rank,redundant}=solveDesign([...table.keys()],equations,tolerance)
 for(const {p} of table.values())p.center=centers[p.name]
 // Unanchored components share a provisional origin. Do not mask the
 // missing dimensions with zero-length struts or spurious collisions.
 const constrained=!free.length&&!conflicts.length
 const baseCount=table.size
 if(constrained)designMembers(layout,members)
 const parts=Array.from(table.values(),({p})=>{
  check(thinnest(p)>=1e-9&&p.center.every(v=>Math.abs(v)<=1e9),p.name+' outside dimension range, change units or origin')
  return p
 })
 const measurements=constrained?designChecks(layout,checks,tolerance):[]
 const failed=measurements.filter(m=>!m.pass)
 const contactMap=prepareContactMap(parts,tolerance,contacts)
 const audit=!constrained||design.audit===undefined||design.audit===false?undefined:designAudit(layout,parts,design.audit,tolerance,value,contactMap?.observe)
 const pass=constrained&&!failed.length&&(!audit||audit.pass)
 const bounds=designBounds(parts)
 let reference,requested=constrained?design.frame:undefined
 if(constrained&&design.referenceParams!==undefined){
  const rest=compile(restDesign(design))
  check(rest.report.pass,'reference pose has free axes, conflicts or failed checks')
  reference=rest.native
  checkDesignReference(parts,reference)
  const {center,span}=rest.report.frame
  requested={center,span}
 }
 const frame=designFrame(bounds,unit,requested,value)
 const native=parts.map(p=>nativePart(p,frame))
 const warnings=[]
 if(!constrained)warnings.push('Provisional base parts only. Resolve free axes and conflicts before checking members, poses or clearances.')
 if(native.some(p=>thinnest(p)<.0002))warnings.push('Small features may lose precision in float32. Inspect a smaller assembly.')
 const limit=32
 const report={pass,constrained,unit,params,tolerance,partCount:parts.length,bounds,frame,
  solver:{rank,redundant,freeCount:free.length,conflictCount:conflicts.length,free:free.slice(0,limit),conflicts:conflicts.slice(0,limit)},
  checkCount:measurements.length,failedCount:failed.length,...(audit?{audit}:{}),warnings}
 return {report,parts,baseCount,native,reference,contactMap,layout,measurements,failed,value}
}

export function design3d(args){
 fields(args,['design','detail','tune','section','joints','balance','motionCheck','motionBalance','bom','explode','bending','compare'],'arguments')
 const {detail='model'}=args
 check(['model','summary','full'].includes(detail),'detail must be model, summary or full')
 check(args.explode===undefined||args.joints===undefined,'choose explode or joints')
 if(args.bom?.stages)check(args.explode?.steps,'bom.stages requires explode.steps')
 const paging=stagePage(args)
 if(paging?.result)return paging.result
 const compared=args.compare===undefined?undefined:compareDesign(args,compile)
 const tuned=args.tune===undefined?undefined:tuneDesign(args.design,args.tune,compile,args)
 const design=compared?.design??tuned?.candidate??args.design
 const {report,parts,baseCount,native,contactMap,layout,measurements,failed,value}=compared?.model??compile(design,args.bom?.contacts)
 if(compared){
  report.compare=compared.result
  if(args.compare.apply&&!report.compare.applied){
   report.pass=false
   report.warnings.push('No compared section met all specified limits. The report retains the original dimensions.')
  }
 }
 if(args.bending!==undefined)report.bending=designBending(layout,args.bending,report)
 if(report.constrained&&args.section!==undefined)report.section=designSection(parts,args.section,value)
 if(tuned){
  report.tune=tuned.status
  if(!report.tune.reached)report.pass=false
 }
 const joints=args.explode!==undefined?designExplode(layout,args.explode,value,report,detail==='full'):
  report.constrained&&args.joints!==undefined?resolveDesignJoints(layout,args.joints,report.frame):null
 if(joints&&report.pass)report.set={motion:joints.motion}
 if(args.motionCheck!==undefined)
  report.motionCheck=designMotionCheck(layout,joints?.nominal,args.motionCheck,value,report,detail,measurements)
 const summary=detail==='summary',full=detail==='full'
 const physical=designMass(parts,report,full)
 if(args.explode?.loads&&report.constrained)report.explode.loads=stageLoads(parts,physical,report.explode)
 if(args.balance!==undefined&&args.balance!==false)
  report.balance=designBalance(parts,report,args.balance,value,summary)
 if(args.motionBalance!==undefined&&args.motionBalance!==false)
  report.motionBalance=designMotionBalance(layout,joints?.nominal,parts,physical,args.motionBalance,value,report,detail)
 if(args.bom!==undefined&&args.bom!==false){
  report.bom=designBom(parts,baseCount,physical,report,args.bom,paging)
  if(contactMap)report.bom.contacts=contactMap.finish(layout,joints?.nominal,physical,report)
  // Repeated parts without density should not overwhelm a compact bill.
  if(summary)for(const item of [report.massProperties,report.balance]){
   if(item?.missing?.length>4){
    item.missingCount=item.missing.length
    item.missingTruncated=true
    item.missing=item.missing.slice(0,4)
   }
  }
 }
 const rows=summary?failed:measurements
 report.checks=rows.slice(0,full?2048:summary?8:64)
 if(rows.length>report.checks.length)report.warnings.push('Check list shortened. Use full for all measurements.')
 if(summary){paging?.save(report);return report}
 report.parts=parts.map((p,j)=>{
  const {name,part,center}=p
  const info={name,part,center,pivot:native[j].center,area:designArea(p),...physical[j]}
  if(!full)return info
  const anchors=Object.fromEntries(Array.from(layout.table.get(name).offsets,([key,v])=>{
   const point=add(center,v)
   return [key,{point,pivot:nativePoint(point,report.frame)}]
  }))
  return {...p,...info,anchors}
 })
 if(report.pass){
  report.source={design:structuredClone(design)}
  if(args.bending?.deform){
   bendingTransform(layout,report.frame,report.bending)
   const {deform,samples,variants,forceLimit,...bending}=args.bending
   report.deformedSource={design:structuredClone(design),bending}
  }
  if(full){
   report.fitParts=native.map(fit).filter(Boolean)
   report.fitComplete=report.fitParts.length===parts.length
  }
 }
 return report
}

function checked(source,n){
 fields(source,['design','bending','study','fem'],'source')
 const {report,native,reference,failed,layout}=compile(source.design)
 if(!report.pass){
  const cause=report.solver.conflicts[0]?.label??report.solver.free[0]?.parts[0]??failed[0]?.label??'audit'
  throw Error('design_3d: unresolved constraints or failed checks at '+cause+', inspect design_3d before sampling')
 }
 check(n===undefined||n>=native.length,'expected at least one sample for each design part')
 let transform,deform
 if(source.fem!==undefined){
  fields(source.fem,['mesh','amplify'],'fem')
  check(source.bending===undefined,'use one displacement model, fem or bending')
  const {mesh,amplify=1}=source.fem
  const solution=solid(mesh)
  check(Number.isFinite(amplify)&&amplify>=0,'fem.amplify must be nonnegative')
  check(n===undefined||n<=1e6&&n*mesh.cells.length<=32e6,'fem point-cell budget exceeded')
  const {center,scale,metresPerUnit}=report.frame
  const display={scale:1/metresPerUnit,origin:center.map(x=>x*scale*metresPerUnit),amplify}
  deform=rows=>deformCloud(rows,mesh,solution,display)
 }
 if(source.bending!==undefined){
  fields(source.bending,['part','axis','loadAxis','support','forceN','youngGPa','uniformNPerM','selfWeight'],'source.bending')
  transform=bendingTransform(layout,report.frame,designBending(layout,source.bending,report))
 }
 if(source.study!==undefined){
  const study=source.study
  fields(study,['progress','stages','reveal'],'study')
  check((study.stages===undefined)!==(study.reveal===undefined),'study needs stages or reveal')
  check(Number.isFinite(study.progress)&&study.progress>=0&&study.progress<=1,'study.progress must be in [0,1]')
  if(study.reveal!==undefined)check(n===undefined||n<=1000000,'reveal supports up to 1000000 points')
  // Validate stage IDs and options in planning without allocating the whole cloud.
  const sample=new Float32Array(native.length*12)
  native.forEach((p,i)=>{sample[12*i+11]=p.part})
  applyStudy(sample,study)
 }
 return {native,reference,transform,deform}
}

function applyStudy(points,study){
 if(study===undefined)return points
 return study.stages!==undefined ? compileBuild(points,study.stages)(study.progress)
  : compileReveal(points,study.reveal)(study.progress)
}

// Also used during planning, when no model buffer exists yet.
export function validateDesignSource(source,n){
 checked(source,n)
}

export function designCloud(source,n){
 const {native,reference,transform,deform}=checked(source,n)
 const rows=sampleDesign(native,n,reference,transform)
 return applyStudy(deform?deform(rows):rows,source.study)
}
