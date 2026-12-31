// The remaining connected components of a one-axis partition are boxes.
// Cells remain material IDs for playback. Only the aggregate boxes collide.
import {createGranular} from './granular.js'
import {frameBox} from './rigid-box.js'
import {remapGranularContacts} from './granular-remap.js'

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const plus=(p,d,s=1)=>p.map((x,k)=>x+d[k]*s)

// Update the material frame in place, just as the solver updates a free
// body. No new pose or arm arrays for the cells at each solver tick.
export function followCell(cell,parent,x,y,z){
 const p=parent.position,q=parent.rotation
 const v=parent.active?parent.velocity:parent.heldVelocity
 const w=parent.active?parent.angularVelocity:parent.heldAngularVelocity
 cell.position[0]=p[0]+x
 cell.position[1]=p[1]+y
 cell.position[2]=p[2]+z
 cell.velocity[0]=v[0]+(w[1]*z-w[2]*y)
 cell.velocity[1]=v[1]+(w[2]*x-w[0]*z)
 cell.velocity[2]=v[2]+(w[0]*y-w[1]*x)
 for(let k=0;k<4;k++)cell.rotation[k]=q[k]
 for(let k=0;k<3;k++)cell.angularVelocity[k]=w[k]
 cell.active=parent.active
 frameBox(cell)
}

// The first new collider occupies the old parent slot. The remaining
// material bodies are appended. Re-key the surviving pairs to the new
// stride, excluding all contacts of the collider that was replaced.
export function replaceParent(intact,parent,world){
 const before=intact.save(),after=world.save(),indices=[]
 after.tick=before.tick;after.time=before.time
 for(const b of intact.bodies)if(b!==parent){
   after.bodies[b.index]=before.bodies[b.index]
   indices.push([b.index,b.index])
 }
 after.held=remapGranularContacts(before,after,indices,{
   sameFloor:intact.floor!==null&&intact.floor===world.floor,contacts:world.contacts
 })
 return world.load(after)
}

export function groupedWorld({recipe,spinMeter,intact,parent,groups,layout,firstPart,offsets,pieces,cells,visible,observer,prior,locations}){
 const axis=layout.grid.findIndex(n=>n>1)
 const specs=(prior?.specs??recipe.bodies).slice(),members=new Map(prior?.members)
 const old=members.get(parent.index),half=prior?.half??parent.box[axis]
 const inherited=new Set()
 // Carry contact identity for one tick, without transferring warm-start
 // impulses or lever arms from a larger, obsolete collider.
 const oldKey=(i,j,n)=>(j<0?i+1:Math.min(i,j)+1)*(n+1)+(j<0?0:Math.max(i,j)+1)
 const entries=groups.map((ids,g)=>{
   const start=ids[0]-firstPart,end=ids.at(-1)-firstPart
   if(end-start+1!==ids.length)throw Error('rigid groups: non-contiguous group')
   const left=offsets[start][axis]-pieces[start].size[axis]/2
   const right=offsets[end][axis]+pieces[end].size[axis]/2
   const offset=(left+right)/2,size=pieces[start].size.slice()
   size[axis]=right-left
   const r=parent.axes[axis].map(v=>(offset-(old?.offset??0))*v)
   const mass=ids.reduce((sum,id)=>sum+pieces[id-firstPart].mass,0)
   const spec={...pieces[start],mass,size,position:plus(parent.position,r),
     rotation:parent.rotation.slice(),velocity:plus(parent.velocity,cross(parent.angularVelocity,r)),
     angularVelocity:parent.angularVelocity.slice()}
   const index=g?specs.length:parent.index
   specs[index]=spec
   const group={start,end,offset,index}
   members.set(index,group)
   return group
 })
 const world=createGranular({...recipe,bodies:specs},{spinMeter}).prime()
 replaceParent(intact,parent,world)
 for(const b of intact.bodies)if(!members.has(b.index))visible[b.index]=world.bodies[b.index]
 // Another island may already have split during this same tick. Its new
 // pair keys use the old stride until this world's body count is known.
 if(locations&&prior)for(const key of prior.inherited){
   const stride=intact.bodies.length+1,i=Math.floor(key/stride)-1,j=key%stride-1
   inherited.add(oldKey(i,j,world.bodies.length))
 }
 if(locations)for(const {index} of entries){
   for(let j=-1;j<intact.bodies.length;j++){
     if(j===parent.index)continue
     if(intact.held.has(oldKey(parent.index,j,intact.bodies.length)))
       inherited.add(oldKey(index,j,world.bodies.length))
   }
 }

 // Keep a material point on its own cell even when the collision solver
 // uses a larger body. Correct the arm for an external observer as well.
 function remap(hit,side,b,arm,depth){
   const group=members.get(b.index)
   if(!group)return arm
   const {start,end,offset}=group,direction=b.axes[axis]
   const u=dot(arm,direction)+offset+dot(hit.normal,direction)*depth*(side==='a'?-1:1)
   const cell=Math.min(end,Math.max(start,layout.cell(axis,.5+u/(2*half))))
   hit[side]=cells[cell].id
   return plus(arm,direction,offset-offsets[cell][axis])
 }
 world.observeImpact=(hit,a,b,ra,rb,depth)=>{
   const shift=hit.b===null?depth:depth/2
   if(locations){
     const left=members.get(a.index),right=members.get(b.index)
     // Only blows from outside the fracture family supply more damage.
     // Internal collisions still run, but cannot spend one loss twice.
     if(!!left!==!!right){
       const group=left||right,target=left?a:b
       if(group.start!==group.end){
         const surface=plus(left?ra:rb,hit.normal,left?-shift:shift)
         const point=target.axes.map(v=>dot(v,surface))
         point[axis]+=group.offset
         locations.set(hit,{group,point,target,other:left?b:a,left:!!left})
       }
     }
   }
   const localA=remap(hit,'a',a,ra,shift),localB=remap(hit,'b',b,rb,shift)
   observer(hit,a,b,localA,localB,depth)
 }
 function update(){
   for(const {start,end,offset,index} of members.values()){
     const b=world.bodies[index]
     for(let i=start;i<=end;i++){
       const d=offsets[i][axis]-offset,a=b.axes[axis]
       followCell(cells[i],b,a[0]*d,a[1]*d,a[2]*d)
     }
   }
 }
 update()
 return {world,update,members,half,specs,inherited}
}
