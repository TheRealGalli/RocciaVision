// Plan GPU storage in vec4 rows. At any instant the director blends at most
// two consecutive acts. Reserve space for their union, never for a whole album.
export const storageLimit=128*1024*1024
export function skinKey(g,relief,snow){
 const {model,rain,cellChecks,...field}=relief??{}
 // Explicit arrivals can be reused with a new span. At constant speed the
 // last arrival is 1-span, so in that case span belongs to the geometry key.
 const path=g.posePath
 const timing=path?[path.points,path.at??path.span,path.radius]:[]
 return JSON.stringify([g.scene,g.target,g.count??262144,!!g.face,g.face?.rig,!!g.paired,g.midPose,g.wavePath?.points,!!g.wavePath?.loop,...timing,...(relief||snow?[relief?field:null,snow??null]:[])])
}
// Two shots contain at most six distinct layers. If first fit fails, try
// keeping the most resident bytes in place, then pack the remaining models
// into the gaps. A slot that moves must be fed again, even if it is active.
function repack(required,loaded,sizes,rows){
 const resident=[...loaded].sort((a,b)=>a[1]-b[1])
 const choices=[]
 for(let mask=0;mask<1<<resident.length;mask++){
   let saved=0
   for(let j=0;j<resident.length;j++)if(mask&(1<<j))saved+=sizes.get(resident[j][0])
   choices.push({mask,saved})
 }
 choices.sort((a,b)=>b.saved-a.saved)
 for(const {mask} of choices){
   const slots=new Map(),gaps=[]
   let start=0
   for(let i=0;i<resident.length;i++){
     if(!(mask&(1<<i)))continue
     const [id,at]=resident[i]
     if(start<at)gaps.push({at:start,end:at})
     slots.set(id,at)
     start=at+sizes.get(id)
   }
   if(start<rows)gaps.push({at:start,end:rows})
   const missing=[...required].filter(id=>!slots.has(id)).sort((a,b)=>sizes.get(b)-sizes.get(a))
   function fit(i){
     if(i===missing.length)return true
     const id=missing[i],size=sizes.get(id)
     for(const gap of gaps){
       if(gap.at+size>gap.end)continue
       slots.set(id,gap.at)
       gap.at+=size
       if(fit(i+1))return true
       gap.at-=size
     }
     return false
   }
   if(fit(0))return slots
 }
 return null
}

export function modelWindow(acts,countOf,threshold=48*1024*1024){
 const sizes=new Map(),layers=new Map(),ids=new Map()
 for(const act of acts){
   const keys=new Set()
   for(const l of act.layers){
     if(l.B.name!=='model')continue
     const g=l.given,id=skinKey(g,l.rainMap,l.snowMap)
     keys.add(id)
     if(!sizes.has(id)){
       const n=Math.min(g.count??262144,countOf?.(g.scene)??Infinity)
       sizes.set(id,1+(g.face||g.scene?.portrait===true?2:0)+3*n*(g.target?2:1)+(g.wavePath||g.posePath?Math.ceil(n/4):0)+(l.snowMap?Math.ceil(n/4):0)+(l.rainMap?.rows??0))
     }
     if(!layers.has(id))layers.set(id,[])
     layers.get(id).push(l)
   }
   ids.set(act,keys)
 }
 const sum=keys=>{let n=0;for(const k of keys)n+=sizes.get(k);return n}
 const total=sum(sizes.keys())
 let peak=0
 for(const [i,a] of acts.entries()){
   const prev=i&&!a.tr.cut&&a.tr.seconds>0?ids.get(acts[i-1]):[]
   peak=Math.max(peak,sum(new Set([...prev,...ids.get(a)])))
 }
 const stream=total*16>threshold&&peak<total
 const rows=stream?peak:total
 let lastA,lastB
 const loaded=new Map()
 async function ensure(first,second,start,place,feed,upload){
   if(!stream||first===lastA&&second===lastB)return
   lastA=lastB=undefined
   const required=new Set([...ids.get(first),...(ids.get(second)||[])])
   for(const id of loaded.keys())if(!required.has(id))loaded.delete(id)
   // Keep the resident offsets when a new layer fits. Repack only when
   // fragmentation prevents a fit (e.g. scrubbing backwards through a cut).
   function allocate(){
     const offsets=new Map(loaded)
     for(const id of required){
       if(offsets.has(id))continue
       let pos=0
       for(const [k,at] of [...offsets].sort((a,b)=>a[1]-b[1])){
         if(pos+sizes.get(id)<=at)break
         pos=at+sizes.get(k)
       }
       if(pos+sizes.get(id)>rows)return null
       offsets.set(id,pos)
     }
     return offsets
   }
   let next=allocate()
   if(!next){
     if(required.size<=6)next=repack(required,loaded,sizes,rows)
     else{loaded.clear();next=allocate()}
     // Forget every displaced range before the first upload. If an input
     // fails mid-transfer the next request can only reuse intact ranges.
     for(const [id,offset] of loaded)if(next?.get(id)!==offset)loaded.delete(id)
   }
   if(!next)throw Error('Insufficient model window for the requested transition')
   for(const [id,offset] of next){
     if(loaded.has(id))continue
     const instances=layers.get(id),buffer=await feed(instances[0])
     if(buffer.length>sizes.get(id)*4)throw Error('Particle model changed during rendering. Reopen the video.')
     upload(start+offset,buffer)
     const slot=[start+offset,buffer.length/4]
     for(const l of instances)place.set(l,slot)
     loaded.set(id,offset)
   }
   lastA=first;lastB=second
 }
 return {totalBytes:total*16,bytes:rows*16,stream,ensure}
}
