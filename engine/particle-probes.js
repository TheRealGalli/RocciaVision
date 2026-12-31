import {visitParticlePack} from './particle-pack.js'

// Split the ID axis at every inclusive range's start and exclusive end,
// including touching or nested ranges. One real (ID, row) per covered span
// proves presence in any requested range at any prefix length. At most
// 2 * ranges.length - 1 entries, even if every particle has a unique ID.
function motionSpans(ranges,first){
 const delta=new Map()
 for(const {firstPart,lastPart=firstPart} of ranges){
   delta.set(firstPart,(delta.get(firstPart)??0)+1)
   delta.set(lastPart+1,(delta.get(lastPart+1)??0)-1)
 }
 const edges=[...delta.keys()].sort((a,b)=>a-b)
 const pending=new Uint8Array(edges.length)
 let depth=0,remaining=0
 for(let i=0;i<edges.length;i++){
   depth+=delta.get(edges[i])
   if(depth>0){pending[i]=1;remaining++}
 }
 return (block,base)=>{
   for(let k=11;remaining&&k<block.length;k+=12){
     const id=block[k]
     if(id<edges[0]||id>=edges.at(-1)||first.has(id))continue
     let lo=0,hi=edges.length-1
     while(hi-lo>1){
       const mid=(lo+hi)>>>1
       if(edges[mid]<=id)lo=mid
       else hi=mid
     }
     if(pending[lo]){
       first.set(id,base+(k-11)/12)
       pending[lo]=0
       remaining--
     }
   }
 }
}

// With ranges, first answers presence queries for those ranges only.
// Without ranges, motion=true indexes every distinct part.
export function probeParticlePack(resolved,prefix,indices=[],motion=false,ranges,maxCount=2_000_000){
 if(!Number.isInteger(prefix)||prefix<32||prefix>4096)throw Error('RVP: invalid probe prefix')
 const samples=new Map(),first=new Map()
 const wanted=[...new Set(indices)].filter(i=>Number.isSafeInteger(i)&&i>=0&&i<Number.MAX_SAFE_INTEGER).sort((a,b)=>a-b)
 const limit=Math.max(prefix,(wanted.at(-1)??-1)+1,motion?maxCount:0)
 const scan=motion&&ranges?motionSpans(ranges,first):null
 let next=0
 const {count,storage,rows}=visitParticlePack(resolved,limit,(block,base)=>{
   const end=base+block.length/12
   while(next<wanted.length&&wanted[next]<end){
     const i=wanted[next++],k=(i-base)*12
     samples.set(i,{position:[block[k],block[k+1],block[k+2]],part:block[k+11]})
   }
   if(scan)scan(block,base)
   else if(motion)for(let k=11;k<block.length;k+=12){
     const id=block[k]
     if(!first.has(id))first.set(id,base+(k-11)/12)
   }
 },prefix)
 return {rows,count,storage,samples,first}
}
