// Oriented rigid boxes for the CPU grain solver. Contact points between two
// boxes, a box and a capsule or sphere, a box and the horizontal plane.
// Normals always point from b to a, like the round contacts in granular.js.
const {abs,min,max,sqrt}=Math
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const along=(p,v,s)=>[p[0]+s*v[0],p[1]+s*v[1],p[2]+s*v[2]]
const flip=v=>[-v[0],-v[1],-v[2]]

// Principal moments of a uniform box, or the author's own values.
export const boxInertia=(mass,[x,y,z])=>[y*y+z*z,x*x+z*z,x*x+y*y].map(q=>mass*q/12)

// Local axes in the world, world inverse inertia and axis-aligned bounds.
export function frameBox(b){
 const [x,y,z,w]=b.rotation,A=b.axes,h=b.box
 A[0][0]=1-2*(y*y+z*z);A[0][1]=2*(x*y+w*z);A[0][2]=2*(x*z-w*y)
 A[1][0]=2*(x*y-w*z);A[1][1]=1-2*(x*x+z*z);A[1][2]=2*(y*z+w*x)
 A[2][0]=2*(x*z+w*y);A[2][1]=2*(y*z-w*x);A[2][2]=1-2*(x*x+y*y)
 for(let k=0;k<3;k++){
   const e=h[0]*abs(A[0][k])+h[1]*abs(A[1][k])+h[2]*abs(A[2][k])
   b.lo[k]=b.position[k]-e;b.hi[k]=b.position[k]+e
 }
}
// Angular response of a body to an angular impulse. Round grains keep the
// scalar inertia they always had.
export function turn(b,v){
 if(!b.box)return [b.spin*v[0],b.spin*v[1],b.spin*v[2]]
 if(!b.spin)return [0,0,0]
 const o=[0,0,0]
 for(let i=0;i<3;i++){const a=b.axes[i],s=dot(a,v)/b.moments[i];o[0]+=s*a[0];o[1]+=s*a[1];o[2]+=s*a[2]}
 return o
}
// Spin changes in free flight when the three moments differ. Angular momentum
// is what stays constant, so keep it across the rotation step.
export function momentum(b){
 const o=[0,0,0],v=b.angularVelocity
 for(let i=0;i<3;i++){const a=b.axes[i],s=dot(a,v)*b.moments[i];o[0]+=s*a[0];o[1]+=s*a[1];o[2]+=s*a[2]}
 return o
}

const support=(b,n)=>{ // farthest corner of the box along n
 let p=b.position
 for(let i=0;i<3;i++)p=along(p,b.axes[i],dot(b.axes[i],n)>0?b.box[i]:-b.box[i])
 return p
}
function clip(poly,n,d){ // keep the part where n·p <= d
 const out=[]
 for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],a=dot(n,p)-d,b=dot(n,q)-d
   if(a<=0)out.push(p)
   if(a*b<0)out.push(along(p,[q[0]-p[0],q[1]-p[1],q[2]-p[2]],a/(a-b)))
 }
 return out
}
// Snap only roundoff at tangency. The scale is the sum of the two
// projected half widths, independent of world origin and length unit.
const contactDepth=(depth,span)=>abs(depth)<=4*Number.EPSILON*span?0:depth
function boxes(a,b){
 const T=[a.position[0]-b.position[0],a.position[1]-b.position[1],a.position[2]-b.position[2]]
 let face=Infinity,fi=-1,fn,edge=Infinity,ei=-1,en
 const test=L=>{
   let r=0
   for(let i=0;i<3;i++)r+=a.box[i]*abs(dot(a.axes[i],L))+b.box[i]*abs(dot(b.axes[i],L))
   return contactDepth(r-abs(dot(T,L)),r)
 }
 for(let i=0;i<6;i++){
   const L=i<3?a.axes[i]:b.axes[i-3],o=test(L)
   if(o<0)return []
   // Prefer the face that was already nearly best, so a flat rest never
   // alternates between the two bodies because of rounding.
   if(o<face*.999-1e-12){face=o;fi=i;fn=dot(T,L)<0?flip(L):L}
 }
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
   const L=cross(a.axes[i],b.axes[j]),m=sqrt(dot(L,L))
   if(m<1e-6)continue
   for(let k=0;k<3;k++)L[k]/=m
   const o=test(L)
   if(o<0)return []
   if(o<edge){edge=o;ei=i*3+j;en=dot(T,L)<0?flip(L):L}
 }
 if(ei>=0&&edge<face*.95-1e-9*min(...a.box,...b.box)){
   const i=ei/3|0,j=ei%3,u=a.axes[i],v=b.axes[j]
   let p=support(a,flip(en)),q=support(b,en)
   // Middle of each candidate edge, then the closest points of the two lines.
   p=along(p,u,-dot(u,[p[0]-a.position[0],p[1]-a.position[1],p[2]-a.position[2]]))
   q=along(q,v,-dot(v,[q[0]-b.position[0],q[1]-b.position[1],q[2]-b.position[2]]))
   const w=[p[0]-q[0],p[1]-q[1],p[2]-q[2]],k=dot(u,v),D=1-k*k,du=dot(u,w),dv=dot(v,w)
   const s=max(-a.box[i],min(a.box[i],(k*dv-du)/D)),t=max(-b.box[j],min(b.box[j],(dv-k*du)/D))
   const x=along(p,u,s),y=along(q,v,t)
   return [{n:en,depth:edge,point:[(x[0]+y[0])/2,(x[1]+y[1])/2,(x[2]+y[2])/2]}]
 }
 const own=fi<3,R=own?a:b,I=own?b:a,axis=fi%3,out=own?flip(fn):fn
 let k=0,best=Infinity
 for(let i=0;i<3;i++)for(const s of [1,-1]){const q=s*dot(I.axes[i],out);if(q<best){best=q;k=s*(i+1)}}
 const f=abs(k)-1,c=along(I.position,I.axes[f],Math.sign(k)*I.box[f]),u=I.axes[(f+1)%3],v=I.axes[(f+2)%3],hu=I.box[(f+1)%3],hv=I.box[(f+2)%3]
 let poly=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([s,t])=>along(along(c,u,s*hu),v,t*hv))
 for(const q of [(axis+1)%3,(axis+2)%3]){
   const n=R.axes[q],d=dot(n,R.position)
   poly=clip(poly,n,d+R.box[q]);poly=clip(poly,flip(n),R.box[q]-d)
 }
 const top=dot(out,R.position)+R.box[axis],span=face+abs(dot(T,out)),list=[]
 for(const p of poly){
   const depth=contactDepth(top-dot(out,p),span)
   if(depth>=0)list.push({n:fn,depth,point:along(p,out,depth/2)})
 }
 return list
}
// A larger stationary support can cover the entire moving face even
// when their centres are offset. Test both in-plane projections.
function coversFace(wall,axis,body,d){
 for(let k=0;k<3;k++)if(k!==axis){
   const u=wall.axes[k]
   let extent=abs(dot(u,d))
   for(let j=0;j<3;j++)extent+=body.box[j]*abs(dot(u,body.axes[j]))
   if(extent>wall.box[k])return false
 }
 return true
}

// The resultant of an isolated symmetric normal impact crosses the
// moving mass centres. Solving individual corners in sequence instead
// gives the first one an artificial lever arm.
export function axialPatch(a,b,list){
 if(a.active&&a.angularVelocity.some(Boolean)||b.active&&b.angularVelocity.some(Boolean))return list
 const {n,depth}=list[0],eps=128*Number.EPSILON
 const aligned=(v,scale)=>Math.hypot(...cross(v,n))<=eps*scale
 const v=a.velocity.map((x,k)=>(a.active?x:0)-(b.active?b.velocity[k]:0))
 if(dot(v,n)>=0||!aligned(v,Math.hypot(...v)))return list
 // A single edge contact can have exactly zero torque as well.
 // Test the actual moment arms, never suppress an existing spin.
 if(list.length===1){
   const {point}=list[0]
   for(const body of [a,b])if(body.active&&!aligned(point.map((x,k)=>x-body.position[k]),body.half))return list
   return [{n,depth,point,axial:true}]
 }
 if(list.length<3)return list
 const i=a.axes.findIndex(u=>aligned(u,1)),j=b.axes.findIndex(u=>aligned(u,1))
 if(i<0||j<0)return list
 const d=a.position.map((x,k)=>x-b.position[k])
 if(!aligned(d,a.half+b.half)&&!(a.fixed&&coversFace(a,i,b,d))&&!(b.fixed&&coversFace(b,j,a,d)))return list
 const point=a.fixed?along(b.position,n,b.box[j]-depth/2):along(a.position,n,-a.box[i]+depth/2)
 return [{n,depth,point,axial:true}]
}

// Nearest point of a box to a point, in world space, with a signed distance.
function nearest(b,p){
 const d=[p[0]-b.position[0],p[1]-b.position[1],p[2]-b.position[2]],l=b.axes.map(a=>dot(a,d)),h=b.box
 const c=l.map((v,i)=>max(-h[i],min(h[i],v)))
 if(l.some((v,i)=>v!==c[i])){
   let q=b.position;for(let i=0;i<3;i++)q=along(q,b.axes[i],c[i])
   const n=[p[0]-q[0],p[1]-q[1],p[2]-q[2]],m=sqrt(dot(n,n));return {point:q,n:n.map(v=>v/m),gap:m}
 }
 let k=0;for(let i=1;i<3;i++)if(h[i]-abs(l[i])<h[k]-abs(l[k]))k=i
 const s=l[k]<0?-1:1,gap=abs(l[k])-h[k]
 return {point:along(p,b.axes[k],-s*gap),n:b.axes[k].map(v=>s*v),gap}
}
function round(b,g,sign){ // box b, round grain g. sign 1 when the grain is a
 const at=t=>along(g.position,g.d,t),list=[]
 const seen=[]
 if(g.half>0){
   let lo=-g.half,hi=g.half
   for(let i=0;i<28;i++){const x=lo+(hi-lo)/3,y=hi-(hi-lo)/3;if(nearest(b,at(x)).gap<nearest(b,at(y)).gap)hi=y;else lo=x}
   seen.push((lo+hi)/2,-g.half,g.half)
 }else seen.push(0)
 for(const [i,t] of seen.entries()){
   if(i&&abs(t-seen[0])<.05*g.half)continue
   const q=nearest(b,at(t)),depth=g.radius-q.gap
   if(depth>=0)list.push({n:sign>0?q.n:flip(q.n),depth,point:along(q.point,q.n,-depth/2)})
 }
 return list
}
export function boxContacts(a,b){
 if(a.box&&b.box)return boxes(a,b)
 return a.box?round(a,b,-1):round(b,a,1)
}
export function planeContacts(a,floor){
 const list=[]
 for(let k=0;k<8;k++){
   let p=a.position
   for(let i=0;i<3;i++)p=along(p,a.axes[i],k>>i&1?a.box[i]:-a.box[i])
   if(p[1]<=floor)list.push({n:[0,1,0],depth:floor-p[1],point:[p[0],floor,p[2]]})
 }
 return list
}
