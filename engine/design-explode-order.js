// Every group moves once. During the travel of one group each other
// group is either at rest or at its final pose. Pairwise precedence is
// therefore sufficient. Fixed obstacles are checked on the actual path.
import {explosionPath} from './design-explode-path.js'

function sort(before){
 const left=new Set(before.keys()),order=[]
 while(left.size){
   let ready
   for(const i of left){
     if(!before[i].some(j=>left.has(j))){ready=i;break}
   }
   if(ready===undefined){
     // Every remaining node has a predecessor. Follow the links into a
     // cycle and reverse them to report a chain of required precedences.
     const chain=[]
     let i=left.values().next().value
     while(!chain.includes(i)){
       chain.push(i)
       i=before[i].find(j=>left.has(j))
     }
     return {cycle:[i,...chain.slice(chain.indexOf(i)).reverse()]}
   }
   order.push(ready)
   left.delete(ready)
 }
 return {order}
}

// A direction change, a load query or an edited group need not repeat
// every pair sweep. Retain one matrix, at most 32 × 32 bytes, plus keys
// of resolved numbers. Never cache the final path or a caller-owned row.
let previous,tested=0,reused=0
export function explosionOrderCacheInfo(){return {tested,reused}}

export function explosionOrder(plan,pose,tolerance){
 const groups=plan.map(({parts,k,travel})=>{
   const rest=parts.map(name=>pose.get(name))
   const end=rest.map(p=>{
     const center=p.center.slice()
     center[k]+=travel
     return {...p,center}
   })
   return {rest,end,k,travel}
 })
 const keys=groups.map(({k,travel,rest})=>JSON.stringify([k,travel,
   rest.map(p=>[p.center,p.axes,p.size,p.radius,p.height,p.innerRadius])]))
 const same=keys.map((key,i)=>previous&&previous.tolerance===tolerance&&previous.keys[i]===key)
 const matrix=groups.map(()=>new Uint8Array(groups.length))
 const required=plan.map(()=>[]),verified=plan.map(()=>[])
 let comparisons=0
 function sweep({rest,k,travel},other){
   return explosionPath([{parts:rest,travel},{parts:other,travel:0}],k,tolerance)
 }
 function consider(i,j){
   const a=groups[i],b=groups[j]
   // Logical comparison count is independent of prior requests.
   const count=2*a.rest.length*b.rest.length
   comparisons+=count
   let state
   if(same[i]&&same[j]){
     state=previous.matrix[i][j]
     reused+=count
   }else{
     const x=sweep(a,b.rest),y=sweep(b,a.end)
     state=x.blocked||y.blocked?2:x.unresolved||y.unresolved?1:0
     tested+=count
   }
   matrix[i][j]=state
   // If i then j crosses material, j must go first. If merely unknown,
   // prefer the opposite order but do not claim the first is impossible.
   if(state===2)required[i].push(j)
   if(state)verified[i].push(j)
 }
 for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
   consider(i,j)
   consider(j,i)
 }
 previous={tolerance,keys,matrix}
 const safe=sort(verified)
 if(safe.order)return {...safe,comparisons}
 const possible=sort(required)
 if(possible.order)return {...possible,comparisons}
 return {order:plan.map(row=>row.index),cycle:possible.cycle,comparisons}
}
