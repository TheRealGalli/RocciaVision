// Sweep inflated world bounds before asking for actual solid clearances.
// Retain counts, not a quadratic list of successful comparisons.
import {basis,fields,requireDesign as check,support} from './design-geometry.js'
import {designContact} from './design-contact.js'

export function designAudit(layout,parts,options,tolerance,value,observe){
 const opts=options===true?{}:options
 fields(opts,['min','ignore'],'audit')
 const {min=0,ignore=[]}=opts,minimum=value(min,'audit.min')
 check(minimum>=0,'audit.min must be nonnegative')
 const ignored=new Set()
 const key=(a,b)=>a<b?a+'|'+b:b+'|'+a
 layout.expand(ignore,'audit.ignore',r=>{
  fields(r,['a','b'],'audit.ignore')
  check(r.a!==r.b&&layout.table.has(r.a)&&layout.table.has(r.b),'audit.ignore needs two distinct part names')
  ignored.add(key(r.a,r.b))
 })
 const pairs=parts.length*(parts.length-1)/2-ignored.size
 let tested=0,violations=0,uncertain=0,touching=0
 const issues=[]
 scanContacts(parts,tolerance,observe,{minimum,ignored,key,record(a,b,measurement){
   tested++
   const {gap,method}=measurement
   const bound=method==='separation-bound'
   if(!bound&&Math.abs(gap)<=tolerance)touching++
   if(gap!==null&&gap>=minimum-tolerance)return
   if(bound)uncertain++
   else violations++
   if(issues.length<32)issues.push({a:a.name,b:b.name,gap,method,uncertain:bound})
 }})
 return {pass:!violations&&!uncertain,min:minimum,pairs,ignored:ignored.size,tested,touching,violations,uncertain,issues,
  truncated:issues.length<violations+uncertain}
}

// Share the sweep and the narrow-phase result when a rest-pose graph and
// an audit are both requested. Audit clearance and exclusions remain local
// to the audit. The contact graph uses only the geometric tolerance.
export function scanContacts(parts,tolerance,observe,audit){
 const list=parts.map(p=>{
  const h=basis.map(n=>support(p,n))
  return {p,h,start:p.center[0]-h[0],end:p.center[0]+h[0]}
 }).sort((a,b)=>a.start-b.start)
 const margin=tolerance+(audit?.minimum??0)
 for(let i=0;i<list.length;i++){
  const a=list[i]
  for(let j=i+1;j<list.length;j++){
   const b=list[j]
   if(b.start>a.end+margin)break
   const dy=Math.abs(a.p.center[1]-b.p.center[1]),hy=a.h[1]+b.h[1]
   if(dy>hy+margin)continue
   const dz=Math.abs(a.p.center[2]-b.p.center[2]),hz=a.h[2]+b.h[2]
   if(dz>hz+margin)continue
   let measurement
   if(audit&&!audit.ignored.has(audit.key(a.p.name,b.p.name))){
    measurement=designContact(a.p,b.p)
    audit.record(a.p,b.p,measurement)
   }
   if(observe&&(margin===tolerance||b.start<=a.end+tolerance&&dy<=hy+tolerance&&dz<=hz+tolerance))
    observe(a.p,b.p,measurement)
  }
 }
}
