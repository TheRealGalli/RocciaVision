// Dependent pieces are measured after the translation solve. Their local Y
// runs from a to b, so bottom and top remain meaningful at any inclination.
import {add,sub,mul,dot,basis,vector,fields,requireDesign as check} from './design-geometry.js'

const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const unit=v=>mul(v,1/Math.hypot(...v))
function axes(Y,side,label){
 // Choose a deterministic fallback. Provide side to prevent a frame switch
 // between two poses, e.g. Z for diagonals that remain in the XY plane.
 const dir=side??basis.reduce((u,v)=>Math.abs(dot(Y,u))<=Math.abs(dot(Y,v))?u:v)
 const z=cross(dir,Y)
 check(Math.hypot(...z)>1e-8*Math.hypot(...dir),label+' side must be transverse to the member')
 const Z=unit(z)
 return [unit(cross(Y,Z)),Y,Z]
}

export function designMembers(layout,members){
 function point(ref){
  const {part,offset}=layout.lookup(ref)
  return add(part.center,offset)
 }
 layout.expand(members,'members',(m,label,read,i,count)=>{
  fields(m,['name','a','b','section','radius','innerRadius','side','trim','part','anchors','color','metal','density'],label)
  const {a,b,side,section,trim=[0,0],...raw}=m
  const start=point(a),d=sub(point(b),start),length=Math.hypot(...d)
  check(length>=1e-9,label+' needs two distinct anchors')
  check(Array.isArray(trim)&&trim.length===2,label+' needs trim [start,end]')
  const first=read(trim[0],'trim[0]'),last=read(trim[1],'trim[1]')
  const height=length-first-last
  check(height>=1e-9,label+' trim removes the entire member')
  const Y=unit(d),frame=axes(Y,side===undefined?undefined:vector(side,read,'side'),label)
  if(section!==undefined){
   check(Array.isArray(section)&&section.length===2,label+' needs section [width,depth]')
   raw.size=[section[0],height,section[1]]
  }else raw.height=height
  const p=layout.insert(raw,read,i,count,frame)
  p.center=add(start,mul(Y,first+height/2))
 })
}
