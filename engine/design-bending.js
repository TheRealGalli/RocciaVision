// Linear Euler-Bernoulli estimate for one prismatic member. Dimensions
// come from the solved design. Force and modulus are explicit SI inputs.
import {fields,requireDesign as check} from './design-geometry.js'
import {designVolume} from './design-mass.js'

const positive=v=>Number.isFinite(v)&&v>0
const gravity=9.81

function section(p,i,j,scale){
 const volumeM3=designVolume(p)*scale**3
 if(p.size){
   const depth=p.size[j]*scale
   return {volumeM3,spanM:p.size[i]*scale,depth,secondMomentM4:p.size[3-i-j]*scale*depth**3/12}
 }
 check(p.height&&i===1,'bending needs a box or a cylinder or tube along local y')
 const r=p.radius*scale,q=p.innerRadius*scale
 // Factored difference of fourth powers for thin concentric tubes.
 const secondMomentM4=Math.PI/4*((p.radius-p.innerRadius)*scale)*(r+q)*(r*r+q*q)
 return {volumeM3,spanM:p.height*scale,depth:2*r,secondMomentM4}
}

// At the critical section the response is proportional to P + kW.
// Invert it at fixed distributed load, retaining negative intercepts.
function pointLimit(limits,P,W,fixed,stress,deflection){
 const close=(a,b,scale=0)=>Math.abs(a-b)<=16*Number.EPSILON*Math.max(Math.abs(a),Math.abs(b),scale)
 function intercept(limit,current,k){
   if(limit===undefined)return null
   const offset=k*W
   const capacity=limit/(current/(P+offset))
   check(positive(capacity),'bending.forceLimit exceeds numeric range')
   if(close(capacity,offset))return 0
   return close(capacity,P+offset)?P:capacity-offset
 }
 const byStressN=intercept(limits.maxStressMPa,stress,1/2)
 const byDeflectionN=intercept(limits.maxDeflectionMm,deflection,fixed?3/8:5/8)
 const cap=Math.min(byStressN??Infinity,byDeflectionN??Infinity)
 // Subtracting the uniform-load offsets can leave a tiny residual.
 // Compare the two limits at the scale of the original forces.
 const governing=byStressN!==null&&byDeflectionN!==null&&close(byStressN,byDeflectionN,W)?
   'both':cap===byStressN?'stress':'deflection'
 const status=cap<0?'distributedOverLimit':cap<P?'aboveLimit':'withinLimits'
 return {status,forceN:cap<0?null:cap,marginN:cap<0?null:cap-P,byStressN,byDeflectionN,governing}
}

// Both load cases attain maximum absolute moment at the same section,
// and maximum deflection at the same station. Loads act in one direction.
function response(geometry,loads,youngGPa,density,limits){
 const {spanM:L,secondMomentM4:I,depth,volumeM3}=geometry
 const {forceN:P,uniformNPerM,selfWeight,support}=loads
 const fixed=support==='cantilever'
 const massKg=density===undefined?null:volumeM3*density
 const selfWeightN=selfWeight?massKg*gravity:0
 const totalUniformNPerM=uniformNPerM+selfWeightN/L
 const W=totalUniformNPerM*L,totalForceN=P+W
 const maxMomentNm=L*(P+W/2)/(fixed?1:4)
 const maxStressMPa=maxMomentNm*depth/(2*I)*1e-6
 const scaleMm=1000*L**3/(youngGPa*1e9*I)
 const maxDeflectionMm=scaleMm*(fixed?P/3+W/8:P/48+5*W/384)
 const deflectionToSpan=maxDeflectionMm/(1000*L)
 check([scaleMm,totalForceN,maxMomentNm,maxStressMPa,maxDeflectionMm,deflectionToSpan].every(positive)&&
   (massKg===null||positive(massKg))&&(!selfWeight||positive(selfWeightN))&&Number.isFinite(totalUniformNPerM),
   'bending exceeds numeric range')
 const reactionsN=fixed?[totalForceN]:[totalForceN/2,totalForceN/2]
 return {youngGPa,density:density??null,massKg,selfWeightN,totalUniformNPerM,totalForceN,
   reactionsN,maxMomentNm,maxStressMPa,maxDeflectionMm,deflectionToSpan,
   ...(limits?{forceLimit:pointLimit(limits,P,W,fixed,maxStressMPa,maxDeflectionMm)}:{})}
}

// Evaluate displacement and its analytic derivative with a single
// caller-owned scratch record. Both profiles and native surfaces use it.
function curve({spanM:L,secondMomentM4:I,youngGPa,forceN:P,totalUniformNPerM:q,support}){
 const fixed=support==='cantilever',W=q*L
 const scale=L**2/(youngGPa*1e9*I)
 return (fraction,out)=>{
   const u=fixed?fraction:Math.min(fraction,1-fraction)
   out.momentNm=fixed?L*(1-u)*(P+W*(1-u)/2):L*u*(P+W*(1-u))/2
   out.deflectionMm=1000*L*scale*(fixed?
     u*u*(P*(3-u)/6+W*(6-4*u+u*u)/24):
     u*(P*(3-4*u*u)/48+W*(1-2*u*u+u**3)/24))
   out.slope=scale*(fixed?
     u*(P*(2-u)/2+W*(3-3*u+u*u)/6):
     (fraction>.5?-1:1)*(P*(3-12*u*u)/48+W*(1-6*u*u+4*u**3)/24))
 }
}

// Positions in the original assembly frame. The design stays at rest.
function profile(p,i,j,scale,samples,result){
 const L=result.spanM,evaluate=curve(result),row={}
 const direction=result.selfWeight?[0,-1,0]:p.axes[j]
 return Array.from({length:samples},(_,n)=>{
   const fraction=n/(samples-1),xM=L*fraction
   evaluate(fraction,row)
   const {momentNm,deflectionMm,slope}=row
   const stressMPa=result.maxStressMPa*(momentNm/result.maxMomentNm)
   const point=p.center.map((v,k)=>v+((xM-L/2)*p.axes[i][k]+deflectionMm*.001*direction[k])/scale)
   check(point.every(Number.isFinite)&&Number.isFinite(stressMPa)&&Number.isFinite(slope),'bending profile exceeds numeric range')
   return {fraction,xM,deflectionMm,momentNm,stressMPa,point}
 })
}

// Conservative point travel under the same section transform used by
// the cloud. The largest absolute slope is at the free tip or at either
// simple support. The outer fibre moves by the chord of that rotation.
export function displacementBoundMm(beam){
 const tip={}
 curve(beam)(beam.support==='cantilever'?1:0,tip)
 const depthMm=1000*beam.spanM/beam.spanToDepth
 const chordMm=depthMm*Math.sin(Math.atan(Math.abs(tip.slope))/2)
 const bound=beam.maxDeflectionMm+chordMm
 check(Number.isFinite(bound)&&beam.maxStressMPa/(1000*beam.youngGPa)<1,
   'loaded gap outside bending geometry range')
 return bound
}

// Transport plane sections along the small-deflection centreline. End-cap
// normals are axial and wall normals transverse on every supported solid,
// so the section rotation also transports their unit normals exactly.
export function bendingTransform(layout,frame,result){
 const p=layout.table.get(result.part).p
 const i='xyz'.indexOf(result.axis),j='xyz'.indexOf(result.loadAxis)
 const sign=result.selfWeight?-Math.sign(p.axes[j][1]):1
 const mm=.001/frame.metresPerUnit,span=result.spanM/frame.metresPerUnit
 const evaluate=curve(result),row={}
 // The peak curvature times the outer-fibre distance bounds the risk of
 // locally folding a section. This is a geometry guard, not a strength test.
 check(result.maxStressMPa/(1000*result.youngGPa)<1&&
   Number.isFinite(span)&&result.maxDeflectionMm*mm<=1e8,'bending deformation outside geometric range')
 function apply(v){
   const t=Math.max(0,Math.min(1,.5+v[i]/span))
   evaluate(t,row)
   const slope=sign*row.slope,c=1/Math.sqrt(1+slope*slope),s=slope*c
   const y=v[j],normal=v[3+i]
   v[i]-=y*s
   v[j]=y*c+sign*row.deflectionMm*mm
   v[3+i]=normal*c-v[3+j]*s
   v[3+j]=normal*s+v[3+j]*c
 }
 return {part:p.part,apply}
}

export function designBending(layout,options,report){
 fields(options,['part','axis','loadAxis','support','forceN','youngGPa','uniformNPerM','selfWeight','variants','samples','deform','forceLimit'],'bending')
 const {forceLimit}=options
 if(forceLimit!==undefined){
   fields(forceLimit,['maxStressMPa','maxDeflectionMm'],'bending.forceLimit')
   const values=Object.values(forceLimit)
   check(values.length&&values.every(positive),'bending.forceLimit needs at least one positive finite limit')
 }
 const {part,axis,loadAxis,support,forceN,youngGPa,uniformNPerM=0,selfWeight=false,variants,samples}=options
 check(options.deform===undefined||typeof options.deform==='boolean','bending.deform needs a boolean')
 const axes=['x','y','z'],i=axes.indexOf(axis),j=axes.indexOf(loadAxis)
 check(i>=0&&j>=0&&i!==j,'bending needs distinct local axis and loadAxis')
 const fixed=support==='cantilever'
 check(fixed||support==='simplySupported','bending.support needs cantilever or simplySupported')
 check(positive(youngGPa),'bending.youngGPa needs a positive finite number')
 check(typeof selfWeight==='boolean','bending.selfWeight needs a boolean')
 for(const [name,x] of Object.entries({forceN,uniformNPerM}))
   check(Number.isFinite(x)&&x>=0,'bending.'+name+' needs a nonnegative finite number')
 check(forceN>0||uniformNPerM>0||selfWeight,'bending needs a positive load')
 check(samples===undefined||Number.isInteger(samples)&&samples>=3&&samples<=33&&samples%2===1,
   'bending.samples needs an odd integer from 3 to 33')
 if(variants!==undefined){
   check(Array.isArray(variants)&&variants.length>=1&&variants.length<=8,'bending.variants needs 1..8 materials')
   const names=new Set()
   for(const v of variants){
     fields(v,['name','youngGPa','density','stressLimitMPa'],'bending.variants')
     if(v.stressLimitMPa!==undefined)check(forceLimit&&positive(v.stressLimitMPa),
       'bending.variants.stressLimitMPa needs bending.forceLimit and a positive finite number')
     check(typeof v.name==='string'&&v.name.trim()&&v.name.length<=64&&!names.has(v.name),
       'bending.variants needs distinct material names of 1..64 characters')
     names.add(v.name)
     check(positive(v.youngGPa)&&positive(v.density),'bending.variants needs positive youngGPa and density')
   }
 }
 if(!report.constrained)return {status:'unresolved',reason:'unresolvedPlacement'}
 const p=layout.table.get(part)?.p
 check(p,'bending.part needs a solved part name')
 if(selfWeight){
   check(positive(p.density),'bending.selfWeight needs part density in kg/m³')
   check(Math.hypot(p.axes[j][0],p.axes[j][2])<=1e-12,'bending.selfWeight needs a vertical loadAxis')
 }
 const scale={mm:.001,cm:.01,m:1}[report.unit]
 const geometry=section(p,i,j,scale)
 const {spanM,secondMomentM4,depth,volumeM3}=geometry,spanToDepth=spanM/depth
 check([spanM,secondMomentM4,volumeM3,spanToDepth].every(positive),'bending exceeds numeric range')
 const loads={support,forceN,uniformNPerM,selfWeight}
 const result={status:'estimate',model:'Euler-Bernoulli',part,axis,loadAxis,...loads,
   spanM,secondMomentM4,spanToDepth,...response(geometry,loads,youngGPa,p.density,forceLimit),
   loadAt:forceN?(fixed?'freeEnd':'midspan'):'distributed',maxStressAt:fixed?'fixedEnd':'midspan',
   limits:'One slender, homogeneous, linearly elastic member. Small deflection. No joint, shock, shear deformation or failure analysis.'}
 if(variants)result.variants=variants.map(v=>{
   const limits=v.stressLimitMPa===undefined?forceLimit:{...forceLimit,maxStressMPa:v.stressLimitMPa}
   return {name:v.name,...response(geometry,loads,v.youngGPa,v.density,limits)}
 })
 if(samples)result.profile=profile(p,i,j,scale,samples,result)
 return result
}
