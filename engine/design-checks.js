// Measurements are on the solved solids, before normalization or sampling.
import {requireDesign as check,fields,add,sub,dot,basis,support} from './design-geometry.js'
import {designBore,radialWindow} from './design-bore.js'
import {designContact} from './design-contact.js'

function containment(a,b){
 check(b.size,'inside needs a box as b')
 const d=sub(a.center,b.center)
 return Math.min(...b.axes.map((axis,k)=>b.size[k]/2-Math.abs(dot(axis,d))-support(a,axis)))
}
function measure(r,lookup,read,saveLimits){
 const {part:a,offset:x}=lookup(r.a),{part:b,offset:y}=lookup(r.b)
 if(r.kind==='distance')return {value:Math.hypot(...sub(add(a.center,x),add(b.center,y)))}
 check(a.name===r.a&&b.name===r.b,'only distance accepts anchor names')
 switch(r.kind){
  case 'gap':{
   check(typeof r.axis==='string'&&/^[xyz]$/.test(r.axis),'gap needs axis x, y or z')
   const dir=basis['xyz'.indexOf(r.axis)]
   return {value:dot(sub(b.center,a.center),dir)-support(a,dir)-support(b,dir)}
  }
  case 'inside':return {value:containment(a,b)}
  case 'clearance':{
   const {gap,method}=designContact(a,b)
   return {value:gap,method}
  }
  case 'bore':return designBore(a,b,r.fit,read,saveLimits)
  default:throw Error('design_3d: unknown check, use distance, gap, inside, bore or clearance')
 }
}

export function designChecks(layout,checks,tolerance){
 const results=[]
 layout.expand(checks,'checks',(r,label,read)=>{
  const keys=['kind','a','b','min','max']
  if(r.kind==='gap')keys.push('axis')
  if(r.kind==='bore')keys.push('fit')
  fields(r,keys,label)
  const min=r.min===undefined?0:read(r.min,'min')
  const max=r.max===undefined?undefined:read(r.max,'max')
  check(max===undefined||max>=min,label+' needs max >= min')
  if(r.kind==='clearance')check(min>=0,label+' clearance needs a nonnegative minimum')
  // The insertion solver needs the resolved placement errors even
  // when this rest pose has no axial overlap. Keep them off the wire.
  const m=measure(r,layout.lookup,read,r.kind==='bore'?limits=>{
    const fits=layout.boreFits??=new Map()
    fits.set(results.length,limits)
  }:undefined)
  check(m.value===null||Number.isFinite(m.value),label+' invalid measurement')
  const bound=m.method==='separation-bound'
  if(m.fit?.thermal){
   m.fit.thermal.radialWindowK=radialWindow(layout.boreFits.get(results.length),...m.fit.radial,min,max,tolerance)
  }
  const high=m.fit?m.fit.radial[1]:m.value
  const engaged=!m.fit||m.fit.overlap[0]>=m.minOverlap-tolerance
  const pass=m.value!==null&&engaged&&m.value>=min-tolerance&&
   (max===undefined||(!bound&&high<=max+tolerance))
  if(m.fit&&m.value!==null&&!pass)m.reason=!engaged?'below minimum overlap':
   m.value<min-tolerance?'below minimum radial clearance':'above maximum radial clearance'
  results.push({label,kind:r.kind,a:r.a,b:r.b,...(r.axis?{axis:r.axis}:{}),min,...(max!==undefined?{max}:{}),
   ...m,...(bound&&!pass?{reason:'separation bound insufficient'}:{}),pass})
 })
 return results
}
