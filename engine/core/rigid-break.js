// One homogeneous, brittle box. The cuts are specified in material space,
// not inferred from a mesh. Until failure only the intact collider participates.
// After detachment cells move independently or in contiguous rigid groups.
import {followCell,groupedWorld,replaceParent} from './rigid-groups.js'
import {createBonds,planeProfile} from './rigid-bonds.js'
import {simultaneousImpacts,contributionList} from './rigid-impacts.js'
import {boxCuts} from './rigid-cuts.js'
import {createGranular} from './granular.js'
import {momentum} from './rigid-box.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid break: '+message)}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const plus=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
const rotate=(axes,[x,y,z])=>[0,1,2].map(k=>axes[0][k]*x+axes[1][k]*y+axes[2][k]*z)
const spinEnergy=b=>.5*(b.box?dot(momentum(b),b.angularVelocity):b.inertia*dot(b.angularVelocity,b.angularVelocity))

// Compare with free flight including impulses due at this tick. Relative
// kinetic energy makes the budget independent of a common translation.
// Multi-contact, moving supports and long substeps remain approximations.
// A step mutates velocity, orientation and kick cursors. Keep just the
// unimpeded linear velocity and rotational energy in stable index slots.
// A fixed track has no dynamic work term. A spring support still does.
function free(w,pool){
 const end=(w.tick+1)/w.hz,h=1/w.hz,g=w.gravity
 for(let j=0;j<w.bodies.length;j++){
   const b=w.bodies[j]
   if(b.release>end&&!b.spring)continue
   const row=pool[j],v=row.v
   v[0]=b.velocity[0];v[1]=b.velocity[1];v[2]=b.velocity[2]
   let omega=b.angularVelocity
   if(!b.fixed){
     if(b.active&&b.kicks)for(let i=b.kick;i<b.kicks.length&&b.kicks[i].time<=w.time+1e-9;i++){
       const kick=b.kicks[i]
       for(let k=0;k<3;k++)v[k]+=kick.velocity[k]
       omega=plus(omega,kick.angularVelocity)
     }
     const dt=Math.max(0,Math.min(h,end-b.release))
     for(let k=0;k<3;k++)v[k]+=g[k]*dt
   }
   row.spin=omega[0]===0&&omega[1]===0&&omega[2]===0?0:
     spinEnergy(omega===b.angularVelocity?b:{...b,angularVelocity:omega})
 }
 return pool
}
function estimate(a,b,initial,bound){
 const dynamic=b?.active
 const mu=dynamic?1/(1/a.mass+1/b.mass):a.mass
 const A=initial[a.index],B=dynamic?initial[b.index]:null
 const other=dynamic?b.velocity:b?.heldVelocity??[0,0,0]
 const incoming=sub(A.v,B?.v??other),outgoing=sub(a.velocity,other)
 const loss=.5*mu*(dot(incoming,incoming)-dot(outgoing,outgoing))+
   A.spin-spinEnergy(a)+(dynamic?B.spin-spinEnergy(b):0)
 return {bound,energy:Math.max(0,Math.min(loss,bound))}
}

// The three local partitions form a Cartesian product. With uniform
// density their weighted first moments and mixed moments vanish. Diagonal
// expansion therefore adds neither net impulse nor net angular momentum.
// Bias the spread across the struck face rather than into the support.
function separate(cells,offsets,axes,normal,energy,custom){
 const scale=axes.map(a=>1-.9*Math.abs(dot(a,normal)))
 const dirs=offsets.map(p=>rotate(axes,p.map((x,k)=>x*scale[k])))
 const unit=custom ? .5*dirs.reduce((s,d,i)=>s+cells[i].mass*dot(d,d),0):
   .5*cells[0].mass*dirs.reduce((s,d)=>s+dot(d,d),0)
 const rate=Math.sqrt(energy/unit)
 for(const [i,b] of cells.entries())b.velocity=plus(b.velocity,dirs[i],rate)
}

export function createBreakWorld(recipe,fracture,{spinMeter,recordGroups=false,recordWork=false}={}){
 check(fracture&&typeof fracture==='object'&&!Array.isArray(fracture),'expected fracture object')
 for(const k of Object.keys(fracture))check(['body','grid','cuts','bonds','mode','progressive','energy','energyPerArea','planeEnergyPerArea','firstPart','accumulate','separation'].includes(k),'unknown field '+k)
 const {body,energyPerArea,planeEnergyPerArea,firstPart=0,mode='all',progressive=false,accumulate=false,separation=.25}=fracture
 check(mode==='all'||mode==='groups','mode must be all or groups')
 const grouped=mode==='groups'
 check(typeof accumulate==='boolean','accumulate must be boolean')
 check(Number.isFinite(separation)&&separation>=0&&separation<=1,'separation must be in 0..1')
 check(typeof progressive==='boolean'&&(!progressive||grouped&&accumulate),'progressive requires mode groups and accumulate true')
 const layout=boxCuts(fracture,check)
 const {grid,count}=layout,[nx,ny,nz]=grid
 if(grouped)check(fracture.bonds!==undefined&&grid.filter(n=>n>1).length===1,
   'groups requires bonds and cuts on exactly one axis')
 check(Number.isInteger(firstPart)&&firstPart>=0&&firstPart+count<=0x1000000,'firstPart range exceeds 24 bits')
 const perArea=energyPerArea!==undefined
 const layered=planeEnergyPerArea!==undefined
 check([fracture.energy,energyPerArea,planeEnergyPerArea].filter(x=>x!==undefined).length===1,
   'choose exactly one of energy, energyPerArea or planeEnergyPerArea')
 if(layered)check(fracture.bonds,'planeEnergyPerArea requires bonds')
 if(perArea)check(Number.isFinite(energyPerArea)&&energyPerArea>0,'energyPerArea must be positive')
 check(Array.isArray(recipe?.bodies)&&recipe.bodies.length+count-1<=64,'maximum 64 bodies after fracture')
 const intact=createGranular(recipe,{spinMeter}).prime()
 const byId=new Map(intact.bodies.map(b=>[b.id,b])),parent=byId.get(body)
 check(parent?.box&&!parent.fixed,'body must identify a movable box')
 check(recipe.bodies[parent.index].inertia===undefined,'requires uniform box inertia')
 check(!parent.planar||nz===1,'planar grid requires one Z layer')
 // A cut creates two exposed faces, but expends work once per interface.
 // Each additional plane spans the full cross-section, regardless of how
 // the other planes subdivide it. Compute in the unrotated solver frame.
 const [xSize,ySize,zSize]=parent.box.map(h=>2*h)
 const area=(nx-1)*ySize*zSize+(ny-1)*xSize*zSize+(nz-1)*xSize*ySize
 const profile=layered?planeProfile(planeEnergyPerArea,grid,[ySize*zSize,xSize*zSize,xSize*ySize]):null
 // Constant profiles follow the scalar calculation bit for bit, even at
 // a threshold tie. Otherwise each plane contributes its own work.
 const energy=profile?(profile.uniform?area*profile.rows[0].energyPerArea:profile.threshold):
   perArea?area*energyPerArea:fracture.energy
 check(Number.isFinite(energy)&&energy>0,'energy must be positive and finite')
 const offsets=[],pieces=[]
 for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
   const {offset,size,mass}=layout.piece(x,y,z,parent.box,parent.mass)
   const position=plus(parent.position,rotate(parent.axes,offset))
   const id='fragment-'+(firstPart+pieces.length)
   check(!byId.has(id),'reserved fragment ID '+id+' already in use, change firstPart')
   offsets.push(offset)
   pieces.push({id,size,position,rotation:parent.rotation.slice(),mass,
     friction:parent.friction,restitution:parent.restitution,planar:parent.planar})
 }
 const bonds=fracture.bonds===undefined?null:createBonds(fracture.bonds,layout,offsets,pieces,firstPart,area,energy,profile)
 let observe
 const locations=bonds?new WeakMap():null
 // Keep the representative point at the actual substep in local axes,
 // before the solver corrects overlap. The external wet mark still sees it.
 if(bonds)intact.observeImpact=(hit,a,b,ra,rb,depth)=>{
   if(a===parent||b===parent){
     const surface=plus(a===parent?ra:rb,hit.normal,(a===parent?-1:1)*depth*(b.id===null?1:.5))
     locations.set(hit,parent.axes.map(axis=>dot(axis,surface)))
   }
   observe?.(hit,a,b,ra,rb,depth)
 }
 const fragments=pieces.map(({id,position,size,rotation},i)=>({id,firstPart:firstPart+i,position,size:size.slice(),rotation}))
 // Keep all original indices except the replaced body, even for implicit IDs.
 const next=recipe.bodies.slice()
 next[parent.index]=pieces[0]
 next.push(...pieces.slice(1))
 const split=createGranular({...recipe,bodies:next},{spinMeter}).prime()
 const cells=[split.bodies[parent.index],...split.bodies.slice(intact.bodies.length)]
 const visible=intact.bodies.slice()
 visible[parent.index]=cells[0]
 visible.push(...cells.slice(1))
 function follow(){
   const a=parent.axes[0],b=parent.axes[1],c=parent.axes[2]
   for(let i=0;i<cells.length;i++){
     const d=offsets[i],x=d[0],y=d[1],z=d[2]
     followCell(cells[i],parent,a[0]*x+b[0]*y+c[0]*z,
       a[1]*x+b[1]*y+c[1]*z,a[2]*x+b[2]*y+c[2]*z)
   }
 }
 // One work estimate per reported external contact. Only a genuinely
 // new impact needs its own material coordinates and timestamp.
 const impactWork={progressive,records:new Map(),tracks(a,b){
   if(!aggregate)return a===parent||b===parent
   const left=aggregate.members.get(a.index),right=aggregate.members.get(b.index)
   if(!!left===!!right)return false
   const group=left||right
   return group.start!==group.end
 }}
 // Capture solver points before penetration correction, including any
 // later substeps merged into the same event. Keep memory bounded per hit.
 const distribution=fracture.bonds?.distributed?{hits:0,points:0,multiPointHits:0,maxPoints:0,fallbackHits:0}:null
 if(distribution){
   const axis=grid.findIndex(n=>n>1)
   impactWork.contact=(record,a,b,c,work)=>{
     if(record.patch===null)return
     if(record.patch?.length===64){record.patch=null;return}
     const left=aggregate?aggregate.members.has(a.index):a===parent
     const target=left?a:b
     const arm=plus(left?c.ra:c.rb,c.n,(left?-1:1)*c.depth*(b.id===null?1:.5))
     const point=target.axes.map(v=>dot(v,arm))
     if(aggregate)point[axis]+=aggregate.members.get(target.index).offset
     record.patch??=[]
     record.patch.push({point,work})
   }
 }
 const pool=Array.from({length:visible.length},()=>({v:[0,0,0],spin:0}))
 follow()
 const breaks=[],damage={absorbed:0,remaining:energy,peak:0,hits:0,...(perArea?{area,energyPerArea,threshold:energy}:profile?{area,threshold:energy}:{})}
 let world=intact,events=world.events,stats=world.stats,aggregate
 // At most 31 by 31 scalar readings, even if several islands split
 // within one tick. Do not retain snapshots for ordinary Node callers.
 const history=grouped&&recordGroups?[]:null
 // Constant-size totals for a later report, independent of how many
 // contact events or fragment poses the caller decides to keep.
 const totals=recordWork?{eligible:0,normal:0,limited:0,available:0,skipped:0}:null
 function recordBreak(entry){
   breaks.push(entry)
   if(history)history.push(bonds.usage())
 }
 function detach(target,groups){
   aggregate=groupedWorld({recipe,spinMeter,intact:world,parent:target,groups,layout,firstPart,offsets,pieces,cells,visible,
     observer:(...args)=>observe?.(...args),prior:aggregate,locations:progressive?locations:null})
   world=aggregate.world
 }
 // The first and subsequent subdivisions use the same contact filter.
 // Non-progressive modes retain the legacy order and one hit at a time.
 function batches(initial,previous){
   const inherited=aggregate?.inherited
   if(!impactWork.records.size){inherited?.clear();return []}
   const blows=[]
   for(const [hit,{key,work,fresh,repeat,patch}] of impactWork.records){
     if((!fresh&&previous.has(key))||(!repeat&&inherited?.has(key)))continue
     if(!recipe.linearCCD&&hit.speed<=1.1*Math.abs(dot(world.gravity,hit.normal))/world.hz)continue
     let c
     if(aggregate){
       c=locations.get(hit)
       if(!c)continue
     }else{
       if(hit.time<parent.release||hit.a!==body&&hit.b!==body)continue
       const left=hit.a===body
       c={target:parent,other:byId.get(left?hit.b:hit.a),point:locations?.get(hit),left}
     }
     const value=estimate(c.target,c.other,initial,work)
     check(Number.isFinite(value.energy)&&Number.isFinite(value.bound),'non-finite impact energy, check solver scale')
     blows.push({hit,...c,...value,patch})
   }
   inherited?.clear()
   const groups=simultaneousImpacts(blows,initial,spinEnergy,progressive)
   if(totals){
     // The shared cap has updated each blow, including those reduced
     // to zero and omitted from the positive-energy batches.
     totals.eligible+=blows.length
     for(const c of blows){
       totals.normal+=c.bound
       totals.limited+=c.bound-c.energy
       totals.available+=c.energy
     }
   }
   return groups
 }
 function recordDamagePoints(samples){
   damage.hits+=samples.length
   for(const c of samples)damage.peak=Math.max(damage.peak,c.energy)
   if(!distribution)return samples
   // Apply the shared kinetic cap once per event. Only the spatial
   // weights are expanded, never the number of blows or contributors.
   const points=[]
   for(const c of samples){
     const n=c.patch?.length||1
     distribution.hits++
     distribution.points+=n
     if(n>1)distribution.multiPointHits++
     distribution.maxPoints=Math.max(distribution.maxPoints,n)
     if(!c.patch){distribution.fallbackHits++;points.push(c)}
     else for(const {point,work} of c.patch)points.push({point,energy:c.energy*(work/c.bound)})
   }
   return points
 }
 function continueFracture(initial,previous){
   for(const {main,samples,available} of batches(initial,previous)){
     const {hit,target,other,group,left}=main
     if(aggregate.members.get(target.index)!==group){
       if(totals)totals.skipped+=available
       continue
     }
     const remainingBefore=damage.remaining
     const points=recordDamagePoints(samples)
     const absorbed=bonds.damageGroup(points,available,group)
     const report=bonds.report(false,true)
     damage.absorbed=report.components===count?energy:Math.min(energy,report.absorbed)
     damage.remaining=energy-damage.absorbed
     if(report.components===aggregate.members.size)continue
     const groups=report.groups
     detach(world.bodies[target.index],groups.filter(ids=>ids[0]>=firstPart+group.start&&ids[0]<=firstPart+group.end))
     // One change per island and tick. Excess work stays dissipated, never
     // transferred to another island or reused as a separation impulse.
     recordBreak({...contributionList(samples),body:left?hit.a:hit.b,on:other.id,time:hit.time,detachedAt:world.time,tick:world.tick,
       ...(groups.length<count?{partial:true}:{}),groups,absorbed,
       sourceParts:Array.from({length:group.end-group.start+1},(_,i)=>firstPart+group.start+i),
       normal:left?hit.normal.slice():hit.normal.map(x=>-x),energy:available,threshold:energy,
       remainingBefore,separationEnergy:0,impulse:hit.impulse,point:hit.point.slice(),cancelledKicks:0})
   }
 }
 // Refresh the material cells at an intermediate impact without
 // detaching them before the end-of-tick damage decision.
 let intermediate=false
 function sampleSplit(time){
   if(world===intact)follow()
   else aggregate?.update()
   intermediate=true
   try{api.observeSplit(time)}finally{intermediate=false}
 }
 function step(){
   if(api.observeSplit)world.observeSplit=sampleSplit
   const initial=world===intact||progressive&&aggregate&&aggregate.members.size<count?free(world,pool):null
   // The solver replaces its contact cache at each substep. Keep its old
   // pair keys to distinguish a new collision from a sustained contact.
   const previous=world.held
   if(impactWork.records.size)impactWork.records.clear()
   world.impactWork=initial?impactWork:null
   world.step()
   events=world.events;stats=world.stats
   if(aggregate){
     aggregate.update()
     if(initial)continueFracture(initial,previous)
     return api
   }
   if(world===split)return api
   follow()
   if(!world.byPair.size)return api
   for(const {main,samples,available} of batches(initial,previous)){
     // Detachment is at tick end. Later blows from this same tick
     // have already consumed kinetic work but cannot split a child.
     if(world!==intact){
       if(totals)totals.skipped+=available
       continue
     }
     const {hit,left}=main,on=left?hit.b:hit.a
     const remainingBefore=accumulate?damage.remaining:energy
     const prior=damage.absorbed
     const points=recordDamagePoints(samples)
     // In single-hit mode show only the best approach to the threshold.
     // Previously dissipated work is never recycled into fragment motion.
     damage.absorbed=Math.min(energy,accumulate?damage.absorbed+available:grouped?available:damage.peak)
     damage.remaining=energy-damage.absorbed
     if(bonds&&(damage.absorbed>prior||grouped&&!accumulate)){
       if(points.length>1&&damage.remaining>0)bonds.damageGroup(points,available,undefined,!accumulate)
       else bonds.absorb(points[0].point,accumulate?damage.absorbed-prior:damage.absorbed,!accumulate,damage.remaining===0)
     }
     if(damage.remaining>0){
       if(!grouped)continue
       const {groups}=bonds.report(false,true)
       if(groups.length<2)continue
       detach(parent,groups)
       // The current blow was fully consumed by the remaining face work.
       // Do not turn previously absorbed energy into a separation kick.
       recordBreak({...contributionList(samples),body,on,time:hit.time,detachedAt:world.time,tick:world.tick,partial:true,groups,
         normal:hit.a===body?hit.normal.slice():hit.normal.map(x=>-x),energy:available,threshold:energy,
         remainingBefore,separationEnergy:0,impulse:hit.impulse,point:hit.point.slice(),
         cancelledKicks:parent.kicks.length-parent.kick})
       if(!totals)break
       continue
     }
     const separationEnergy=separation*Math.max(0,available-remainingBefore)
     const normal=hit.a===body?hit.normal.slice():hit.normal.map(x=>-x)
     if(separationEnergy>0)separate(cells,offsets,parent.axes,normal,separationEnergy,layout.custom)
     world=replaceParent(intact,parent,split)
     recordBreak({...contributionList(samples),body,on,time:hit.time,detachedAt:world.time,tick:world.tick,normal,
       energy:available,threshold:energy,remainingBefore,
       separationEnergy,impulse:hit.impulse,point:hit.point.slice(),cancelledKicks:parent.kicks.length-parent.kick})
     if(!totals)break
   }
   return api
 }
 // The parent centre is not generally halfway between the extreme cells.
 // Keep it before flight and classify the arm in the actual impact frame.
 const material={position:parent.position.slice(),rotation:parent.rotation.slice(),
   partAt(arm,axes){
     let i=0
     for(let k=2;k>=0;k--)i=i*grid[k]+layout.cell(k,.5+dot(arm,axes[k])/(2*parent.box[k]))
     return firstPart+i
   }}
 // A shared reference gives identical transforms until the first cut.
 // After separation keep tracking that same point in each body's frame.
 const relative=new Map(cells.map((c,i)=>[c.id,offsets[i]]))
 material.pivot=b=>{
   const offset=relative.get(b.id)
   if(!offset)return b.position
   if(world===intact||!intermediate&&world.tick===breaks[0]?.tick)return parent.position
   return sub(b.position,rotate(b.axes,offset))
 }
 const api={fragments,material,prime:()=>api,step,get bodies(){return world===split?split.bodies:visible},
   set observeImpact(fn){observe=split.observeImpact=fn;if(!bonds)intact.observeImpact=fn},
   get events(){return events},get stats(){return stats},get hz(){return world.hz},get tick(){return world.tick},
   get time(){return world.time},get breaks(){return breaks},get damage(){
     if(!bonds)return {...damage}
     const report=bonds.report()
     if(distribution)report.distribution={...distribution}
     if(grouped)report.diagnostic=false
     const result={...damage,bonds:report}
     if(profile)result.planeEnergyPerArea=profile.values.map(axis=>axis.slice())
     return result
   }}
 if(totals)api.workTotals=()=>({...totals})
 if(history)api.groupHistory=()=>({history,final:bonds.usage(),tick:world.tick,axis:grid.findIndex(n=>n>1),
   masses:Float64Array.from(pieces,p=>p.mass),...bonds.geometry()})
 return api
}
