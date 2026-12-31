// Allocate fracture work to internal faces. The world decides whether
// connected components are diagnostic or become physical colliders.
const check=(ok,message)=>{if(!ok)throw Error('rigid bonds: '+message)}

// Each entry belongs to a full cut, not to one of the patches left
// by perpendicular cuts. Keep the local axis and the within-axis index.
export function planeProfile(input,grid,areas){
 check(Array.isArray(input)&&input.length===3,'planeEnergyPerArea needs X, Y, Z lists')
 let threshold=0
 const rows=[],offsets=[]
 const values=Array.from(input,(list,k)=>{
   check(Array.isArray(list)&&list.length===grid[k]-1,
     'planeEnergyPerArea needs one value per cut on '+'XYZ'[k])
   offsets.push(rows.length)
   return Array.from(list,(energyPerArea,index)=>{
     check(Number.isFinite(energyPerArea)&&energyPerArea>0,'planeEnergyPerArea needs positive finite values')
     const area=areas[k],capacity=area*energyPerArea
     check(Number.isFinite(capacity)&&capacity>0,'planeEnergyPerArea outside solver scale')
     threshold+=capacity
     rows.push({axis:'XYZ'[k],index,area,energyPerArea,capacity})
     return energyPerArea
   })
 })
 // A cut smaller than the precision of the total can disappear
 // during the final subtraction, causing a spurious full release.
 check(Number.isFinite(threshold)&&rows.every(r=>threshold-r.capacity<threshold),
   'planeEnergyPerArea capacities cannot be resolved at this scale')
 const uniform=rows.every(r=>r.energyPerArea===rows[0].energyPerArea)
 return {threshold,rows,offsets,values,uniform}
}

function planeReport(profile,faces){
 const rows=profile.rows.map(p=>({...p,absorbed:0,remaining:0,faces:0,exhausted:0}))
 for(const f of faces){
   const row=rows[profile.offsets[f.k]+f.plane]
   row.faces++
   row.absorbed+=f.used
   row.remaining+=f.capacity-f.used
   if(f.used===f.capacity)row.exhausted++
 }
 // Patch area sums may differ from the analytical section by a few ulps.
 for(const row of rows){
   row.absorbed=row.exhausted===row.faces?row.capacity:Math.min(row.absorbed,row.capacity)
   row.remaining=row.absorbed===0?row.capacity:Math.min(row.remaining,row.capacity)
 }
 return rows
}

export function createBonds(options,layout,offsets,pieces,firstPart,area,energy,profile){
 check(options&&typeof options==='object'&&!Array.isArray(options)&&
   Object.keys(options).every(k=>k==='radius'||k==='detail'||k==='distributed'),'expected {radius,detail?,distributed?}')
 const {radius,detail=false,distributed=false}=options
 check(typeof distributed==='boolean','distributed must be boolean')
 check(Number.isFinite(radius)&&radius>0,'radius must be positive')
 check(typeof detail==='boolean'||detail==='planes'&&profile,
   'detail must be boolean or "planes" with planeEnergyPerArea')
 const {grid,count}=layout,strides=[1,grid[0],grid[0]*grid[1]],faces=[]
 // Each positive neighbour shares exactly one rectangular patch. A plane
 // cut by another plane therefore contributes several disjoint patches.
 for(let i=0;i<count;i++)for(let k=0;k<3;k++){
   const stride=strides[k]
   const plane=Math.floor(i/stride)%grid[k]
   if(plane===grid[k]-1)continue
   const size=pieces[i].size,center=offsets[i].slice(),half=size.map(x=>x/2)
   center[k]+=half[k];half[k]=0
   const patch=size[(k+1)%3]*size[(k+2)%3]
   // The work field still follows distance and area. Strength only
   // limits how much a patch can absorb before it separates.
   const capacity=profile&&!profile.uniform?patch*profile.values[k][plane]:energy*(patch/area)
   check(Number.isFinite(capacity)&&capacity>0,'invalid face energy, check solver scale')
   faces.push({i,j:i+stride,k,plane,center,half,area:patch,capacity,used:0})
 }
 function absorb(point,work,reset,complete,subset=faces){
   if(complete){
     for(const f of subset)f.used=f.capacity
     return
   }
   check(point?.length===3&&point.every(Number.isFinite),'missing local contact')
   for(const f of subset){
     if(reset)f.used=0
     let d=radius
     for(let k=0;k<3;k++)d=Math.hypot(d,Math.max(0,Math.abs(point[k]-f.center[k])-f.half[k]))
     f.distance=d
   }
   // Area / (radius² + distance²) up to a common factor. Cap the work on
   // each face. Every additional pass has at least one fewer active face.
   for(let pass=0;pass<subset.length&&work>0;pass++){
     let nearest=Infinity,total=0
     for(const f of subset)if(f.used<f.capacity)nearest=Math.min(nearest,f.distance)
     if(!Number.isFinite(nearest))break
     for(const f of subset)if(f.used<f.capacity){
       f.weight=f.area*(nearest/f.distance)**2
       total+=f.weight
     }
     let excess=0
     for(const f of subset)if(f.used<f.capacity){
       const share=work*(f.weight/total),free=f.capacity-f.used
       if(share>=free){excess+=share-free;f.used=f.capacity}
       else f.used+=share
     }
     work=excess
   }
 }
 // Superpose the normalized work fields before saturating any face.
 // Redistribute the excess across surviving interfaces in the same island.
 function distribute(samples,work,subset){
   const weights=samples.map(({point,energy})=>{
     const distances=subset.map(f=>{
       let d=radius
       for(let k=0;k<3;k++)d=Math.hypot(d,Math.max(0,Math.abs(point[k]-f.center[k])-f.half[k]))
       return d
     })
     return {energy,distances}
   })
   for(let pass=0;pass<subset.length&&work>0;pass++){
     const shares=new Float64Array(subset.length)
     let sum=0
     for(const {energy,distances} of weights){
       let nearest=Infinity,total=0
       for(let i=0;i<subset.length;i++)if(subset[i].used<subset[i].capacity)
         nearest=Math.min(nearest,distances[i])
       if(!Number.isFinite(nearest))return
       for(let i=0;i<subset.length;i++)if(subset[i].used<subset[i].capacity)
         total+=subset[i].area*(nearest/distances[i])**2
       for(let i=0;i<subset.length;i++)if(subset[i].used<subset[i].capacity)
         shares[i]+=energy*(subset[i].area*(nearest/distances[i])**2/total)
       sum+=energy
     }
     let excess=0
     for(let i=0;i<subset.length;i++){
       const f=subset[i],amount=work*(shares[i]/sum),free=f.capacity-f.used
       if(amount>=free){excess+=amount-free;f.used=f.capacity}
       else f.used+=amount
     }
     work=excess
   }
 }
 // A detached group cannot transmit work across an already open cut.
 function damageGroup(samples,work,group,reset=false){
   const subset=group?faces.filter(f=>f.i>=group.start&&f.j<=group.end):faces
   if(reset)for(const f of subset)f.used=0
   const free=subset.reduce((s,f)=>s+(f.capacity-f.used),0)
   if(work>=free||samples.length===1)absorb(samples[0].point,work,false,work>=free,subset)
   else distribute(samples,work,subset)
   return Math.min(work,free)
 }
 function report(view=detail,includeGroups=view===true){
   const parent=Array.from({length:count},(_,i)=>i)
   function root(i){while(parent[i]!==i)i=parent[i];return i}
   let exhausted=0,absorbed=0
   for(const f of faces){
     absorbed+=f.used
     if(f.used===f.capacity)exhausted++
     else parent[root(f.j)]=root(f.i)
   }
   const groups=new Map()
   for(let i=0;i<count;i++){
     const id=root(i)
     if(!groups.has(id))groups.set(id,[])
     groups.get(id).push(i+firstPart)
   }
   const result={diagnostic:true,count:faces.length,exhausted,components:groups.size,absorbed}
   if(includeGroups)result.groups=Array.from(groups.values())
   if(profile&&view)result.planes=planeReport(profile,faces)
   if(view===true){
     result.faces=faces.map(f=>({a:firstPart+f.i,b:firstPart+f.j,axis:'XYZ'[f.k],
       ...(profile?{plane:f.plane}:{}),area:f.area,capacity:f.capacity,absorbed:f.used}))
   }
   return result
 }
 // In a one-axis grid the interface index equals the lower cell index.
 const usage=()=>Float64Array.from(faces,f=>f.used)
 const geometry=()=>({areas:Float64Array.from(faces,f=>f.area),capacities:Float64Array.from(faces,f=>f.capacity)})
 return {absorb,damageGroup,report,usage,geometry}
}
