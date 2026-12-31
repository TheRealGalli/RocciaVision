// Nominal area for disjoint, axis-aligned boxes. Contacts are planar.
// Exterior means connected through open air, not visible from a camera.
import {sum} from './design-mass.js'

const {abs,min,max}=Math
const cellLimit=65536,exampleLimit=8,axes=[0,1,2],eps=Number.EPSILON
function dimensions(p){
 if(!p.size)return null
 const lengths=[]
 for(const [i,v] of p.axes.entries()){
  const k=axes.find(k=>abs(abs(v[k])-1)<=32*eps&&
   abs(v[(k+1)%3])<=32*eps&&abs(v[(k+2)%3])<=32*eps)
  if(k===undefined||lengths[k]!==undefined)return null
  lengths[k]=p.size[i]
 }
 return lengths
}

// Partition space only at face planes. Keep almost-coincident planes
// together for roundoff from centre ± half length, never by design.tolerance.
// The first coordinate of each cluster is fixed to prevent chain merging.
function partition(boxes,k,stats){
 const faces=[]
 for(const b of boxes){
  const c=b.part.center[k],length=b.size[k]
  const error=min(8*eps*max(abs(c),length),1e-12*length)
  for(const sign of [-1,1])faces.push({b,sign,value:c+sign*length/2,error})
 }
 faces.sort((a,b)=>a.value-b.value)
 const planes=[]
 let anchor
 for(const face of faces){
  if(!anchor||face.value-anchor.value>min(anchor.error,face.error)){
   planes.push(face.value)
   anchor=face
  }else if(face.value!==anchor.value)stats.snappedPlanes++
  // Index 0 is padding in the air grid. Plane i separates cells i and i+1.
  const index=planes.length-1
  if(face.sign<0)face.b.lo[k]=index
  else face.b.hi[k]=index
 }
 return planes
}

function contacts(boxes,planes,stats){
 for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){
  const a=boxes[i],b=boxes[j]
  let area=1,shared=0
  for(const k of axes){
   const lo=max(a.lo[k],b.lo[k]),hi=min(a.hi[k],b.hi[k])
   if(hi<lo){shared=-1;break}
   if(hi===lo)shared++
   else area*=planes[k][hi]-planes[k][lo]
  }
  if(shared===0){
   stats.overlapCount++
   if(stats.overlaps.length<exampleLimit)
    stats.overlaps.push({a:b.part.name,b:a.part.name,volume:area})
  }else if(shared===1){
   // Without volume overlap, contact rectangles on a given face have
   // disjoint interiors. Edge and vertex contacts have zero area.
   a.contacts.push(area)
   b.contacts.push(area)
   stats.contactPairs++
  }
 }
}

// Mark solids, then flood air from a padded corner. Travel only through
// faces of positive area. An edge or a vertex does not open a passage.
function exteriorAir(boxes,n,stride,cells){
 const grid=new Uint8Array(cells),queue=new Int32Array(cells)
 for(const {lo,hi} of boxes){
  for(let z=lo[2]+1;z<=hi[2];z++)for(let y=lo[1]+1;y<=hi[1];y++){
   const start=z*stride[2]+y*stride[1]
   grid.fill(1,start+lo[0]+1,start+hi[0]+1)
  }
 }
 let read=0,end=0
 function visit(i){
  if(grid[i]===0){
   grid[i]=2
   queue[end++]=i
  }
 }
 visit(0)
 while(read<end){
  const i=queue[read++]
  for(const k of axes){
   const step=stride[k],x=Math.floor(i/step)%n[k]
   if(x>0)visit(i-step)
   if(x+1<n[k])visit(i+step)
  }
 }
 return grid
}

function measure(b,planes,stride,grid){
 const {lo,hi}=b
 const gross=2*sum(axes,k=>b.size[k]*b.size[(k+1)%3])
 const covered=sum(b.contacts,x=>x)
 if(!grid)return {gross,covered,exposed:max(0,gross-covered),exterior:null,cavity:null}
 const free=[],inside=[]
 for(const k of axes){
  const u=(k+1)%3,v=(k+2)%3
  for(let i=lo[u];i<hi[u];i++)for(let j=lo[v];j<hi[v];j++){
   const area=(planes[u][i+1]-planes[u][i])*(planes[v][j+1]-planes[v][j])
   const start=(i+1)*stride[u]+(j+1)*stride[v]
   for(const side of [lo[k],hi[k]+1]){
    const cell=grid[start+side*stride[k]]
    if(cell===2)free.push(area)
    else if(cell===0)inside.push(area)
   }
  }
 }
 const exterior=sum(free,x=>x),cavity=sum(inside,x=>x)
 return {gross,covered,exposed:exterior+cavity,exterior,cavity}
}

export function boxSurfaces(parts,physical,groups,unit){
 const stats={unit:unit+'²',unsupportedCount:0,unsupported:[],overlapCount:0,overlaps:[],
  contactPairs:0,snappedPlanes:0}
 const boxes=[]
 function unsupported(p,reason){
  stats.unsupportedCount++
  if(stats.unsupported.length<exampleLimit)stats.unsupported.push({name:p.name,reason})
 }
 for(const [i,part] of parts.entries()){
  const size=dimensions(part)
  if(!size)unsupported(part,part.size?'obliqueBox':'notBox')
  else boxes.push({part,i,size,lo:[],hi:[],contacts:[]})
 }
 const planes=axes.map(k=>partition(boxes,k,stats))
 const valid=boxes.filter(b=>{
  for(const k of axes){
   const length=planes[k][b.hi[k]]-planes[k][b.lo[k]]
   if(abs(length-b.size[k])>1e-8*b.size[k]){
    unsupported(b.part,'numericRange')
    return false
   }
  }
  return true
 })
 contacts(valid,planes,stats)
 if(stats.overlapCount||stats.unsupportedCount)
  return {...stats,status:'unresolved',reason:stats.overlapCount?'volumeOverlap':'unsupportedGeometry'}
 const n=planes.map(axis=>axis.length+1),stride=[1,n[0],n[0]*n[1]],cells=stride[2]*n[2]
 const grid=cells<=cellLimit?exteriorAir(boxes,n,stride,cells):null
 const byGroup=new Map(),rows=[]
 for(const b of boxes){
  const row=measure(b,planes,stride,grid),id=physical[b.i].bomGroup
  physical[b.i].surface=row
  rows.push(row)
  if(!byGroup.has(id))byGroup.set(id,[])
  byGroup.get(id).push(row)
 }
 const aggregate=list=>Object.fromEntries(Object.keys(list[0]).map(k=>[
  k,list[0][k]===null?null:sum(list,row=>row[k])]))
 for(const group of groups)group.surface=aggregate(byGroup.get(group.id))
 const totals=aggregate(rows)
 return {...stats,cellLimit,cells,totals,interfaceArea:totals.covered/2,
  ...(grid?{status:'resolved'}:{status:'partial',reason:'cellLimit'})}
}
