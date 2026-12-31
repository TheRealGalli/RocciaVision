// Parallel shaft and bore. Clip the relative trajectory to axial
// engagement before taking any radial extrema, including limit values.
import {dot,sub,requireDesign as check} from './design-geometry.js'
import {radialWindow} from './design-bore.js'
import {linear,shift} from './design-sweep.js'

const {min,max,abs,hypot}=Math
const clip=(x,l=0,r=1)=>max(l,min(r,x))

// Closure of the interval with |z| < half. A whole stage of end-face
// tangency must not extend an adjacent interval of positive engagement.
function window(z,end,half,noise){
 if(half<=0)return
 const snap=v=>abs(abs(v)-half)<=noise?Math.sign(v)*half:v
 const l=snap(z),r=snap(end)
 if(min(l,r)>=half||max(l,r)<=-half)return
 if(l===r)return [0,1]
 const a=(-half-l)/(r-l),b=(half-l)/(r-l)
 return [clip(min(a,b)),clip(max(a,b))]
}

// Eccentricity is the norm of an affine 2D vector. The maximum is
// attained at an endpoint. Its minimum is the clamped projection of
// the origin. Position tolerance flattens the favourable gap wherever
// that norm falls below the radial error. Prefer the earliest such pose.
function closest(x,y,u,v,radial,l,r){
 const length=hypot(u,v)
 if(!length)return l
 const dx=u/length,dy=v/length
 const lateral=abs(x*dy-y*dx)
 const lead=radial>lateral?Math.sqrt((radial-lateral)*(radial+lateral)):0
 return clip((-(x*dx+y*dy)-lead)/length,l,r)
}

export function designInsertion(layout,nominal,measurements,index,tolerance){
 check(Number.isInteger(index)&&index>=0,'motionCheck.insertion needs a nonnegative index')
 const m=measurements[index]
 check(m?.kind==='bore','motionCheck.insertion needs an expanded bore check index')
 check(m.min>=0,'motionCheck.insertion needs nonnegative bore min for a sliding fit')
 const {a,b}=m,ja=nominal.get(a),jb=nominal.get(b)
 check(a!==b&&(ja||jb),'insertion needs distinct parts with a joint on at least one')
 const A=layout.table.get(a).p,B=layout.table.get(b).p
 const bounds=layout.boreFits?.get(index)
 check(bounds,'motionCheck.insertion requires bore.fit')
 const identity={check:index,a,b}
 if(!m.fit||!linear(ja)||!linear(jb))
   return {...identity,status:'unresolved',reason:!m.fit?'axesNotParallel':'unsupportedMotion'}
 const {radial,axial,minOverlap}=bounds
 const low=m.fit.diametral[0]/2,high=m.fit.diametral[1]/2
 const [X,Y,Z]=B.axes,rest=sub(A.center,B.center)
 const reach=(A.height+B.height)/2,cap=min(A.height,B.height)
 const n=ja?.stage?.rate??jb?.stage?.rate??1
 const relative=p=>sub(rest,sub(shift(jb,p),shift(ja,p)))
 const out={...identity,possible:[],guaranteed:[],nominal:[],
   minimum:null,maximum:null,nominalMinimum:null,nominalInterference:false,peakOverlap:{value:0,p:0}}
 for(let step=0;step<n;step++){
   const d=relative(step/n),e=relative((step+1)/n),v=sub(e,d)
   const z=dot(d,Y),end=dot(e,Y),dz=end-z
   const x=dot(d,X),y=dot(d,Z),u=dot(v,X),w=dot(v,Z)
   const projection=q=>q.reduce((s,val,k)=>s+abs(val*Y[k]),0)
   const noise=8*Number.EPSILON*(reach+axial+2*max(projection(d),projection(e)))
   const eccentricity=t=>hypot(x+u*t,y+w*t)
   const at=t=>(step+t)/n
   function span(name,half){
     const range=window(z,end,half,noise)
     if(!range)return
     const [l,r]=range,intervals=out[name],previous=intervals.at(-1)
     if(previous&&previous[1]===at(l)&&abs(z)<half-noise)previous[1]=at(r)
     else intervals.push([at(l),at(r)])
     return range
   }
   function observe(field,gap,t){
     const best=out[field]
     if(!best||(field==='maximum'?gap>best.gap:gap<best.gap))out[field]={gap,p:at(t),step}
   }
   const guaranteed=span('guaranteed',reach-axial)
   if(guaranteed){
     // Full containment caps overlap at the shorter cylinder length.
     const flat=max(0,reach-axial-cap)
     const t=dz?clip((-Math.sign(dz)*flat-z)/dz):0
     const value=min(cap,max(0,reach-axial-abs(z+dz*t)))
     if(value>out.peakOverlap.value)out.peakOverlap={value,p:at(t)}
   }
   const base=span('nominal',reach)
   if(base)for(const t of base)observe('nominalMinimum',B.innerRadius-A.radius-eccentricity(t),t)
   // Missing the bore entirely is different from penetrating material.
   // Within the axial interval, all distances between the smallest and
   // largest eccentricity occur. Test both walls of either hollow solid.
   const active=window(z,end,reach-tolerance,noise)
   if(active&&!out.nominalInterference){
     const inner=max(B.innerRadius-A.radius,A.innerRadius?A.innerRadius-B.radius:-Infinity)+tolerance
     const outer=B.radius+A.radius-tolerance
     const lo=eccentricity(closest(x,y,u,w,0,...active))
     const hi=max(...active.map(eccentricity))
     out.nominalInterference=inner<outer&&lo<outer&&hi>inner
   }
   const possible=span('possible',reach+axial)
   if(!possible)continue
   for(const t of possible)observe('minimum',low-radial-eccentricity(t),t)
   const t=closest(x,y,u,w,radial,...possible)
   observe('maximum',high-max(0,eccentricity(t)-radial),t)
 }
 if(m.fit.thermal&&out.minimum){
   const [lowK,highK]=m.fit.thermal.criticalK
   out.minimum.deltaK=lowK
   out.maximum.deltaK=highK
   out.radialWindowK=radialWindow(bounds,out.minimum.gap,out.maximum.gap,m.min,m.max,tolerance)
 }
 out.status=!out.minimum?'noOverlap':
  out.minimum.gap<m.min-tolerance?'belowMinimum':
  m.max!==undefined&&out.maximum.gap>m.max+tolerance?'aboveMaximum':
  !out.guaranteed.length||out.peakOverlap.value<minOverlap-tolerance?'insufficientOverlap':'clear'
 return out
}
