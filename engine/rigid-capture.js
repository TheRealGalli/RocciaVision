// A recorder owns its clock, its contact locks and its pose histories.
// Two recorders may observe the same solver without changing its state.
export function rigidCapture(world,parts,at,fps,units,origin,limit,initial){
 const every=Math.round(world.hz/fps)
 const moving=initial?structuredClone(initial):parts.map(({index,firstPart})=>({index,firstPart,poses:[]}))
 const times=initial?[0]:[],locked=[]
 let between=false,subtick=false
 // Split only after recording the detachment knot. Later subdivisions
 // inherit the exact history of their previous island, including pauses.
 const byPart=new Map(moving.map(m=>[m.firstPart,m]))
 function partition(groups){
   for(const group of groups){
     const root=byPart.get(group[0])
     if(root.owner)root.poses=root.owner.poses.map(p=>p.slice())
     for(const part of group)byPart.get(part).owner=part===group[0]?null:root
   }
 }
 if(!initial&&world.fragments)partition([world.fragments.map(f=>f.firstPart)])
 function capture(time=world.time){
   if((times.length+1)*moving.length>limit)return 'over '+limit+' poses including contacts, lower fps or seconds'
   times.push(time)
   for(const {index,poses,owner} of moving){
     if(owner)continue
     const b=world.bodies[index]
     const pivot=world.material?.pivot?.(b)??b.position
     const row=[...pivot.map((x,k)=>origin[k]+units*x),...b.rotation]
     if(!row.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e8))return 'unstable pose, check scale, springs and hz'
     poses.push(row.map(v=>+v.toFixed(7)))
   }
 }
 function impact(time){
   if(time<=times.at(-1))return
   if(between&&locked.at(-1)!==times.length-1)locked.push(times.length-1)
   locked.push(times.length)
   between=false
   subtick=true
   return capture(time)
 }
 function step(tick,forced,hit,split){
   if(!forced&&tick%every){
     if(hit)between=true
     return
   }
   // Protect both sides of any unreported contact between samples.
   if(between&&locked.at(-1)!==times.length-1)locked.push(times.length-1)
   if(between||hit)locked.push(times.length)
   between=false
   const error=capture()
   if(!error&&split)partition(world.breaks.at(-1).groups??world.fragments.map(f=>[f.firstPart]))
   return error
 }
 // Finalize once. Each material ID still has its own motion binding.
 function finish(addPivots){
   const tracks=[],motion=[]
   const irregular=subtick||times.some((t,i)=>Math.abs(t-i/fps)>1e-9)
   let count=0
   for(const m of moving){
     const {firstPart,poses,owner}=m
     if(owner){
       if(owner.rigid!==undefined)motion.push({firstPart,rigid:owner.rigid})
       continue
     }
     while(poses.length>1&&poses.at(-1).every((x,i)=>x===poses.at(-2)[i]))poses.pop()
     if(poses.length===1)continue
     m.rigid=tracks.length
     motion.push({firstPart,rigid:m.rigid})
     const track={at,fps,poses,...(irregular?{times:times.slice(0,poses.length)}:{})}
     addPivots?.(firstPart,track)
     tracks.push(track)
     count+=poses.length
   }
   return {tracks,motion,count}
 }
 // Only the rest pose is common to both grids before processing tick 1.
 function fromRest(rate,budget){
   if(times.length!==1||times[0]!==0)throw Error('rigid: expected only the rest pose')
   return rigidCapture(world,parts,at,rate,units,origin,budget,moving)
 }
 return {fps,locked,capture,impact,step,finish,fromRest}
}
