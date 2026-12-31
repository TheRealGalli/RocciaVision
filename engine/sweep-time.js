import {c2Profile} from './curve-c2.js'

const fail=message=>{throw Error('sweep_check: '+message)}
const epsilon=16*Number.EPSILON
// Root calculations can miss a knot by a few ulps. A flat velocity would
// magnify that small progress error into a visible time shift.
function snap(p,lo,hi){
 if(p<=lo)return lo
 if(p>=hi)return hi
 const a=p-lo,b=hi-p
 if(Math.min(a,b)<=epsilon)return a<=b?lo:hi
 return p
}

// The shot compiler limits interior tangents for monotonicity on each piece.
// Normalize by the signed displacement. Reversal becomes a new increasing
// local coordinate even when the absolute progress runs backwards.
function slopes(keys,easing){
 if(easing==='c2')return c2Profile(keys).velocity
 const v=keys.map(()=>0)
 if(easing==='pchip')for(let j=1;j<keys.length-1;j++){
  const [a,x]=keys[j-1],[b,y]=keys[j],[c,z]=keys[j+1]
  const h=b-a,k=c-b,d=(y-x)/h,e=(z-y)/k
  if(d&&e&&Math.sign(d)===Math.sign(e))v[j]=3*(h+k)/((2*k+h)/d+(k+2*h)/e)
 }
 return v
}
function invert(fraction,a,b,easing){
 if(fraction<=0)return 0
 if(fraction>=1)return 1
 if(easing==='linear')return fraction
 // For a flat arrival, invert the distance from the nearer endpoint.
 // That avoids subtracting two almost equal polynomial values.
 if(fraction>.5)return 1-invert(1-fraction,b,a,easing)
 const q=easing==='c2'
 const c=q?10-6*a-4*b:3-2*a-b
 const d=q?-15+8*a+7*b:a+b-2
 const e=6-3*(a+b)
 let lo=0,hi=1
 for(let j=0;j<56;j++){
  const u=(lo+hi)/2
  const p=q?u*(a+u*u*(c+u*(d+u*e))):u*(a+u*(c+u*d))
  if(p<fraction)lo=u;else hi=u
 }
 return (lo+hi)/2
}

export function sweepTime(keys,duration,fps,easing){
 if(keys===undefined)keys=[[0,0],[duration,1]]
 if(!Array.isArray(keys)||keys.length<2||keys.length>8)fail('use 2..8 progress keys')
 let min=1,max=0
 for(let i=0;i<keys.length;i++){
  const key=keys[i]
  if(!Array.isArray(key)||key.length!==2||!Number.isFinite(key[0])||!Number.isFinite(key[1])||
      key[1]<0||key[1]>1||i&&key[0]-keys[i-1][0]<1e-6)fail('keys need increasing local seconds and progress in 0..1')
  min=Math.min(min,key[1]);max=Math.max(max,key[1])
 }
 if(keys[0][0]!==0||keys.at(-1)[0]!==duration)fail('keys must span 0 to duration')
 const v=slopes(keys,easing)
 const steps=Math.ceil(duration*fps-1e-10)
 function timing([enter,leave]){
  const low=Math.max(0,Math.ceil(enter*fps-1e-9)),high=Math.min(steps-1,Math.floor(leave*fps+1e-9))
  return {enter,leave,firstSample:high<low?null:low,lastSample:high<low?null:high}
 }
 const segments=[]
 for(let i=0;i<keys.length-1;i++){
  const [t,x]=keys[i],[s,y]=keys[i+1],h=s-t
  const lo=Math.min(x,y),hi=Math.max(x,y)
  const time=p=>{
   if(p===x)return t
   if(p===y)return s
   const d=y-x
   return t+h*invert((p-x)/d,h*v[i]/d,h*v[i+1]/d,easing)
  }
  segments.push({lo,hi,t,s,time})
 }
 // Process every spatial interval on every monotone piece, including the
 // full duration of a hold. Merge only overlapping or touching time spans.
 function intervals(ranges){
  const events=[]
  for(const [a,b] of ranges)for(const {lo,hi,t,s,time} of segments){
   if(b<lo-epsilon||a>hi+epsilon)continue
   if(lo===hi){events.push([t,s]);continue}
   const x=time(snap(a,lo,hi)),y=time(snap(b,lo,hi))
   events.push([Math.min(x,y),Math.max(x,y)])
  }
  events.sort((a,b)=>a[0]-b[0])
  const merged=[]
  for(const e of events){
   const last=merged.at(-1)
   if(last&&e[0]<=last[1])last[1]=Math.max(last[1],e[1])
   else merged.push(e)
  }
  return merged.map(timing)
 }
 return {min,max,intervals,first:p=>intervals([[p,p]])[0].enter}
}
