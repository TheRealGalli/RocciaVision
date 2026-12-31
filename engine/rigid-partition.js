// Label existing samples in the rest frame of a breakable box. The cuts
// produce no new surfaces, and every row retains its original RVP index.
import fs from 'node:fs'
import {inside} from './scenefile.js'
import {readParticlePack,writeParticleRows} from './particle-pack.js'
import {boxCuts} from './core/rigid-cuts.js'
import {createGranular} from './core/granular.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid partition: '+message)}
const id=n=>Number.isInteger(n)&&n>=0&&n<=0xffffff
const fields=['file','name','part','position','rotation','size','grid','cuts','firstPart','units','origin']

// Reuse a catalog input directly. Resolve only the material layout and
// initial pose. No steps, beat search, timing file or frame data are needed.
async function fromScene({file,name,part,rigid,...extra}){
 check(!Object.keys(extra).length,'use only file, name and part with rigid')
 check(rigid&&typeof rigid==='object'&&!Array.isArray(rigid),'expected a rigid scene')
 if(rigid.design!==undefined){
   const {rigidDesign}=await import('./rigid-design.js')
   rigid=rigidDesign(rigid)
 }
 const {bodies,fracture,units,origin}=rigid
 check(Array.isArray(bodies)&&bodies.length>0&&bodies.length<=32,'rigid needs 1..32 bodies')
 check(fracture&&typeof fracture==='object'&&!Array.isArray(fracture),'missing rigid.fracture')
 const recipe={bodies:bodies.map(b=>{
   check(b&&typeof b==='object'&&!Array.isArray(b),'invalid body')
   const {part,color,...physical}=b
   return physical
 })}
 const {body,firstPart=0,grid,cuts}=fracture
 const index=bodies.findIndex((b,i)=>(b.id??i)===body)
 check(index>=0&&bodies[index].part===undefined,'put the breaking part range in fracture.firstPart')
 const {createBreakWorld}=await import('./core/rigid-break.js')
 const {material,fragments}=createBreakWorld(recipe,fracture)
 for(const b of bodies)if(b.part!=null)check(id(b.part)&&(b.part<firstPart||b.part>=firstPart+fragments.length),
   'rigid fracture range overlaps another part')
 const {position,rotation}=material
 return {file,name,part,position,rotation,size:bodies[index].size,grid,cuts,firstPart,units,origin}
}

export async function partitionRigid(base,spec){
 check(spec&&typeof spec==='object'&&!Array.isArray(spec),'expected a partition object')
 if(spec.rigid!==undefined)spec=await fromScene(spec)
 for(const k of Object.keys(spec))check(fields.includes(k),'unknown field '+k)
 const {file,name,part,position,rotation,size,firstPart=0,units=1,origin=[0,0,0]}=spec
 check(typeof file==='string'&&file.startsWith('assets/')&&/\.rvp$/i.test(file)&&
   !/[\\\0]/.test(file)&&file.split('/').every(s=>s&&s!=='.'&&s!=='..'),'expected assets/*.rvp')
 check(typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/.test(name),'use a new asset name without an extension')
 check(id(part),'part must be a 24-bit ID')
 const {grid,count:cells,cell:axisCell}=boxCuts(spec,check)
 check(id(firstPart)&&id(firstPart+cells-1),'invalid firstPart range')
 check(Number.isFinite(units)&&units>0,'units must be positive')
 check(Array.isArray(origin)&&origin.length===3&&Array.from(origin).every(Number.isFinite),'origin needs finite XYZ')
 check(Array.isArray(size),'size needs the full box dimensions')
 const box=createGranular({bodies:[{position,rotation,size}]}).prime().bodies[0]
 const center=box.position.map((p,k)=>origin[k]+units*p),extent=size.map(s=>s*units)
 check(center.every(Number.isFinite)&&extent.every(x=>Number.isFinite(x)&&x>0),'invalid scaled box')
 // A later rigid scene also constructs the rest geometry of these cells.
 check(box.lo.every((x,k)=>origin[k]+units*x>=-900-1e-9)&&box.hi.every((x,k)=>origin[k]+units*x<=900+1e-9),
   'rest box outside ±900, adjust origin or units')

 const assets=inside(base,'assets','rigid partition')
 const input=inside(assets,file.slice(7),'rigid partition')
 check(fs.lstatSync(input).isFile(),'expected a regular file')
 const {rows,count,storage}=readParticlePack(input)
 const counts=Array(cells).fill(0)
 let selected=0,minCount=0
 // Compact XYZ has a 900 / 32767 grid. Its maximum Euclidean rounding
 // error also bounds the error projected along any rotated box axis.
 const compact=storage==='compact'
 for(let i=0;i<rows.length;i+=12){
   const old=rows[i+11]
   if(old!==part){
     if(old>=firstPart&&old<firstPart+cells)throw Error('rigid partition: part '+old+' already belongs to another object')
     continue
   }
   const x=rows[i]-center[0],y=rows[i+1]-center[1],z=rows[i+2]-center[2]
   const tolerance=compact ? .024 : Math.max(Math.abs(rows[i]),Math.abs(rows[i+1]),Math.abs(rows[i+2]))*2**-23+1e-10
   let cell=0
   // Dot with the box axes to undo the rest rotation. Iterate Z,Y,X
   // so X varies fastest, exactly as in createBreakWorld.
   for(let k=2;k>=0;k--){
     const a=box.axes[k],d=x*a[0]+y*a[1]+z*a[2]
     if(Math.abs(d)>extent[k]/2+tolerance)
       throw Error('rigid partition: row '+i/12+' outside the rest box on '+'XYZ'[k]+', check position, size, rotation and units')
     cell=cell*grid[k]+axisCell(k,d/extent[k]+.5)
   }
   rows[i+11]=firstPart+cell
   if(counts[cell]++===0)minCount=i/12+1
   selected++
 }
 check(selected>0,'part '+part+' has no points')
 const empty=counts.indexOf(0)
 check(empty<0,'empty cell '+empty+', adjust the rest box or choose a coarser grid')
 const notes=[]
 if(compact)notes.push('Exact preserves the decoded coordinates and attributes of this compact source.')
 if(minCount>1000000)notes.push('Some fragments occur beyond the one-million point video prefix. Use a denser prefix or coarser grid.')
 const result=writeParticleRows(base,'assets/'+name+'.rvp',rows,{storage:'exact'})
 return {...result,selected,firstPart,lastPart:firstPart+cells-1,counts,minCount,notes,
   shot:{source:result.file,count:Math.min(count,1000000),effect:'still',material:'original'}}
}
