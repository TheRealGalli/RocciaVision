// Continuous geometry shared by nominal assemblies and rigid contacts.
// Relative displacement is for the full interval. Time is normalized.
const {min,max,abs,hypot,sqrt}=Math
const clamp=(x,a,b)=>max(a,min(x,b))
const at=(x,v,t)=>x.map((a,i)=>a+t*v[i])

// Project the origin onto an affine line. The perpendicular distance
// uses a cross product, avoiding subtraction of two squared lengths.
export function line(q,v){
 const speed=hypot(...v)
 if(!speed)return {speed,lateral:hypot(...q)}
 const [x,y,z]=q,[a,b,c]=v.map(s=>s/speed)
 return {speed,along:x*a+y*b+z*c,lateral:hypot(y*c-z*b,z*a-x*c,x*b-y*a)}
}

function inside(x,v,h,l,r,observe){
 // Inside the box the signed distance is the largest of the six
 // signed plane distances. Its minimum lies at a boundary or a tie.
 const planes=[]
 for(let k=0;k<3;k++)for(const s of [-1,1])planes.push([s*x[k]-h[k],s*v[k]])
 function sample(t){
   let gap=-Infinity
   for(const [a,b] of planes)gap=max(gap,a+b*t)
   observe(t,gap)
 }
 sample(l);sample(r)
 for(let i=0;i<5;i++)for(let j=i+1;j<6;j++){
   const [a,b]=planes[i],[c,d]=planes[j]
   if(b===d)continue
   const t=(c-a)/(b-d)
   if(t>l&&t<r)sample(t)
 }
}

// x and v describe the sphere centre in the box frame. Face crossings
// partition the line into at most seven regions. On each exterior
// region the offset from the closest point of the box is affine.
export function boxLine(x,v,h,radius,measure){
 let enter=Infinity,exit=-Infinity,gap=Infinity,p=0
 function observe(t,g){
   if(g<gap||g===gap&&t<p){p=t;gap=g}
 }
 function overlap(l,r){
   if(l<r){enter=min(enter,l);exit=max(exit,r)}
 }
 const cuts=[0,1]
 for(let k=0;k<3;k++){
   const a=x[k],b=v[k],w=h[k]
   if(!measure&&(min(a,a+b)>=w+radius||max(a,a+b)<=-w-radius))return null
   if(!b)continue
   for(const edge of [-w,w]){
     const t=(edge-a)/b
     if(t>0&&t<1)cuts.push(t)
   }
 }
 // A tolerance at least as large as the radius requires a centre
 // strictly inside a shrunken box, not a negative-radius sphere.
 if(!measure&&radius<=0){
   let l=0,r=1
   for(let k=0;k<3;k++){
     const w=h[k]+radius
     if(w<=0)return null
     if(!v[k]){if(abs(x[k])>=w)return null;continue}
     const a=(-w-x[k])/v[k],b=(w-x[k])/v[k]
     l=max(l,min(a,b));r=min(r,max(a,b))
   }
   return l<r?{enter:l,exit:r}:null
 }
 cuts.sort((a,b)=>a-b)
 for(let i=1;i<cuts.length;i++){
   const l=cuts[i-1],r=cuts[i]
   if(l===r)continue
   const mid=(l+r)/2,q=at(x,v,mid),velocity=v.slice()
   let outside=false
   for(let k=0;k<3;k++){
     if(abs(q[k])<=h[k])q[k]=velocity[k]=0
     else{outside=true;q[k]-=Math.sign(q[k])*h[k]}
   }
   if(!outside){
     if(measure)inside(x,v,h,l,r,observe)
     else overlap(l,r)
     continue
   }
   const {speed,lateral,along}=line(q,velocity)
   if(measure){
     const t=speed?clamp(mid-along/speed,l,r):l
     observe(t,speed?hypot(lateral,along+(t-mid)*speed):lateral)
   }else if(lateral<radius){
     if(!speed)overlap(l,r)
     else{
       const delta=sqrt((radius-lateral)*(radius+lateral))
       overlap(max(l,mid+(-delta-along)/speed),min(r,mid+(delta-along)/speed))
     }
   }
 }
 if(measure)return {p,gap:gap-radius}
 return enter<exit?{enter,exit}:null
}
