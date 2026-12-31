// Nominal bill of materials. A member can have the same solid as a regular
// part, but only members carry a cut length along their local Y.
import {createHash} from 'node:crypto'
import {fields,requireDesign as check} from './design-geometry.js'
import {boxSurfaces} from './design-box-surfaces.js'
import {sum} from './design-mass.js'
import {designKey} from './design-key.js'

const ascending=(a,b)=>a-b
function solid(p){
 if(p.size)return {shape:'box',size:p.size.slice().sort(ascending)}
 if(!p.height)return {shape:'sphere',radius:p.radius}
 if(p.innerRadius)return {shape:'tube',radius:p.radius,innerRadius:p.innerRadius,height:p.height}
 return {shape:'cylinder',radius:p.radius,height:p.height}
}

// Limit only grouping keys to 15 significant digits. This absorbs small
// differences such as 0.1+0.2 versus 0.3. Never quantize mass or totals.
function key(geometry){
 return JSON.stringify(geometry,(_,v)=>typeof v==='number'?v.toPrecision(15):v)
}

// Group numbers are local to a resolved bill. A change to an earlier run
// can also reassign implicit RVP IDs. Guard references across pages without
// a second solve or a mutable history of previous designs. Include the
// complete rest geometry (not the rounded grouping keys), independent of
// the requested page, detail level and optional diagnostics.
function billRevision(parts,baseCount,{unit,tolerance,frame}){
 const rows=parts.map(p=>[p.name,p.part,p.size,p.radius,p.height,p.innerRadius,
  p.density,p.center,p.axes])
 const data=[unit,tolerance,frame.center,frame.span,baseCount,rows]
 return 'b1-'+createHash('sha256').update(JSON.stringify(data)).digest('base64url')
}

// Use the resolved sequence, including automatic order and reversal.
// The full bill has assigned all group IDs even if the caller only
// requested one page. No contact or motion calculation is repeated.
function stageBill(parts,physical,plan,bill,option){
 const direction=plan.assemble?'assemble':'extract'
 const steps=plan.steps.map(s=>[s.index,s.parts,s.shift])
 const revision='s1-'+createHash('sha256').update(JSON.stringify([bill,direction,steps])).digest('base64url')
 checkStageRevision(option,revision)
 const remaining=new Map(parts.map((p,i)=>[p.name,{id:p.part,group:physical[i].bomGroup}]))
 function items(entries){
   const groups=new Map()
   for(const {id,group} of entries){
     if(!groups.has(group))groups.set(group,{group,quantity:0,ids:[]})
     const row=groups.get(group)
     row.quantity++
     row.ids.push(id)
   }
   return Array.from(groups.values())
 }
 const rows=plan.steps.map(({index,parts,from,to,shift,path},step)=>{
   const moving=parts.map(name=>{
     const entry=remaining.get(name)
     remaining.delete(name)
     return entry
   })
   return {step,index,from,to,shift:shift.slice(),status:path.status,items:items(moving)}
 })
 return {revision,direction,status:plan.path.status,fixed:items(remaining.values()),rows}
}

function checkStageRevision(option,revision){
 check(option===true||option.revision===revision,
   'bom.stages.revision is stale or invalid, refresh the plan with bom.stages:true')
}
function checkRevision(option,revision){
 check(option===undefined||option===revision,
  'bom.revision is stale or invalid, restart at offset 0 without revision and refresh part and group references')
}

function billOptions(options){
 const opts=options===true?{}:options
 fields(opts,['offset','limit','surface','contacts','revision','stages'],'bom')
 const {offset=0,limit=16,surface=false,stages=false}=opts
 if(typeof stages!=='boolean'){
   fields(stages,['revision'],'bom.stages')
   check(typeof stages.revision==='string'&&stages.revision.length>0,'bom.stages needs true or {revision}')
 }
 check(typeof surface==='boolean','bom.surface needs a boolean')
 check(Number.isInteger(limit)&&limit>=1&&limit<=32,'bom.limit needs 1..32 groups')
 check(Number.isInteger(offset)&&offset>=0&&offset<=256,'bom.offset needs 0..256')
 return {offset,limit,surface,stages,revision:opts.revision}
}

// Keep one bounded, isolated summary for pagination. Page numbers and
// guards are projections, not part of the assembly key. A change to a
// fixed obstacle must invalidate even an otherwise identical motion.
let lastPage,hits=0
export function stagePageHits(){return hits}
export function stagePage(args){
 if(args.detail!=='summary'||!args.bom?.stages||!args.explode?.steps||
    Object.keys(args).some(k=>!['detail','design','explode','bom'].includes(k))||
    args.bom.contacts!==undefined||args.bom.surface||!designKey(args))return
 const {offset,limit,revision,stages}=billOptions(args.bom)
 const key=designKey([args.design,args.explode])
 if(!key)return
 if(lastPage?.key===key){
   const {summary,groups}=lastPage
   checkRevision(revision,summary.bom.revision)
   checkStageRevision(stages,summary.bom.stages.revision)
   const result=structuredClone({...summary,bom:{...summary.bom,offset,limit,
     nextOffset:offset+limit<groups.length?offset+limit:null,groups:groups.slice(offset,offset+limit)}})
   Object.freeze(result.params)
   hits++
   return {result}
 }
 return {save(summary){
   if(!this.groups)return
   const entry={key,summary:{...summary,bom:{...summary.bom,groups:[]}},groups:this.groups}
   if(Buffer.byteLength(JSON.stringify(entry))<=65536)lastPage=structuredClone(entry)
 }}
}

export function designBom(parts,baseCount,physical,report,options,paging){
 const {offset,limit,revision:guard,surface,stages}=billOptions(options)
 const {unit,massProperties}=report
 if(!report.constrained)return {unit,status:'unresolved',reason:'unresolvedPlacement'}
 const revision=billRevision(parts,baseCount,report)
 checkRevision(guard,revision)
 const scale={mm:.001,cm:.01,m:1}[unit]**3
 const groups=new Map(),lengths=[]
 for(const [i,p] of parts.entries()){
  const geometry=solid(p),density=p.density??null
  const signature=key(geometry)+'/'+density
  if(!groups.has(signature)){
   groups.set(signature,{id:groups.size+1,...geometry,density,example:{name:p.name,part:p.part},
    volumes:[],cuts:new Map()})
  }
  const group=groups.get(signature)
  physical[i].bomGroup=group.id
  group.volumes.push(physical[i].volume*scale)
  if(i<baseCount)continue
  const length=p.size?p.size[1]:p.height
  const cut=p.size?{length,section:[p.size[0],p.size[2]].sort(ascending)}:{length}
  const code=key(cut)
  if(!group.cuts.has(code))group.cuts.set(code,{...cut,lengths:[]})
  group.cuts.get(code).lengths.push(length)
  lengths.push(length)
 }
 const total=values=>sum(values,v=>v)
 const describe=({volumes,cuts,...group})=>{
  const volumeM3=total(volumes)
  const mass=group.density===null?null:sum(volumes,v=>v*group.density)
  const row={...group,quantity:volumes.length,volumeM3,mass}
  if(cuts.size)row.cuts=Array.from(cuts.values(),({lengths,...cut})=>({
   ...cut,quantity:lengths.length,totalLength:total(lengths)}))
  return row
 }
 const rows=Array.from(groups.values())
 if(paging)paging.groups=rows.map(describe)
 const page=paging?paging.groups.slice(offset,offset+limit):rows.slice(offset,offset+limit).map(describe)
 const mass=massProperties?.mass??null
 const missingDensityCount=massProperties?.complete?0:massProperties?.missing?.length??parts.length
 return {status:'nominal',unit,revision,groupCount:groups.size,offset,limit,
  ...(stages?{stages:stageBill(parts,physical,report.explode,revision,stages)}:{}),
  ...(surface?{surface:boxSurfaces(parts,physical,page,unit)}:{}),
  nextOffset:offset+limit<groups.size?offset+limit:null,
  totals:{quantity:parts.length,memberCount:lengths.length,memberLength:total(lengths),
   volumeM3:massProperties?.sumVolumeM3??sum(physical,p=>p.volume*scale),
   missingDensityCount,knownMass:mass??massProperties?.known?.mass??null,mass},
  groups:page}
}
