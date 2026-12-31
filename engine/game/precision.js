// Nominal rigid solids share the same trajectory, hit records and damage
// recipient as fitted volumes. The enclosing sphere is only a search bound.
import {createCylinder,updateCylinder,cylinderTime,cylinderNormal} from './cylinder.js'
import {createOrientedBox,updateOrientedBox,orientedBoxTime,orientedBoxNormal} from './oriented-box.js'

export function createPrecision(part,scale){
  if((part.box===undefined)===(part.cylinder===undefined))throw RangeError('choose one precision shape')
  return part.box!==undefined?createOrientedBox(part.box,scale):createCylinder(part.cylinder,scale)
}
export function updatePrecision(g,rig,id,c,s,first){
  if(g.kind==='box')updateOrientedBox(g,rig,id,c,s,first)
  else updateCylinder(g,rig,id,c,s,first)
}
export function precisionTime(shot,limit,shape){
  return shape.geometry.kind==='box'?orientedBoxTime(shot,limit,shape):cylinderTime(shot,limit,shape)
}
export function precisionNormal(shot,shape,out){
  return shape.geometry.kind==='box'?orientedBoxNormal(shot,shape,out):cylinderNormal(shot,shape,out)
}

// A hollow part's centre can be clear all the way through. For perception
// only, supply inscribed targets on the wall instead of the search bound.
// Share them among all observers and keep them out of the hit hierarchy.
export function precisionSight(player){
  if(!player.parts.some(p=>p.geometry))return null
  const view=Object.create(player),entries=[]
  view.parts=player.parts.map(p=>{
    const g=p.geometry
    if(!g)return p
    const part=Object.create(p)
    if(g.innerRadius){
      const [x,y,z]=g.local
      const u=Math.abs(x)<.8?[0,z,-y]:[-z,0,x],length=Math.hypot(...u)
      const v=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]]
      const radius=(p.cylinder.radius+p.cylinder.innerRadius)*.5/length
      part.spheres=[u,v,u,v].map((dir,i)=>({
        anchor:dir.map((d,k)=>p.anchor[k]+(i<2?radius:-radius)*d),center:[0,0,0]
      }))
    }
    entries.push(part)
    return part
  })
  return function observe(){
    const c=Math.cos(player.angle)*player.scale,s=Math.sin(player.angle)*player.scale
    for(const p of entries){
      if(p.health<=0)continue
      const g=p.geometry
      if(!p.spheres){
        p.radius=g.kind==='box'?Math.min(...g.halfSize):Math.min(g.radius,g.halfHeight)
        continue
      }
      for(const q of p.spheres){
        const t=player.rig?player.rig.point(p.id,q.anchor,q.center):q.anchor
        const x=t[0],y=t[1],z=t[2]
        q.center[0]=player.center[0]+c*x-s*z
        q.center[1]=player.center[1]+player.scale*y
        q.center[2]=player.center[2]+s*x+c*z
        q.radius=Math.min(g.halfHeight,(g.radius-g.innerRadius)*.5)
      }
    }
    return view
  }
}

// A fracture needs a rest-space point. Undo the translation at impact,
// actor yaw and the linear joint transform, then restore the native anchor.
export function precisionAnchor(actor,part,point,t){
  const c=Math.cos(actor.angle)/actor.scale,s=Math.sin(actor.angle)/actor.scale
  const a=part.anchor,b=part.center,start=part.previousCenter
  const dx=point[0]-b[0]+(b[0]-start[0])*(1-t),dz=point[2]-b[2]+(b[2]-start[2])*(1-t)
  const x=c*dx+s*dz,y=(point[1]-b[1]+(b[1]-start[1])*(1-t))/actor.scale,z=c*dz-s*dx
  const slot=actor.rig?.index(part.id)??-1
  if(slot<0)return [a[0]+x,a[1]+y,a[2]+z]
  const m=actor.rig.matrices,k=12*slot
  const u=m[k],v=m[k+1],w=m[k+2],d=m[k+4],e=m[k+5],f=m[k+6],l=m[k+8],o=m[k+9],p=m[k+10]
  const det=u*(e*p-f*o)+v*(f*l-d*p)+w*(d*o-e*l)
  return [a[0]+((e*p-f*o)*x+(w*o-v*p)*y+(v*f-w*e)*z)/det,
    a[1]+((f*l-d*p)*x+(u*p-w*l)*y+(w*d-u*f)*z)/det,
    a[2]+((d*o-e*l)*x+(v*l-u*o)*y+(u*e-v*d)*z)/det]
}
