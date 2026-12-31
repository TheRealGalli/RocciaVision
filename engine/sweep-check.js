import {sweepTime} from './sweep-time.js'
// Continuous sphere against fixed spheres. The probe follows a translation
// or a rotation about a fixed line. No mesh, clock sampling or device required.
const tau=2*Math.PI
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const add=(a,b,s=1)=>a.map((v,i)=>v+s*b[i])
const sub=(a,b)=>add(a,b,-1)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const len=v=>Math.hypot(...v)
const scale=(v,s)=>v.map(x=>x*s)
const clamp=x=>Math.max(0,Math.min(1,x))
function check(ok,msg){if(!ok)throw Error('sweep_check: '+msg)}
function fields(o,keys,where){
 check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k)),where+' expects '+keys.join(', '))
}
function number(v,lo,hi,name){
 check(Number.isFinite(v)&&v>=lo&&v<=hi,name+' outside '+lo+'..'+hi)
 return v
}
function xyz(v,name){
 check(Array.isArray(v)&&v.length===3,name+' must be XYZ')
 return Array.from(v,x=>number(x,-1e6,1e6,name))
}
function ball(o,name){
 fields(o,['center','radius'],name)
 return {center:xyz(o.center,name+'.center'),radius:number(o.radius,0,1e6,name+'.radius')}
}
const vector={type:'array',items:{type:'number'},minItems:3,maxItems:3}
const sphere={type:'object',properties:{center:vector,radius:{type:'number',minimum:0}},required:['center','radius'],additionalProperties:false}
export const sweepSchema={
 unit:{type:'string',enum:['mm','cm','m','in','unit']},
 probe:sphere,stops:{type:'array',minItems:1,maxItems:64,items:sphere},
 motion:{type:'object',properties:{shift:vector,pivot:vector,axis:vector,degrees:{type:'number',minimum:-360,maximum:360}},
  additionalProperties:false,description:'Either shift, or pivot + axis + signed degrees, right handed.'},
 clearance:{type:'number',minimum:0},duration:{type:'number'},fps:{type:'number'},
 easing:{type:'string',enum:['linear','smooth','pchip','c2']},
 keys:{type:'array',minItems:2,maxItems:8,items:{type:'array',minItems:2,maxItems:2,items:{type:'number'}},
  description:'Optional [local seconds,progress] keys. Span 0..duration with progress 0..1, holds and reversals allowed.'}
}
export function sweepCheck(input){
 fields(input,Object.keys(sweepSchema),'input')
 const {unit,stops,motion,clearance=0,duration=1,fps=24,easing='linear'}=input
 check(sweepSchema.unit.enum.includes(unit),'unknown unit')
 check(sweepSchema.easing.enum.includes(easing),'easing must be linear, smooth, pchip or c2')
 number(clearance,0,1e6,'clearance');number(duration,.001,900,'duration');number(fps,1,240,'fps')
 const probe=ball(input.probe,'probe')
 check(Array.isArray(stops)&&stops.length>0&&stops.length<=64,'provide 1..64 stops')
 const fixed=Array.from(stops,(o,i)=>ball(o,'stops['+i+']'))
 const clock=sweepTime(input.keys,duration,fps,easing)
 const line=motion!=null&&Object.hasOwn(motion,'shift')
 fields(motion,line?['shift']:['pivot','axis','degrees'],'motion')
 let at,solve
 const start=probe.center
 if(line){
  const shift=xyz(motion.shift,'shift'),travel=len(shift)
  check(travel>1e-9,'zero or negligible shift')
  const dir=scale(shift,1/travel)
  at=t=>add(start,shift,t)
  solve=(center,r,eps)=>{
    const target=sub(center,start),u=dot(target,dir),h=len(add(target,dir,-u))
    const dx=h>0&&Math.abs(r-h)<=eps?0:Math.sqrt(Math.max(0,(r-h)*(r+h)))
    return {poses:[clamp(u/travel)],ranges:h<=r+eps?[[(u-dx)/travel,(u+dx)/travel]]:[]}
  }
 }else{
  const pivot=xyz(motion.pivot,'pivot'),axis=xyz(motion.axis,'axis')
  const deg=number(motion.degrees,-360,360,'degrees'),theta=Math.abs(deg)*tau/360
  check(len(axis)>1e-9&&theta>1e-9,'zero or negligible axis or angle')
  const dir=scale(axis,Math.sign(deg)/len(axis)),c=add(pivot,dir,dot(sub(start,pivot),dir))
  const radial=sub(start,c),R=len(radial),side=cross(dir,radial)
  at=t=>add(add(c,radial,Math.cos(theta*t)),side,Math.sin(theta*t))
  solve=(center,r,eps)=>{
   const q=sub(center,c),axial=dot(q,dir),v=add(q,dir,-axial),b=len(v)
   // A point on the rotation axis has constant separation. The projected
   // radius may retain a few ulps after normalizing a tilted axis.
   if(R<=eps||b<=eps)return {poses:[0],ranges:len(sub(center,start))<=r+8*eps?[[0,1]]:[]}
   const minimum=Math.hypot(R-b,axial),maximum=Math.hypot(R+b,axial)
   const phase=Math.atan2(dot(v,side),dot(v,radial))
   const poses=[0,1],ranges=[]
   // Chord length gives half-width without acos(1-epsilon).
   const width=minimum>0&&Math.abs(r-minimum)<=eps?0:2*Math.asin(Math.sqrt(clamp((r-minimum)*(r+minimum)/(4*R*b))))
   if(r>=maximum)ranges.push([0,1])
   for(let j=-1;j<=2;j++){
    const t=phase+j*tau
    if(t>0&&t<theta)poses.push(t/theta)
    if(r+eps>=minimum&&r<maximum)ranges.push([(t-width)/theta,(t+width)/theta])
   }
   return {poses,ranges}
  }
 }
 const pairs=fixed.map(({center,radius},index)=>{
    const sum=radius+probe.radius,r=sum+clearance
    // At an exact grazing hit the radius difference is zero. Rounding
    // this into a nonzero chord creates a fictitious time interval.
    const size=Math.max(1,len(center),len(start),r,line?len(motion.shift):len(motion.pivot))
    const {poses,ranges}=solve(center,r,8*Number.EPSILON*size)
    const gap=t=>len(sub(center,at(t)))-sum
    let best=clock.min
    for(const x of [clock.max,...poses])if(x>=clock.min&&x<=clock.max&&gap(x)<gap(best))best=x
    const minGap=gap(best)
    const uncertainty=64*Number.EPSILON*Math.max(size,len(at(best)))
    const status=minGap<clearance-uncertainty?'inside':minGap>clearance+uncertainty?'outside':'boundary'
    const intervals=status==='outside'?[]:clock.intervals(ranges)
    if(status==='boundary'&&!intervals.length)intervals.push(...clock.intervals([[best,best]]))
    return {index,status,minGap,at:clock.first(best),position:at(best),intervals}
 })
 const first=pairs.flatMap(p=>p.intervals.map(t=>({index:p.index,...t}))).sort((a,b)=>a.enter-b.enter)[0]??null
 return {unit,duration,fps,easing,clearance,kind:line?'translation':'rotation',clear:pairs.every(p=>p.status==='outside'&&!p.intervals.length),first,pairs}
}
