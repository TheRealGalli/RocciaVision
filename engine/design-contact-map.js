// A graph of nominal contacts, independent of joint parentage. A component
// only says which parts can be reached along measured tangencies.
import {fields,requireDesign as check} from './design-geometry.js'
import {designContact} from './design-contact.js'
import {scanContacts} from './design-audit.js'
import {poseAt} from './design-poses.js'

function forest(parts){
 const parent=parts.map((_,i)=>i)
 function root(i){
  while(parent[i]!==i){
   parent[i]=parent[parent[i]]
   i=parent[i]
  }
  return i
 }
 return {
  join(a,b){
   a=root(a);b=root(b)
   if(a!==b)parent[Math.max(a,b)]=Math.min(a,b)
  },
  collect(rows,degree,field,limit){
   const groups=new Map()
   for(const [i,row] of rows.entries()){
    if(!row[degree])continue
    const key=root(i)
    if(!groups.has(key))groups.set(key,{id:groups.size+1,size:0,parts:[]})
    const group=groups.get(key)
    row[field]=group.id
    group.size++
    if(group.parts.length<limit)group.parts.push(parts[i].name)
   }
   return Array.from(groups.values())
  }
 }
}

export function prepareContactMap(parts,tolerance,options){
 if(options===undefined||options===false)return
 const opts=options===true?{}:options
 fields(opts,['p','limit','budget'],'bom.contacts')
 const {p,limit=8,budget=1024}=opts
 check(p===undefined||Number.isFinite(p)&&p>=0&&p<=1,'bom.contacts.p needs a number in [0,1]')
 check(Number.isInteger(limit)&&limit>=1&&limit<=16,'bom.contacts.limit needs 1..16')
 check(Number.isInteger(budget)&&budget>=1&&budget<=4096,'bom.contacts.budget needs 1..4096')
 const index=new Map(parts.map(({name},i)=>[name,i]))
 const rows=parts.map(()=>({touching:0,overlap:0,unresolved:0}))
 const counts={touching:0,overlap:0,unresolved:0}
 const examples={touching:[],overlap:[],unresolved:[]}
 const connected=forest(parts),uncertain=forest(parts)
 // Keep only enough neighbours per part to suggest a bounded joint check.
 const neighbours=parts.map(()=>[])
 let reused=0,additional=0,skipped=0
 function observe(a,b,measurement){
  if(measurement)reused++
  else if(additional<budget){
   additional++
   measurement=designContact(a,b)
  }else skipped++
  const {gap,method}=measurement??{gap:null,method:'budget'}
  if(gap!==null&&gap>tolerance)return
  const type=gap===null||method==='separation-bound'?'unresolved':gap< -tolerance?'overlap':'touching'
  const i=index.get(a.name),j=index.get(b.name)
  counts[type]++
  rows[i][type]++
  rows[j][type]++
  if(type==='touching'){
   connected.join(i,j)
   if(neighbours[i].length<limit)neighbours[i].push(j)
   if(neighbours[j].length<limit)neighbours[j].push(i)
  }else if(type==='unresolved')uncertain.join(i,j)
  if(examples[type].length<limit)examples[type].push({i,j,gap,method})
 }
 function finish(layout,nominal,physical,report){
  if(!report.constrained)return {status:'unresolved',reason:'unresolvedPlacement'}
  if(p!==undefined){
   check(nominal,'bom.contacts.p needs joints')
   const pose=poseAt(layout,nominal,p,'bom.contacts')
   scanContacts(parts.map(part=>pose(part.name)),tolerance,observe)
  }else if(!report.audit)scanContacts(parts,tolerance,observe)
  const components=connected.collect(rows,'touching','component',limit)
  const unresolvedGroups=uncertain.collect(rows,'unresolved','unresolvedGroup',limit)
  const isolated=[],motionPairs=[]
  for(const [i,row] of rows.entries()){
   const name=parts[i].name
   row.isolated=!row.touching&&!row.overlap&&!row.unresolved
   if(row.isolated)isolated.push(name)
   physical[i].contacts=row
   if(!nominal?.has(name))continue
   for(const j of neighbours[i]){
    if(motionPairs.length===limit)break
    const other=parts[j].name
    if(!motionPairs.some(q=>q.a===other&&q.b===name))motionPairs.push({a:name,b:other})
   }
  }
  const pairs={}
  for(const [type,items] of Object.entries(examples)){
   // Keep the source RVP IDs alongside the BOM group IDs. A contact pair
   // alone does not determine a unique point, let alone a fracture cell.
   pairs[type]=items.map(({i,j,gap,method})=>({a:parts[i].name,b:parts[j].name,
    parts:[parts[i].part,parts[j].part],groups:[physical[i].bomGroup,physical[j].bomGroup],gap,method}))
  }
  const truncated=Object.values(counts).some(n=>n>limit)||isolated.length>limit||
   [components,unresolvedGroups].some(list=>list.length>limit||list.some(g=>g.size>limit))
  return {status:counts.unresolved?'partial':'resolved',p:p??null,tolerance,unit:report.unit,
   budget,reused,additional,skipped,counts,limit,truncated,pairs,
   componentCount:components.length,components:components.slice(0,limit),
   isolatedCount:isolated.length,isolated:isolated.slice(0,limit),
   unresolvedGroupCount:unresolvedGroups.length,unresolvedGroups:unresolvedGroups.slice(0,limit),
   ...(nominal?{motionPairs}:{})}
 }
 return {observe:p===undefined?observe:undefined,finish}
}
