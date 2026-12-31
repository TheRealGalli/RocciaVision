// Same longest-axis sweep and tie order on every step. Usually neighbours
// move by only a few places. Bound insertion work when the axis changes.
function sortBounds(ordered,k){
 let shifts=0
 for(let i=1;i<ordered.length;i++){
   const a=ordered[i],lo=a.lo[k]
   let j=i
   while(j>0){
     const b=ordered[j-1]
     if((b.lo[k]-lo||b.index-a.index)<=0)break
     ordered[j--]=b
     shifts++
   }
   if(j===i)continue
   ordered[j]=a
   if(shifts>ordered.length){
     ordered.sort((a,b)=>a.lo[k]-b.lo[k]||a.index-b.index)
     return
   }
 }
}

// A stack of long plates may have identical lower bounds along the
// longest axis. In that case the first test alone can never end a scan.
// Use a separating axis only if it preserves the existing iteration order.
function sweepAxis(ordered,k){
 const last=ordered.length-1
 if(last<7||ordered[0].lo[k]!==ordered[last].lo[k])return k
 for(let d=1;d<=2;d++){
   const j=(k+d)%3
   if(ordered[0].lo[j]>=ordered[last].lo[j])continue
   let i=1
   while(i<=last&&ordered[i-1].lo[j]<=ordered[i].lo[j])i++
   if(i>last)return j
 }
 return k
}

// Reuse the filtered list across substeps without including it in snapshots.
const moving=new WeakMap()
function activeOrder(ordered){
 let list=moving.get(ordered)
 if(!list){list=[];moving.set(ordered,list)}
 let n=0
 for(let i=0;i<ordered.length;i++)if(ordered[i].active)list[n++]=ordered[i]
 list.length=n
 return list
}

// Converting touching dimensions to solver units can leave a few bits
// between faces. Only boxes get this allowance, relative to their widths
// on the separating axis. Keep the actual bounds and sweep order intact.
function tangent(a,b,k){
 return a.box&&b.box&&b.lo[k]-a.hi[k]<=2*Number.EPSILON*
   ((a.hi[k]-a.lo[k])+(b.hi[k]-b.lo[k]))
}
function apart(a,b,k){
 return b.lo[k]>a.hi[k]&&!tangent(a,b,k)||a.lo[k]>b.hi[k]&&!tangent(b,a,k)
}

// Refill the existing flat array of body references. A false result means
// the round-only pair and floor passes have no active grain to resolve.
// Box constraints (including mixed contacts) must still be solved.
export function selectGranularPairs(ordered,pairs,contacts){
 pairs.length=0
 if(!contacts)return ordered.some(b=>b.active&&!b.box)
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity
 let active=0,round=false
 const n=ordered.length
 for(let i=0;i<n;i++){
   const b=ordered[i]
   x0=Math.min(x0,b.lo[0]);y0=Math.min(y0,b.lo[1]);z0=Math.min(z0,b.lo[2])
   x1=Math.max(x1,b.hi[0]);y1=Math.max(y1,b.hi[1]);z1=Math.max(z1,b.hi[2])
   if(b.active){active++;if(!b.box)round=true}
 }
 const axis=x1-x0>y1-y0?(x1-x0>z1-z0?0:2):(y1-y0>z1-z0?1:2)
 sortBounds(ordered,axis)
 if(!active)return false
 const k=sweepAxis(ordered,axis),l=(k+1)%3,r=(k+2)%3
 // A later box can be wider than the current neighbour. Only the early
 // exit uses the whole sweep span. Admission still uses the two widths.
 const margin=4*Number.EPSILON*(k===0?x1-x0:k===1?y1-y0:z1-z0)
 // With many supports or delayed releases, a held body need only visit
 // later active neighbours. Keep their exact position in the sweep order.
 const live=n>=8&&active*2<=n?activeOrder(ordered):null
 let seen=0
 for(let i=0;i<n-1;i++){
   const a=ordered[i],list=!a.active&&live?live:ordered
   if(a.active)seen++
   for(let j=list===ordered?i+1:seen;j<list.length;j++){
     const b=list[j]
     if(b.lo[k]>a.hi[k]){
       if(b.lo[k]-a.hi[k]>margin)break
       if(!tangent(a,b,k))continue
     }
     if(!a.active&&!b.active||a.fixed&&b.fixed||apart(a,b,l)||apart(a,b,r))continue
     if(pairs.length>=1000000)throw Error('granular: too many nearby pairs, separate the initial grains or reduce count')
     if(a.index<b.index)pairs.push(a,b)
     else pairs.push(b,a)
   }
 }
 return round
}
