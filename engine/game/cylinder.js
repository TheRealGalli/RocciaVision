// Nominal finite circular cylinders, including a through bore. The contact
// surface is closed. Lengths are native at authoring, metres after binding.
const {abs,sqrt,hypot,min,max}=Math
const INF=Infinity
const positive=v=>Number.isFinite(v)&&v>0
const fields=['axis','radius','innerRadius','halfHeight']
export function createCylinder(spec,scale){
  if(!spec||typeof spec!=='object'||Array.isArray(spec)||Object.keys(spec).some(k=>!fields.includes(k)))
    throw RangeError('world: invalid cylinder')
  const {axis=[0,0,1],radius,innerRadius=0,halfHeight}=spec
  if(!Array.isArray(axis)||axis.length!==3||!axis.every(Number.isFinite)||!positive(hypot(...axis))||
    !positive(scale)||!positive(radius)||!positive(halfHeight)||!Number.isFinite(innerRadius)||
    innerRadius<0||innerRadius>=radius||!positive(radius*scale)||!positive(halfHeight*scale)||
    innerRadius*scale>=radius*scale||(innerRadius>0&&!positive(innerRadius*scale)))
    throw RangeError('world: invalid cylinder axis, radius, innerRadius or halfHeight')
  const length=hypot(...axis),local=axis.map(v=>v/length)
  return {kind:'cylinder',local,axis:local.slice(),baseOuter:radius*scale,baseInner:innerRadius*scale,
    baseHeight:halfHeight*scale,radius:radius*scale,innerRadius:innerRadius*scale,halfHeight:halfHeight*scale}
}

export function updateCylinder(g,rig,id,c,s){
  const n=g.local,a=g.axis,slot=rig?rig.index(id):-1
  let x=n[0],y=n[1],z=n[2],height=1,width=1
  if(slot>=0){
    const m=rig.matrices,i=slot*12
    const u=m[i],v=m[i+1],w=m[i+2],d=m[i+4],e=m[i+5],f=m[i+6],l=m[i+8],o=m[i+9],p=m[i+10]
    const tx=u*x+v*y+w*z,ty=d*x+e*y+f*z,tz=l*x+o*y+p*z
    height=hypot(tx,ty,tz)
    // The local metric must be isotropic across the bore. Separate
    // axial scale is fine. Reject shear and ellipses, even if inherited.
    const xx=u*u+d*d+l*l,yy=v*v+e*e+o*o,zz=w*w+f*f+p*p
    const b=(xx+yy+zz-height*height)*.5,k=height*height-b
    const tol=1e-6*min(b,height*height)
    if(!positive(b)||!positive(height)||max(abs(xx-b-k*x*x),abs(yy-b-k*y*y),abs(zz-b-k*z*z),
      abs(u*v+d*e+l*o-k*x*y),abs(u*w+d*f+l*p-k*x*z),abs(v*w+e*f+o*p-k*y*z))>tol)
      throw RangeError('world: cylinder must remain circular without shear')
    width=sqrt(b)
    x=tx/height;y=ty/height;z=tz/height
  }
  a[0]=c*x-s*z;a[1]=y;a[2]=s*x+c*z
  g.radius=g.baseOuter*width
  g.innerRadius=g.baseInner*width
  g.halfHeight=g.baseHeight*height
}

// Squared distance to a circular edge minus the squared probe radius.
// x runs along the transverse projection of the path, b is its offset.
// For oblique passes there may be two separate minima. The second
// derivative changes sign only at rho^3 = R*u^2*b^2/(u^2+v^2).
// Split there and at x=0, bracket each minimum, then bisect first entry.
// This also catches isolated tangencies without marching in fixed steps.
function rim(x,b,z,u,v,R,r,end,eps){
  const b2=b*b,critical=Math.cbrt(R*u*u*b2/(u*u+v*v))
  const split=sqrt(max(0,critical*critical-b2)),tol=eps*(2*r+eps)
  function gap(t){
    const X=x+u*t,Y=z+v*t,q=sqrt(X*X+b2)-R
    return q*q+Y*Y-r*r
  }
  function slope(t){
    const X=x+u*t,rho=sqrt(X*X+b2)
    return u*X+v*(z+v*t)-R*u*X/rho
  }
  let lo=0
  for(let i=0;i<4;i++){
    const hi=i===3?end:min(end,((i===0?-split:i===1?0:split)-x)/u)
    if(hi<=lo)continue
    let best=hi
    if((i===0||i===3)&&!(slope(hi)<=0)){
      // Interior of either convex piece. Avoid differentiating at
      // the cusp when a path crosses the axis exactly.
      if(slope(lo)>=0){lo=hi;continue}
      let a=lo,h=hi
      for(let j=0;j<52;j++){
        const mid=(a+h)*.5
        if(mid===a||mid===h)break
        if(slope(mid)<0)a=mid
        else h=mid
      }
      best=(a+h)*.5
    }
    const value=gap(best)
    if(value<=tol){
      if(value>=-tol)return best
      for(let j=0;j<54;j++){
        const mid=(lo+best)*.5
        if(mid===lo||mid===best)break
        if(gap(mid)>0)lo=mid
        else best=mid
      }
      return best
    }
    if(hi===end)break
    lo=hi
  }
  return INF
}

export function cylinderTime(shot,limit,shape){
  const {axis:a,radius:R,innerRadius:I,halfHeight:H}=shape.geometry
  const {position:p,delta:d,radius:r,from,span}=shot
  const end=shape.center,start=shape.previousCenter??end
  const mx=end[0]-start[0],my=end[1]-start[1],mz=end[2]-start[2]
  const x=p[0]-end[0]+mx*(1-from),y=p[1]-end[1]+my*(1-from),z=p[2]-end[2]+mz*(1-from)
  const dx=d[0]-mx*span,dy=d[1]-my*span,dz=d[2]-mz*span
  const Z=x*a[0]+y*a[1]+z*a[2],v=dx*a[0]+dy*a[1]+dz*a[2]
  const eps=16*Number.EPSILON*max(abs(p[0]),abs(p[1]),abs(p[2]),abs(x),abs(y),abs(z),H,R,r)
  let lo=0,hi=limit
  if(v===0){
    if(abs(Z)>H+r+eps)return INF
  }else{
    const h=v<0?H+r:-H-r
    lo=max(0,(h-Z)/v);hi=min(limit,(-h-Z)/v)
    if(lo>hi+eps/abs(v))return INF
    lo=min(lo,limit);hi=max(lo,hi)
  }
  // Start at the leading cap to retain precision on long segments.
  const A=Z+lo*v,X=x+lo*dx-A*a[0],Y=y+lo*dy-A*a[1],W=z+lo*dz-A*a[2]
  const rho=sqrt(X*X+Y*Y+W*W)
  const wall=max(0,I-rho,rho-R),cap=max(0,abs(A)-H)
  if(wall*wall+cap*cap<=(r+eps)**2)return lo
  const U=dx-v*a[0],V=dy-v*a[1],D=dz-v*a[2],u=sqrt(U*U+V*V+D*D)
  const dt=hi-lo
  if(u*dt<=eps){
    if(wall>r+eps||v===0||A*v>=0)return INF
    const arrive=(abs(A)-H-sqrt(max(0,(r-wall)*(r+wall))))/abs(v)
    return arrive<=dt+eps/abs(v)?lo+min(dt,max(0,arrive)):INF
  }
  const along=(X*U+Y*V+W*D)/u
  const b=sqrt((X*V-Y*U)**2+(X*D-W*U)**2+(Y*D-W*V)**2)/u
  if(b>R+r+eps)return INF
  // Only an inward crossing of the outer wall or an outward crossing
  // from inside the bore can start a contact with a cylindrical side.
  let best=INF
  if(rho>R+r&&along<0){
    const t=(-along-sqrt(max(0,(R+r-b)*(R+r+b))))/u
    if(t>=-eps/u&&t<=dt+eps/u&&abs(A+v*t)<=H+eps)best=max(0,min(dt,t))
  }
  if(I>r&&b<=I-r+eps){
    const t=(sqrt(max(0,(I-r-b)*(I-r+b)))-along)/u
    if(t>=-eps/u&&t<=dt+eps/u&&abs(A+v*t)<=H+eps)best=min(best,max(0,min(dt,t)))
  }
  if(!r)return lo+best
  // Outside the end planes, the offset surface is rounded. Only the
  // portions within one probe radius of a rim can improve the side hit.
  for(let side=-1;side<=1;side+=2){
    const top=side*H
    let span=min(dt,best),begin=0
    // Each exposed fillet lies outside the cap plane. Discard the
    // opposite half and any radial interval that cannot reach the edge.
    if(v*side>0)begin=max(0,(top-A)/v)
    else if(v*side<0)span=min(span,(top-A)/v)
    else if(side*A<H-eps)continue
    if(begin>span)continue
    const l=along+u*begin,h=along+u*span
    const far2=max(l*l,h*h)+b*b,near2=max(0,l,-h)**2+b*b
    if(far2>=(R-eps)**2&&near2<=(R+r+eps)**2)
      best=min(best,rim(along,b,A-top,u,v,R,r,span,eps))
    if(I>0&&far2>=max(0,I-r-eps)**2&&near2<=(I+eps)**2)
      best=min(best,rim(along,b,A-top,u,v,I,r,min(span,best),eps))
  }
  return lo+best
}

export function cylinderNormal(shot,shape,out){
  const {axis:a,radius:R,innerRadius:I,halfHeight:H}=shape.geometry
  const p=shot.position,end=shape.center,start=shape.previousCenter??end,t=1-shot.from-shot.span*shot.best
  const x=p[0]-end[0]+(end[0]-start[0])*t,y=p[1]-end[1]+(end[1]-start[1])*t,z=p[2]-end[2]+(end[2]-start[2])*t
  const Z=x*a[0]+y*a[1]+z*a[2]
  let X=x-Z*a[0],Y=y-Z*a[1],W=z-Z*a[2],rho=hypot(X,Y,W)
  const side=max(rho-R,I?I-rho:-INF),cap=abs(Z)-H
  let radial=max(0,side),axial=max(0,cap)
  if(!shot.radius||!radial&&!axial){
    axial=cap>=side?1:0
    radial=1-axial
  }
  if(I&&I-rho>rho-R)radial=-radial
  if(Z<0)axial=-axial
  if(rho<=16*Number.EPSILON*max(H,R,abs(Z))){
    // Symmetric overlap on the axis. Choose one valid point on the rim.
    if(abs(a[0])<.8){X=0;Y=a[2];W=-a[1]}
    else {X=-a[2];Y=0;W=a[0]}
    rho=hypot(X,Y,W)
  }
  const len=hypot(radial,axial)
  radial/=rho*len;axial/=len
  out[0]=X*radial+a[0]*axial;out[1]=Y*radial+a[1]*axial;out[2]=W*radial+a[2]*axial
  return out
}
