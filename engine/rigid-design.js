// Nominal dimensions and constraints determine the initial pose. Motion,
// impulses and the floor always use SI, including for a design in mm.
import {designKey} from './design-key.js'
import {design3d} from './design-3d.js'
import {boxCuts} from './core/rigid-cuts.js'
import {createGranular} from './core/granular.js'

const check=(ok,msg)=>{if(!ok)throw Error('rigid design: '+msg)}
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const common=['velocity','angularVelocity','heldVelocity','heldAngularVelocity','mass','release','restitution','friction','inertia','fixed','track','kicks']
const boxOnly=['spring','planar']

// One private nominal assembly per process. Count geometry solves separately
// from simulations, without exposing keys or changing the scene report.
let previous,runs=0,hits=0
export function rigidDesignCacheInfo(){return {runs,hits}}

function geometry(design,key){
 if(previous&&previous.key===key){
   hits++
   return previous.model
 }
 runs++
 const {pass,unit,frame,parts}=design3d({design,detail:'full'})
 check(pass,'unresolved design or failed checks, inspect design_3d')
 check(parts.length<=32,'expected at most 32 parts after repeat')
 return {unit,frame,parts}
}

// Columns are the world directions of the part's local axes. Use the
// largest diagonal near half turns, where dividing by w is unstable.
function rotation(A){
 const trace=A[0][0]+A[1][1]+A[2][2]
 if(trace>0){
   const s=2*Math.sqrt(1+trace)
   return [(A[1][2]-A[2][1])/s,(A[2][0]-A[0][2])/s,(A[0][1]-A[1][0])/s,s/4]
 }
 const i=A[0][0]>A[1][1]?(A[0][0]>A[2][2]?0:2):(A[1][1]>A[2][2]?1:2)
 const j=(i+1)%3,k=(i+2)%3,s=2*Math.sqrt(1+A[i][i]-A[j][j]-A[k][k])
 const q=[]
 q[i]=s/4
 q[j]=(A[i][j]+A[j][i])/s
 q[k]=(A[i][k]+A[k][i])/s
 q[3]=(A[j][k]-A[k][j])/s
 return q
}

function split(bodies,fracture){
 check(record(fracture),'expected fracture options')
 const {body}=fracture,parent=bodies.find(b=>b.id===body)
 check(parent?.size&&!parent.fixed,'fracture.body must name a movable box')
 const {count:n}=boxCuts(fracture,check)
 let {firstPart}=fracture
 // Automatic allocation preserves all original labels. An explicit range
 // can reuse the parent's part ID, but never a surviving ID or body name.
 const reserved=new Set()
 for(const b of bodies){
   if(b!==parent||firstPart===undefined)reserved.add(b.part)
   const match=/^fragment-(0|[1-9]\d*)$/.exec(b.id)
   if(match)reserved.add(Number(match[1]))
 }
 function available(first){
   for(let j=0;j<n;j++)if(reserved.has(first+j))return false
   return true
 }
 if(firstPart===undefined){
   firstPart=0
   while(!available(firstPart))firstPart++
 }
 check(Number.isInteger(firstPart)&&firstPart>=0&&firstPart+n<=0x1000000&&available(firstPart),'unavailable fracture.firstPart range')
 delete parent.part
 return {...fracture,firstPart}
}

export function rigidDesign(spec){
 check(record(spec),'expected a rigid scene')
 const {design,properties={},fracture,...scene}=spec
 for(const key of ['bodies','origin','units'])check(!Object.hasOwn(scene,key),'design already defines '+key)
 check(record(properties),'expected properties keyed by part name')
 const key=designKey(design)
 const {unit,frame,parts}=geometry(design,key)
 const metres={mm:.001,cm:.01,m:1}[unit],units=1/frame.metresPerUnit
 const origin=frame.center.map(x=>-x*frame.scale)
 const unknown=new Set(Object.keys(properties))
 const bodies=parts.map(p=>{
   check(p.size||(p.radius!==undefined&&p.height===undefined),p.name+' must be a box or a sphere, cylinders are unsupported')
   const props=Object.hasOwn(properties,p.name)?properties[p.name]:{}
   unknown.delete(p.name)
   check(record(props),'expected dynamic properties for '+p.name)
   for(const k of Object.keys(props))check(common.includes(k)||(p.size&&boxOnly.includes(k)),p.name+' unsupported dynamic property '+k)
   // The solver derives moments from the SI dimensions and uniform mass.
   // Setting explicit inertia would disable uniform-density fracture.
   check(p.mass===undefined||props.mass===undefined,p.name+' choose design density or properties.mass')
   const derived=p.mass===undefined?{}:{mass:p.mass}
   const shape=p.size?{size:p.size.map(x=>x*metres)}:{radius:p.radius*metres}
   return {id:p.name,part:p.part,color:p.color,position:p.center.map(x=>x*metres),rotation:rotation(p.axes),...shape,...props,...derived}
 })
 check(!unknown.size,'unknown part '+unknown.values().next().value)
 // A kinematic track is absolute. It cannot overwrite the solved initial pose.
 const world=createGranular({bodies:bodies.map(({color,part,...b})=>b)}).prime()
 for(const b of world.bodies)if(b.track){
   const rest=bodies[b.index].position
   check(b.position.every((x,k)=>Math.abs(x-rest[k])*units<1e-6),b.id+' track must start at the design position in metres')
 }
 if(fracture!==undefined)scene.fracture=split(bodies,fracture)
 // Save only successfully validated geometry. Every call builds fresh SI
 // arrays, applies properties and allocates fragment IDs independently.
 if(key!==undefined&&key!==previous?.key){
   const model={unit,frame,parts:parts.map(({name,part,color,center,axes,size,radius,mass})=>
     ({name,part,color,center,axes,size,radius,mass}))}
   if(Buffer.byteLength(JSON.stringify(model))<=8192)previous={key,model:structuredClone(model)}
 }
 return {...scene,units,origin,bodies}
}
