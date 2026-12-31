// Rebuild the persistent contact map between two createGranular snapshots.
// indices maps old -> new body indices, ONLY for unchanged colliders whose
// states the caller carries across the split. IDs or reused slots alone
// cannot establish continuity. Broad-phase pairs and events are transient.
export function remapGranularContacts(before,after,indices,{sameFloor=false,contacts=true}={}){
 const n=before.bodies.length,m=after.bodies.length
 const target=new Int32Array(n).fill(-1),seen=new Uint8Array(m)
 for(const [from,to] of indices){
   if(!Number.isInteger(from)||from<0||from>=n||!Number.isInteger(to)||to<0||to>=m||
      target[from]!==-1||seen[to])throw Error('granular remap: expected unique intact body indices')
   target[from]=to
   seen[to]=1
 }
 const held=new Map(),stride=n+1
 for(const [key,list] of before.held){
   // Pair keys are one-based on both axes, with column zero for the floor.
   const i=Math.floor(key/stride)-1,j=key%stride-1
   if(!Number.isSafeInteger(key)||i<0||i>=n||j!==-1&&j<=i)
     throw Error('granular remap: invalid contact key')
   const a=target[i]
   if(a<0)continue
   const b=j===-1?-1:target[j]
   if(j===-1 ? !sameFloor : !contacts||b<0)continue
   const flip=b>=0&&b<a
   // The old arm is relative to the old first body. After penetration
   // correction the centres no longer give the original second arm.
   // Reversed pairs need both arms captured by the solver at contact.
   if(flip&&list.some(c=>!c.otherArm))continue
   const nextKey=flip?(b+1)*(m+1)+a+1:(a+1)*(m+1)+b+1
   const points=list.map(c=>{
     const arm=flip?c.otherArm:c.arm
     const copy={arm:arm.slice(),p:c.p,f:flip?c.f.map(x=>-x):c.f.slice()}
     if(c.otherArm)copy.otherArm=(flip?c.arm:c.otherArm).slice()
     return copy
   })
   held.set(nextKey,points)
 }
 return held
}
