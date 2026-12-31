// Swept separating axes for two translating oriented boxes. d and v
// are the relative centre offset and the full interval displacement.
// Half extents and tolerance use the same length unit as the trajectory.
const {abs,min,max,hypot}=Math
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const world=[[1,0,0],[0,1,0],[0,0,1]]
function reach(axes,h,n){
 return h[0]*abs(dot(axes[0],n))+h[1]*abs(dot(axes[1],n))+h[2]*abs(dot(axes[2],n))
}

export function boxWindow(d,v,A,a,B,b,tolerance,impact=false){
 let enter=-Infinity,exit=1
 const drift=impact?32*Number.EPSILON*hypot(...v):0
 function axis(n){
   const sum=reach(A,a,n)+reach(B,b,n)
   const r=sum-tolerance
   if(r<=0)return false
   const x=dot(d,n),speed=dot(v,n)
   const eps=impact?16*Number.EPSILON*sum:0
   if(abs(speed)<=drift)return abs(x)<r-eps
   // Snap only a roundoff-sized initial gap. The static solver owns
   // existing overlaps, including the contact just resolved at a split.
   const near=abs(abs(x)-r)<=eps
   const left=near&&x<0?0:(-r-x)/speed
   const right=near&&x>0?0:(r-x)/speed
   enter=max(enter,min(left,right))
   exit=min(exit,max(left,right))
   return max(enter,0)<exit
 }
 // World axes give an inexpensive rejection and retain the original
 // assembly tolerance on the global projections.
 for(const axes of [world,A,B])for(const n of axes)if(!axis(n))return null
 for(const u of A)for(const w of B){
   const x=u[1]*w[2]-u[2]*w[1],y=u[2]*w[0]-u[0]*w[2],z=u[0]*w[1]-u[1]*w[0]
   const length=hypot(x,y,z)
   if(length>0&&!axis([x/length,y/length,z/length]))return null
 }
 if(impact&&enter<0)return null
 return {enter:max(0,enter),exit}
}
