// Optional per-actor fall recovery. The map validator checks a candidate
// snapshot without touching the live motor or its currently selected floor.
import {supportOffset} from './map.js'
const eps=1e-8
function check(value,message){
  if(!value)throw RangeError('recovery: '+message)
}
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(Number.isFinite)
function site(spec,plane){
  if(Array.isArray(spec)){
    check(vector(spec,3)&& (plane===null||spec[2]===plane),'expected XYZ on actor plane')
    return {position:spec.slice()}
  }
  check(spec&&typeof spec.on==='string'&&spec.on.length>0&&Object.keys(spec).every(k=>k==='on'||k==='offset'),'expected a support id')
  const offset=spec.offset??[0,0]
  check(vector(offset,2),'expected XZ offset')
  return {on:spec.on,offset:offset.slice()}
}
export function createRecovery(settings,motor){
  if(settings===undefined)return null
  const xy=motor.dimension===2,plane=xy?motor.position[2]:null
  check(settings&&typeof settings==='object'&&Object.keys(settings).every(k=>k==='below'||k==='points'),'expected below and points')
  const {below,points=[motor.position]}=settings
  check(Number.isFinite(below)&&Array.isArray(points)&&points.length>=1&&points.length<=32,'expected finite below and 1..32 points')
  const sites=Array.from(points,s=>site(s,plane))
  const r=motor.radius,h=motor.standingHeight
  function candidate(s,index,map,legacy){
    let pos=s.position
    if(!pos){
      const o=map.elements.find(el=>el.id===s.on)
      if(!o?.solid||o.opening||o.stairs)return
      const offset=supportOffset(o,s.offset)
      const x=o.center[0]+offset[0],z=o.center[2]+offset[1]
      pos=[x,o.center[1]+o.dimensions[1]/2,xy?plane:z]
    }
    const [x,y,z]=pos
    if(y<=below+eps)return
    let floor
    for(const list of [legacy,map.boxes]){
      for(const b of list){
        const {min:a,max:c}=b
        if(x+r<=a[0]+eps||x-r>=c[0]-eps||(!xy&&(z+r<=a[2]+eps||z-r>=c[2]-eps)))continue
        if(y+h>a[1]+eps&&y<c[1]-eps)return
        if(Math.abs(y-c[1])<=eps&&(!s.on||b.elementId===s.on&&list===map.boxes)&&
          x-r>=a[0]-eps&&x+r<=c[0]+eps&&(xy||z-r>=a[2]-eps&&z+r<=c[2]+eps))floor=b
      }
    }
    if(floor)return {index,position:[x,floor.max[1],z],groundId:floor.id}
  }
  function resolve(map,legacy){
    const safe=[]
    for(let i=0;i<sites.length;i++){
      const point=candidate(sites[i],i,map,legacy)
      if(point)safe.push(point)
    }
    check(safe.length,'no supported point with standing clearance')
    return safe
  }
  function select(safe,actors,strict=false){
    for(const point of safe){
      const [x,y,z]=point.position
      const occupied=actors.some(a=>{
        const m=a.motor,p=m.position
        return m!==motor&&a.health>0&&(!strict||a.spec.bodyContact!==false)&&y+h>p[1]&&y<p[1]+m.height&&Math.abs(x-p[0])<r+m.radius&&
          (xy||Math.abs(z-p[2])<r+m.radius)
      })
      if(!occupied)return point
    }
    // Like normal locomotion, actors can overlap if every site is occupied.
    return strict?null:safe[0]
  }
  return {below,resolve,select}
}
