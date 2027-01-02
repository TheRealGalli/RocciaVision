// Bridge from design_3d to an SI machine and back to Vision's native pose tracks.
import {compileMachine,keys,check} from './runtime.js'
import {poseDesign} from './assembly.js'
import {axisInertia} from './inertia.js'
import {design3d} from '../design-3d.js'
import {buildVideo} from './build-video.js'
import {simulateNetwork} from './network.js'
import {gearVideo} from './gear-source.js'
import {runStudy} from './studies.js'
import {compileCrank} from './crank.js'
import {particleTrails} from './trails.js'

export function prepareMachine(machine,model){
 const spec=structuredClone(machine),loads=[]
 if(model!==undefined){
  keys(model,['design','bindings','reflect'])
  const {design,bindings,reflect=false}=model
  check(typeof reflect==='boolean','reflect must be boolean')
  check(spec.motor,'model requires motor')
  const shafts=compileMachine(spec).snapshot().shafts
  const rest=poseDesign(design,bindings,shafts)
  const joints=rest.set.motion
  check(joints.length===bindings.length&&!bindings.some(b=>b.part.includes('*')),'use explicit resolved part names')
  if(reflect){
   const {frame}=design3d({design})
   for(const [i,b] of bindings.entries()){
    const pivot=joints[i].pivot.map((v,k)=>v/frame.scale+frame.center[k])
    const load=axisInertia(design,[b.part],b.axis,pivot)
    const shaft=b.shaft==='motor'?spec.motor:spec.transmission.find(t=>t.id===b.shaft)
    shaft.inertia=(shaft.inertia??0)+load.inertia
    loads.push({part:b.part,shaft:b.shaft,...load})
   }
  }
 }
 return {spec,loads}
}

// Vision rigid tracks store absolute pivots and orientations relative to the
// source at t=0. Fail on undersampling or offsets rather than silently aliasing.
function videoTrack(model,frames,hz,every,linkage){
 const {design,bindings}=model
 const first=frames[0],last=frames.at(-1)
 check(last.time>0&&last.time<=900,'video requires a duration between 0 (exclusive) and 900 seconds')
 const pose=poseDesign(design,bindings,first.shafts)
 const motion=pose.set.motion.map(({name,firstPart,pivot},i)=>{
  const {axis,shaft}=bindings[i],index=first.shafts.findIndex(s=>s.id===shaft)
  check(Math.abs(first.shafts[index].angle)<1e-12,'video needs a zero rest angle and offset')
  const j='xyz'.indexOf(axis)
  let previous=0
  const poses=frames.map(f=>{
   const angle=f.shafts[index].angle
   check(Math.abs(angle-previous)<Math.PI,'shaft moved by a half turn or more per sample, reduce every or increase hz')
   previous=angle
   const q=[0,0,0,Math.cos(angle/2)]
   q[j]=Math.sin(angle/2)
   return [...pivot,...q]
  })
  return {name,firstPart,rigid:{fps:Math.min(480,Math.max(1,hz/every)),times:frames.map(f=>f.time),poses}}
 })
 if(linkage!==undefined){
  keys(linkage,['rod','slider'])
  check(first.crank&&motion.length<=30,'linkage needs a crank and two free motion tracks')
  const index=bindings.findIndex(b=>b.shaft==='motor'&&b.axis==='z')
  check(index>=0,'linkage needs a motor binding on Z')
  const origin=pose.set.motion[index].pivot
  const {parts,frame}=design3d({design})
  const point=xyz=>xyz.map((v,k)=>origin[k]+v/frame.metresPerUnit)
  const pin=point(first.crank.pin),slider=point(first.crank.slider)
  check(Math.abs(first.crank.rodAngle)<1e-10,'linkage must start at dead centre')
  // Pin and slider tracks use absolute positions. The rod turns around the
  // moving lower pin. Their Z layers can differ without changing planar motion.
  for(const key of ['rod','slider']){
   const part=parts.find(p=>p.name===linkage[key])
   check(part&&!motion.some(j=>j.firstPart===part.part),'missing or duplicate linkage part')
   const rod=key==='rod'
   for(let j=0;j<2;j++){
    const expected=rod?(pin[j]+slider[j])/2:slider[j]
    check(Math.abs(part.pivot[j]-expected)<1e-5,'check linkage rest centre of '+key)
   }
   const poses=frames.map(({crank})=>{
    const a=rod?crank.rodAngle/2:0
    const xyz=point(rod?crank.pin:crank.slider)
    check(xyz.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e8),'linkage outside native range')
    return [...xyz,0,0,Math.sin(a),Math.cos(a)]
   })
   motion.push({firstPart:part.part,rigid:{fps:motion[0].rigid.fps,times:frames.map(f=>f.time),poses}})
  }
 }
 return {source:pose.source,set:{motion}}
}

export function simulateMachine(request){
 if(request?.study!==undefined){
  if(request.detail==='video'&&request.study?.kind==='damage'){
   keys(request,['study','detail','model'])
   keys(request.study,['kind','input'])
   keys(request.model,['partIds','scale'])
   const {partIds,scale}=request.model,{input}=request.study
   const {frames,final}=runStudy({kind:'damage',input,full:true}).result
   check(Array.isArray(partIds)&&partIds.length===input.nodes.length&&partIds.length<=32&&
    new Set(partIds).size===partIds.length&&Array.from(partIds).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffff),
    'damage video needs one unique numeric part ID per node, at most 32')
   check(final.time>0&&final.time<=900&&Number.isFinite(scale)&&scale>0,'invalid duration or scale')
   const times=frames.map(f=>f.time)
   const motion=partIds.map((firstPart,i)=>{
    const poses=frames.map(f=>{
     const xyz=f.nodes[i].map(x=>scale*x)
     check(xyz.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e8),'node outside native range')
     return [...xyz,0,0,0,1]
    })
    return {firstPart,rigid:{fps:Math.min(480,Math.max(1,input.hz/input.every)),times,poses}}
   })
   return {video:{set:{motion}},final,warnings:['Point masses translate only. Supply the rest cloud with matching part IDs and scale.']}
  }
  if(request.detail==='video'&&request.study?.kind==='pair'){
   keys(request,['study','detail','model'])
   keys(request.study,['kind','input'])
   const {input}=request.study
   return gearVideo(input,request.model,runStudy({kind:'pair',input,full:true}).result)
  }
  if(request.detail==='video'&&request.study?.kind==='piston'){
   keys(request,['study','detail','model','linkage'])
   keys(request.study,['kind','input'])
   const {model,linkage,study:{input}}=request
   keys(model,['design','bindings'])
   check(linkage&&model.bindings.every(b=>b.shaft==='motor'&&b.axis==='z'),'piston video needs linkage and motor bindings on Z')
   const {result}=runStudy({kind:'piston',input,full:true})
   check(!result.warnings.length,'piston travel too large, reduce every or increase hz')
   const crank=compileCrank(input.crank)
   const poses=result.frames.map(({time,angle,omega})=>({time,shafts:[{id:'motor',angle,omega}],crank:crank(angle,omega)}))
   return {video:videoTrack(model,poses,result.hz,input.every??1,linkage),final:result.final,hz:result.hz,warnings:result.warnings}
  }
  keys(request,['study'])
  return runStudy(request.study)
 }
 if(request?.build!==undefined){
  keys(request,['build'])
  keys(request.build,['design','stages','seconds','fps','count'])
  const {design,stages,...opts}=request.build
  const {seconds=2,fps=30}=opts
  return {video:buildVideo(design,stages,opts),seconds,fps}
 }
 if(request?.machine?.circuit!==undefined||request?.machine?.actuator!==undefined)return simulateNetwork(request)
 keys(request,['machine','model','steps','every','detail','trails',...(request.detail==='video'?['linkage']:[])])
 const {machine,model,steps=1,every=1,detail='summary',trails}=request
 check(['summary','pose','video','frames'].includes(detail),'unknown detail')
 check(Number.isSafeInteger(every)&&every>=1,'every must be a positive integer')
 if(detail==='pose'||detail==='video')check(model,'provide a model for '+detail)
 const {spec,loads}=prepareMachine(machine,model)
 const sim=compileMachine(spec)
 sim.budget(steps)
 const sample=trails!==undefined||detail==='video'||detail==='frames'
 const frames=[],count=sample?1+Math.ceil(steps/every):1
 const first=sim.snapshot()
 if(trails!==undefined)check(first.particles,'trails require particles')
 check(count<=4096&&count*(1+(first.particles?.length??0)+(first.shafts?.length??0)+(first.probes?.length??0))<=32768,
  'too much output, increase every or use summary')
 // Limit absolute travel, even when a reversal cancels the net angle.
 const limit=detail==='video'?Math.PI/Math.max(...model.bindings.map(({shaft})=>
  shaft==='motor'?1:Math.abs(spec.transmission.find(t=>t.id===shaft).ratio))):Infinity
 let final=first
 if(sample){
  frames.push(first)
  while(final.tick<steps){
   final=sim.step(Math.min(every,steps-final.tick),{},limit)
   frames.push(final)
  }
 }else final=sim.step(steps)
 const result={hz:sim.hz,final,warnings:sim.warnings()}
 if(loads.length)result.loads=loads
 if(detail==='frames')result.frames=frames
 if(detail==='pose')result.pose=poseDesign(model.design,model.bindings,final.shafts)
 if(detail==='video')result.video=videoTrack(model,frames,sim.hz,every,request.linkage)
 if(trails!==undefined)result.trails=particleTrails(frames.map(({time,particles})=>({time,particles})),trails)
 return result
}

// Compile on Node once. Pass this small descriptor plus designCloud to a browser.
export function machinePlayback(machine,model){
 const {spec,loads}=prepareMachine(machine,model)
 const shafts=compileMachine(spec).snapshot().shafts
 const {source,set}=poseDesign(model.design,model.bindings,shafts)
 const rotors=set.motion.map((joint,i)=>{
  const {shaft,axis}=model.bindings[i]
  return {part:joint.firstPart,shaft,axis,pivot:joint.pivot}
 })
 return {spec,loads,source,rotors}
}
