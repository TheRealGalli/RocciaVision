import fs from 'node:fs'
import path from 'node:path'
import {inside} from './scenefile.js'
import {publishExclusive,writeParticleRows} from './particle-pack.js'
import {checkFiberPair} from './core/fiber-check.js'
import {FIBER_HZ} from './core/motion-rig-physics.js'
import {compileRig,sampleRig,worldPoint,worldNormal,sub,len,mul,add,unit} from './core/motion-rig.js'

const number=(minimum,maximum,type='number')=>({type,minimum,maximum})
const list=(items,minItems,maxItems=minItems)=>({type:'array',items,minItems,maxItems})
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const vector=list(number(-900,900),3),track={oneOf:[vector,list(list(number(-900,900),4),2,64)]}
const color={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
const anchor={type:'string',pattern:'^[a-zA-Z][a-zA-Z0-9_-]{0,30}:(?:[0-9]|1[0-2])$'}
const phase=number(0,1)
const contact=object({from:phase,to:phase,at:{oneOf:[vector,anchor]},ease:number(0,.5)},['from','to','at'])
const chain=object({
 name:{type:'string',pattern:'^[a-zA-Z][a-zA-Z0-9_-]{0,30}$'},
 root:{oneOf:[anchor,track]},lengths:list(number(1,900),1,12),target:track,pole:vector,
 radius:number(.5,180),color,jointColor:color,kick:vector,contacts:list(contact,0,32),
 links:{type:'boolean',description:'Bake alternating oval links instead of bars and joint balls.'},
 physics:object({selfContact:{type:'boolean'},pinTip:{type:'boolean'},gravity:list(number(-5000,5000),3),damping:number(0,40),
   stiffness:number(0,1),mass:number(.05,100),impulse:list(number(-3000,3000),3),
   iterations:number(2,32,'integer'),floor:number(-1800,1800),maxBend:number(10,175)}),
 power:{oneOf:[number(1.05,16),list(list(number(0,16),2),2,64)]}
},['name','root','lengths','target','pole'])
const physics=object({
 contacts:{type:'boolean',description:'Enable self contact and contact with other opted-in fibers.'},
 friction:number(0,2),path:list(vector,5,61),
 pins:list(object({index:number(1,59,'integer'),from:phase,to:phase,track:list(list(number(-900,900),4),2,64)},['index','track']),0,8),
 segments:number(4,60,'integer'),iterations:number(2,32,'integer'),mass:number(.05,100),slack:number(1,3),
 gravity:list(number(-5000,5000),3),damping:number(0,40),radius:number(0,300),floor:number(-1800,1800),
 spheres:list(object({center:{oneOf:[vector,anchor]},radius:number(.1,900)},['center','radius']),0,6),
 drive:object({signal:{type:'string',pattern:'^[a-zA-Z][a-zA-Z0-9_]{0,59}$'},force:list(number(-5000,5000),3)},['signal','force']),
 impulse:list(number(-3000,3000),3),guide:number(0,200),compliance:number(0,.01),stiffness:number(0,1)
})
const fiber=object({from:anchor,to:anchor,strands:number(1,128,'integer'),spread:number(0,300),
 twist:number(-16,16),bend:track,kick:vector,color,physics},['from','to'])
export const motionRigSchema=object({
 name:{type:'string',pattern:'^[a-zA-Z0-9_-]{1,60}$'},count:number(100,262144,'integer'),
 clock:{type:'string',enum:['shot','sequence'],default:'shot',description:'Use sequence to carry the same pose and fiber simulation across adjacent shots of this rig.'},
 storage:{type:'string',enum:['exact','raw'],default:'exact'},chains:list(chain,1,8),fibers:list(fiber,0,12),
 fiberCheck:{...object({pair:list(number(0,11,'integer'),2),ticks:number(1,720,'integer')},['pair','ticks']),
   description:'Check clearance between two zero-based fibers with physics over 1–720 steps at 120 Hz. Silent linear progress, linear interpolation between steps. Diagnostic only.'}
},['name','chains'])

// Accumulate an oriented camera-space box while traversing the rig study.
// Perspective projection uses the same short-side unit as core/stage.js.
function cameraEnvelope([width,height]){
 const turn=15,tilt=9,lens=1500,a=turn*Math.PI/180,b=tilt*Math.PI/180
 const {sin,cos}=Math
 const axes=[[cos(a),0,-sin(a)],[-sin(a)*sin(b),cos(b),-cos(a)*sin(b)],[sin(a)*cos(b),sin(b),cos(a)*cos(b)]]
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
 function include(point,radius){
  for(let k=0;k<3;k++){
   const u=axes[k],p=point[0]*u[0]+point[1]*u[1]+point[2]*u[2]
   lo[k]=Math.min(lo[k],p-radius)
   hi[k]=Math.max(hi[k],p+radius)
  }
 }
 function finish(){
  const target=lo.map((_,k)=>axes.reduce((sum,v,j)=>sum+v[k]*(hi[j]+lo[j])/2,0))
  const [x,y,z]=sub(hi,lo)
  const projected=lens*Math.min(width,height)/1080*Math.max(x/width,y/height)
  const distance=Math.ceil(z/2+Math.max(20,projected/.84))
  return {turn,tilt,lens,target,distance}
 }
 return {include,finish}
}
function diagnose(rig,size=[576,720]){
 const view=cameraEnvelope(size)
 const times=new Set(rig.times)
 for(let i=0;i<=120;i++)times.add(i/120)
 let maxLengthError=0,maxTargetError=0,maxContactError=0,pinned=0,unreachable=0,singular=0,collapsed=0
 const variants=[0,1]
 const physics=rig.parts.filter(q=>q.physics).map(q=>({part:q.id,segments:q.physics.segments,
   hz:FIBER_HZ,restLength:q.physics.pathLength??rig.rest.frames[q.id].size[0]*q.physics.slack,maxChord:0}))
 for(const {physics:f} of rig.parts)if(f?.contacts){
   if(f.rest)for(let k=0;k<f.rest.length;k+=3)view.include(f.rest.subarray(k,k+3),f.radius)
   for(const pin of f.pins)for(const key of pin.track)view.include(key.slice(1),f.radius)
 }
 for(const p of times)for(const kick of variants){
   const {poses,frames}=sampleRig(rig,p,kick)
   for(const {name,lengths,physics:settings} of rig.chains){
     const q=poses.get(name)
     if(settings?.pinTip&&q.error>1e-6)throw Error('motion_rig: unreachable dynamic tip '+name+' at p='+p.toFixed(5))
     if(settings&&!settings.pinTip)view.include(q.joints[0],lengths.reduce((a,b)=>a+b,0)+q.radius*1.35)
     for(const joint of q.joints)view.include(joint,q.radius*1.35)
     for(const [i,l] of lengths.entries())
       maxLengthError=Math.max(maxLengthError,Math.abs(len(sub(q.joints[i],q.joints[i+1]))-l))
     if(q.singular)singular++
     if(q.error>1e-4)unreachable++
     maxTargetError=Math.max(maxTargetError,q.error)
     if(q.pinned){
       pinned++
       maxContactError=Math.max(maxContactError,q.error)
       if(q.error>1e-4)throw Error('motion_rig: unreachable contact '+name+' at p='+p.toFixed(5)+' kick='+kick)
     }
   }
   for(const q of physics)q.maxChord=Math.max(q.maxChord,frames[q.part].size[0])
   for(const part of rig.parts)if(part.type==='fiber'){
     const f=frames[part.id]
     if(f.size[0]<.1)collapsed++
     view.include(add(add(f.center,mul(f.axes[0],.5*f.size[0])),f.bend),part.spread)
   }
 }
 const warnings=[]
 for(const q of physics){
   const rest=rig.rest.frames[q.part].size[0]
   q.minSlack=!rig.parts[q.part].physics.rest&&rest>1e-6?Math.max(1,Math.ceil(q.maxChord/rest*1000)/1000):null
 }
 for(const q of physics)if(q.maxChord>q.restLength+1e-5)
   warnings.push('Fiber '+q.part+' exceeds its rest length at some poses. Endpoints take priority. '+
     (q.minSlack&&q.minSlack<=3?'Use physics.slack >= '+q.minSlack+' for these sampled anchors.':'Bring the anchors closer or change the initial chord.'))
 if(unreachable)warnings.push('Some free targets exceed reach. The chain stops on its reach boundary.')
 if(singular)warnings.push('A target or pole is singular. Move the pole or offset the target to avoid a flip.')
 if(collapsed)warnings.push('Fiber endpoints coincide during motion. Inspect the crossing.')
 return {samples:times.size*variants.length,kickValues:variants,maxLengthError,maxTargetError,maxContactError,
   framing:view.finish(),pinned,unreachable,singular,collapsed,slots:rig.length,warnings,...(physics.length?{physics}:{})}
}

const tau=2*Math.PI
function readColor(hex){return hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255)}
// A persistent direction projects onto every Lp surface as the power changes.
// Sample six cube sectors for square profiles, a Fibonacci sphere for joints.
function solid(part,frame,i,n){
 if(part.ring)return ring(part.index,frame,i,n)
 const joint=part.type==='joint',power=frame.power
 let d
 if(joint||power<3){
   const z=1-2*(i+.5)/n,r=Math.sqrt(1-z*z),angle=i*2.399963229728653
   d=[Math.cos(angle)*r,Math.sin(angle)*r,z]
 }else{
   // Weight each pair of cube faces by the area of its rectangular section.
   const [x,y,z]=frame.size,a=y*z,b=x*z,c=x*y
   let s=((i+.5)*.6180339887498949%1)*(a+b+c)
   const k=s<a?0:s<a+b?1:2
   d=[0,0,0];d[k]=((i+.5)*.7548776662466927%1)<.5?-1:1
   d[(k+1)%3]=2*((i+.5)*.5698402909980532%1)-1
   d[(k+2)%3]=2*((i+.5)*.438579021%1)-1
 }
 const q=mul(d,Math.pow(d.reduce((s,v)=>s+Math.abs(v)**power,0),-1/power))
 const g=q.map(v=>Math.sign(v)*Math.abs(v)**(power-1))
 const u=Math.abs(q[0]),v=Math.abs(q[2])
 const groove=joint?(v>.79&&v<.87||v<.075):(u>.54&&u<.6||u>.67&&u<.7||v<.048)
 const tint=groove?.22:joint&&v>.91?1.32:1
 return {point:worldPoint(frame,q),normal:worldNormal(frame,g),tint,metal:groove?.38:.88,light:groove?.3:.92}
}
// Closed racetrack with a round wire. The two end caps extend across
// the joint, successive links use orthogonal section planes at rest.
function ring(index,frame,i,n){
 const [half,r]=frame.size,h=half-.5*r
 const [x,y,z]=frame.axes,u=index%2?z:y,v=index%2?y:z
 const perimeter=4*h+tau*r,s=(i+.5)*perimeter/n
 const side=s<perimeter/2?1:-1,t=side>0?s:s-perimeter/2
 const angle=Math.max(0,t-2*h)/r
 const nx=side*Math.sin(angle),ny=side*Math.cos(angle)
 const along=side*(Math.min(t,2*h)-h)+r*nx
 const a=i*2.399963229728653
 const normal=add(mul(add(mul(x,nx),mul(u,ny)),Math.cos(a)),mul(v,Math.sin(a)))
 const middle=add(add(frame.center,mul(x,along)),mul(u,ny*r))
 return {point:add(middle,mul(normal,.16*r)),normal,tint:1,metal:.94,light:1}
}
function filament(part,frame,i,n){
 const {strands,spread,twist}=part,k=i%strands
 const count=Math.floor((n-1-k)/strands)+1,t=Math.floor(i/strands)/(count-1)
 const angle=k*2.399963229728653+tau*twist*t,r=spread*Math.sqrt((k+.5)/strands)
 const c=Math.cos(angle),s=Math.sin(angle),w=4*t*(1-t)
 const point=add(worldPoint(frame,[t,w*r*c,w*r*s]),mul(frame.bend,w))
 // A radial normal perpendicular to the actual curve tangent, including sag.
 const radial=add(mul(frame.axes[1],c),mul(frame.axes[2],s))
 const slope=4*(1-2*t)*(r+frame.bend.reduce((sum,v,j)=>sum+v*radial[j],0))
 const normal=unit(sub(radial,mul(frame.axes[0],slope/frame.size[0])))
 return {point,normal,tint:1,metal:.14,light:1}
}
function bake(rig,count){
 const parts=rig.parts.map(part=>{
   const f=rig.rest.frames[part.id],fiber=part.type==='fiber'
   const [x,y,z]=f.size
   const minimum=fiber?part.strands*(part.physics?.contacts?Math.max(8,part.physics.segments+1):8):part.ring?64:12
   const weight=fiber?Math.max(30,part.physics?.pathLength??x)*Math.sqrt(part.strands)*4:(x*y+y*z+z*x)
   return {...part,minimum,weight}
 })
 const minimum=parts.reduce((s,p)=>s+p.minimum,0)
 if(count<minimum)throw Error('motion_rig: increase count to at least '+minimum+' for these parts and strands')
 const rows=new Float32Array(count*12),total=parts.reduce((s,p)=>s+p.weight,0)
 let cursor=0,cumulative=0,assigned=0
 for(const part of parts){
   const frame=rig.rest.frames[part.id],rgb=readColor(part.color)
   cumulative+=part.weight
   const next=Math.round((count-minimum)*cumulative/total)
   const n=part.count=part.minimum+next-assigned
   assigned=next
   const generate=part.type==='fiber'?filament:solid
   for(let i=0;i<n;i++){
     const {point,normal,tint,light,metal}=generate(part,frame,i,n)
     rows.set(point,cursor);rows[cursor+3]=light
     rows.set(normal,cursor+4);rows[cursor+7]=metal
     for(let j=0;j<3;j++)rows[cursor+8+j]=Math.min(1,rgb[j]*tint)
     rows[cursor+11]=part.id
     cursor+=12
   }
 }
 // Preserve a representative deterministic prefix for every RVP preview.
 let state=0x6ab42d
 for(let i=count-1;i>0;i--){
   state=(Math.imul(state,1664525)+1013904223)>>>0
   const j=Math.floor((state/4294967296)*(i+1))
   for(let k=0;k<12;k++){
     const a=i*12+k,b=j*12+k,v=rows[a];rows[a]=rows[b];rows[b]=v
   }
 }
 const mapping=parts.map(({id,type,name,index,count})=>({id,type,...(name?{name}:{}),index,count}))
 return {rows,mapping}
}

export async function motionRig(root,o,{size}={}){
 if(!path.isAbsolute(root)||!fs.statSync(root).isDirectory())throw Error('motion_rig: absolute project directory required')
 if(!o||typeof o!=='object'||Array.isArray(o))throw Error('motion_rig: expected an object')
 for(const k of Object.keys(o))if(!Object.hasOwn(motionRigSchema.properties,k))throw Error('motion_rig: unknown field '+k)
 const {name,count=32768,chains,fibers=[],storage='exact'}=o
 if(!['exact','raw'].includes(storage))throw Error('motion_rig: storage requires exact or raw to preserve contact precision')
 if(typeof name!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(name))throw Error('motion_rig: use a name of 1–60 letters, digits, _ or -')
 if(!Number.isInteger(count)||count<100||count>262144)throw Error('motion_rig: count must be 100..262144')
 const dir=inside(root,'assets','motion_rig'),stat=fs.lstatSync(dir,{throwIfNoEntry:false})
 if(stat&&!stat.isDirectory())throw Error('motion_rig: assets must be a regular directory')
 const file='assets/'+name+'.rvp',rigFile='assets/'+name+'.rig.json'
 for(const f of [file,rigFile])if(fs.lstatSync(inside(root,f,'motion_rig'),{throwIfNoEntry:false}))
   throw Error('motion_rig: '+f+' already exists. Choose a new name.')
 const motion=structuredClone({kind:'rig',chains,fibers,...(o.clock===undefined?{}:{clock:o.clock})})
 const rig=compileRig(motion),diagnostics=diagnose(rig,size)
 if(o.fiberCheck!==undefined){
   const report=diagnostics.fiberCheck=checkFiberPair(rig,o.fiberCheck)
   if(report.status!=='clear')diagnostics.warnings.push('Fiber pair '+report.pair.join('/')+' in the silent study: '+
     report.status+'. Check fiberCheck.closest and adjust the anchors. This check applies no forces.')
 }
 const {rows,mapping}=bake(rig,count)
 motion.bind=JSON.parse(JSON.stringify(rig.rest.frames))
 const shot={source:file,count,material:'original',effect:'still',
   set:{motion,spin:0,dust:0,bright:.56,shine:.45,shade:.85,rim:.18,twoSided:0}}
 const json=JSON.stringify({format:'vision-rig-1',shot,mapping,diagnostics},null,2)+'\n'
 const result=writeParticleRows(root,file,rows,{storage})
 try{
   publishExclusive(inside(root,rigFile,'motion_rig'),fd=>fs.writeFileSync(fd,json))
 }catch(error){
   fs.unlinkSync(inside(root,file,'motion_rig'))
   throw error
 }
 return {...result,rigFile,rigBytes:Buffer.byteLength(json),mapping,diagnostics,shot}
}
