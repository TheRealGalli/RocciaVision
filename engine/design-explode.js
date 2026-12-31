// Exploded assembly in nominal units. Each island translates as a whole.
// The rest geometry, solved constraints and material IDs remain untouched.
import {explosionPath} from './design-explode-path.js'
import {explosionOrder} from './design-explode-order.js'
import {basis,designBounds,fields,requireDesign as check} from './design-geometry.js'
import {resolveDesignJoints} from './design-joints.js'

function warn(report,path){
 if(path.blocked)report.warnings.push('Exploded path crosses other parts. Inspect explode.path.first.')
 if(path.unresolved)report.warnings.push('Some exploded paths are unresolved. Inspect explode.path.unknown.')
}

// The continuous solver operates on one translation over [0,1]. Expose
// the same timeline as the native particle motion, including both walls
// when a pin crosses a hollow cylinder.
function retime(path,step,n){
 const at=t=>(step+t)/n
 const {first,unknown}=path
 if(first){
   first.step=step
   first.enter=at(first.enter)
   first.exit=at(first.exit)
   if(first.intervals)first.intervals=first.intervals.map(pair=>pair.map(at))
 }
 if(unknown)unknown.step=step
 return path
}

// The recipe always describes extraction from the solved rest pose.
// Keep the original poses intact, especially when reversing a long
// stroke would otherwise lose the final centre to cancellation.
function displaced(part,k,travel){
 const center=part.center.slice()
 center[k]+=travel
 check(Math.abs(center[k])<=1e9,'explode step outside dimension range, change units or origin')
 return {...part,center}
}

function stagePlan(layout,options,value,report){
 fields(options,['steps','order','assemble','loads'],'explode')
 check(options.loads===undefined||typeof options.loads==='boolean','explode.loads needs a boolean')
 const {steps}=options
 check(Array.isArray(steps)&&steps.length>=1&&steps.length<=32,'explode.steps needs 1..32 stages')
 const n=steps.length,auto=options.order==='auto'
 const order=auto||options.order===undefined?Array.from(steps,(_,i)=>i):options.order
 check(Array.isArray(order)&&order.length===n&&new Set(order).size===n&&
   Array.from(order).every(i=>Number.isInteger(i)&&i>=0&&i<n),'explode.order needs auto or a permutation of zero-based step indices')
 const used=new Set()
 const plan=Array.from(order,index=>{
   const row=steps[index],label='explode.steps['+index+']'
   fields(row,['parts','axis','travel'],label)
   const {parts,axis}=row,k=['x','y','z'].indexOf(axis)
   check(k>=0,label+'.axis needs x, y or z')
   const travel=value(row.travel,label+'.travel')
   check(travel!==0,label+'.travel must be nonzero')
   check(Array.isArray(parts)&&parts.length&&parts.length+used.size<=32,'explode needs 1..32 moving parts in total')
   for(const name of parts){
     check(typeof name==='string'&&!used.has(name)&&(!report.constrained||layout.table.has(name)),
       label+' needs known part names used once across steps')
     used.add(name)
   }
   return {index,parts:parts.slice(),k,travel,shift:basis[k].map(v=>v?travel:0)}
 })
 return plan
}

function stageMotion(sequence,layout,frame,assemble){
 const n=sequence.length,joints=[]
 for(const [i,{parts,shift}] of sequence.entries()){
   const drive=(assemble?'1-':'')+'clamp('+n+'*p-'+i+',0,1)'
   for(const part of parts)joints.push({part,shift,drive})
 }
 const resolved=resolveDesignJoints(layout,joints,frame)
 // Members of a stage always translate together. The ramp metadata
 // stays local, separate from the public particle expressions.
 for(const [i,{parts}] of sequence.entries()){
   const stage={from:i/n,to:(i+1)/n,rate:n,assemble}
   for(const name of parts)resolved.nominal.get(name).stage=stage
 }
 return resolved
}

// Inverse dimension probes use the same commands as the final motion.
// Their objective only needs selected pairs, not all assembly paths.
export function stagedProbe(layout,options,value,report){
 check(options?.steps!==undefined&&options.order!=='auto','sweep trial needs explode.steps with fixed order')
 const sequence=stagePlan(layout,options,value,report)
 if(options.assemble)sequence.reverse()
 return stageMotion(sequence,layout,report.frame,options.assemble).nominal
}

function staged(layout,options,value,report,full){
 const plan=stagePlan(layout,options,value,report)
 const n=plan.length,auto=options.order==='auto'
 if(!report.constrained){
   report.explode={status:'unresolved',reason:'unresolvedPlacement'}
   return null
 }
 const pose=new Map(Array.from(layout.table,([name,{p}])=>[name,p]))
 const path={tested:0,blocked:0,unresolved:0}
 const ordering=auto?explosionOrder(plan,pose,report.tolerance):null
 const sequence=auto?ordering.order.map(i=>plan[i]):plan
 const {assemble}=options
 if(assemble){
   // Start with every group already extracted. Recompute the earliest
   // collision from this side: it may be a different obstacle or wall.
   for(const {parts,k,travel} of sequence)for(const name of parts)
     pose.set(name,displaced(pose.get(name),k,travel))
   sequence.reverse()
 }
 const output=sequence.map(({index,parts,k,travel,shift},step)=>{
   if(assemble){
     travel=-travel
     shift=shift.map(v=>v?-v:0)
   }
   const moving=parts.map(name=>pose.get(name))
   for(const part of parts)pose.delete(part)
   // Only the moving group and its complement have relative motion.
   // Bounds are linear in the assembly size times the moving part count.
   const rows=[{parts:moving,travel},{parts:Array.from(pose.values()),travel:0}]
   const result=retime(explosionPath(rows,k,report.tolerance),step,n)
   for(const key of ['tested','blocked','unresolved'])path[key]+=result[key]
   if(result.first&&!path.first)path.first=result.first
   if(result.unknown&&!path.unknown)path.unknown=result.unknown
   for(const p of moving)pose.set(p.name,assemble?layout.table.get(p.name).p:displaced(p,k,travel))
   const row={index,parts,shift,from:step/n,to:(step+1)/n,path:result}
   if(assemble){
     row.ids=moving.map(p=>p.part)
     if(full)row.centers=moving.map(p=>({start:p.center.slice(),end:pose.get(p.name).center.slice()}))
   }
   return row
 })
 path.status=path.blocked?'interference':path.unresolved?'unresolved':path.tested?'clear':'stationary'
 const resolved=stageMotion(sequence,layout,report.frame,assemble)
 report.explode={unit:report.unit,stepCount:n,movingCount:resolved.motion.length,steps:output,path}
 if(assemble){
   report.explode.assemble=true
   report.explode.assemblyOrder=output.map(row=>row.index)
 }
 if(auto)report.explode.ordering={status:path.status,...ordering}
 warn(report,path)
 return resolved
}

export function designExplode(layout,options,value,report,full=false){
 check(options?.assemble===undefined||typeof options.assemble==='boolean','explode.assemble needs a boolean')
 if(options?.steps!==undefined)return staged(layout,options,value,report,full)
 fields(options,['axis','gap','fixed','groups','assemble'],'explode')
 const {axis='y',groups=[],fixed,assemble}=options
 const k=['x','y','z'].indexOf(axis)
 check(k>=0,'explode.axis needs x, y or z')
 const gap=value(options.gap,'explode.gap')
 check(gap>0,'explode.gap must be positive')
 check(Array.isArray(groups)&&groups.length<=128,'explode.groups needs up to 128 lists of names')
 if(!report.constrained){
   report.explode={status:'unresolved',reason:'unresolvedPlacement'}
   return null
 }
 const used=new Set(),rows=[]
 function append(names){
   const parts=Array.from(names,name=>{
     check(layout.table.has(name)&&!used.has(name),'explode needs a known part used once: '+name)
     used.add(name)
     return layout.table.get(name).p
   })
   const {lo,hi}=designBounds(parts)
   const id=Math.min(...parts.map(p=>p.part))
   rows.push({parts,lo:lo[k],hi:hi[k],mid:(lo[k]+hi[k])/2,id,travel:0})
 }
 for(const names of groups){
   check(Array.isArray(names)&&names.length>=2&&names.length<=256,'explode.groups needs lists of 2..256 names')
   append(names)
 }
 for(const name of layout.table.keys())if(!used.has(name))append([name])
 rows.sort((a,b)=>a.mid-b.mid||a.id-b.id)
 const base=fixed===undefined?0:rows.findIndex(g=>g.parts.some(p=>p.name===fixed))
 check(base>=0,'explode.fixed needs a part name')
 // Add only missing clearance. Preserve larger gaps and the order on
 // either side of the fixed group, even when projections initially overlap.
 for(const sign of [-1,1])for(let i=base+sign;rows[i];i+=sign){
   const row=rows[i],prev=rows[i-sign]
   const space=sign>0?row.lo-prev.hi:prev.lo-row.hi
   row.travel=prev.travel+sign*Math.max(0,gap-space)
   check(Math.abs(row.travel)<=1e9,'explode travel exceeds numeric range')
 }
 const joints=[]
 const output=rows.map(({parts,travel})=>{
   const shift=basis[k].map(v=>v?travel:0)
   if(travel)for(const p of parts)joints.push({part:p.name,shift,drive:assemble?'1-p':'p'})
   return {parts:parts.map(p=>p.name),shift:assemble?shift.map(v=>v?-v:0):shift}
 })
 check(joints.length<=32,'explode exceeds 32 moving parts, group parts around the fixed assembly')
 if(assemble)for(const row of rows)if(row.travel){
   row.parts=row.parts.map(p=>displaced(p,k,row.travel))
   row.travel=-row.travel
 }
 report.explode={...(assemble?{assemble:true}:{}),axis,gap,unit:report.unit,fixed:fixed??rows[base].parts[0].name,
   groupCount:rows.length,movingCount:joints.length,groups:output,path:explosionPath(rows,k,report.tolerance)}
 warn(report,report.explode.path)
 return joints.length?resolveDesignJoints(layout,joints,report.frame):{motion:[],nominal:new Map()}
}
