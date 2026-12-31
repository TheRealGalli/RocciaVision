// A continuous musical envelope supplies force, not an impulse per frame.
// Integrate the area of its piecewise linear interpolation over every physics
// step so a transient between ticks is retained even at a high analysis rate.
function fail(message){throw Error('set.elastic.drive: '+message)}
export function driveSpec(d){
 if(d===undefined)return null
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>k!=='signal'&&k!=='gain'))
  fail('expected {signal,gain}')
 const {signal,gain=4}=d
 if(typeof signal!=='string'||!/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(signal))fail('choose a timing signal')
 if(!Number.isFinite(gain)||Math.abs(gain)>20)fail('gain outside -20..20')
 return {signal,gain}
}

// A signed drive also reads the negative half of the signal, down to -1.
export function driveCurve(d,tables,start,duration,rate,field='set.elastic.drive'){
 const fail=message=>{throw Error(field+': '+message)}
 if(!d||!d.gain||!Object.hasOwn(tables??{},d.signal))return null
 const {fps,values:v}=tables[d.signal]??{}
 if(!(Number.isFinite(fps)&&fps>=.1&&fps<=1000&&Array.isArray(v)&&v.length&&v.length<=3000000))
  fail('invalid timing.signals.'+d.signal+' (expected fps and values)')
 const x0=start*fps,stop=Math.min(v.length,x0+duration*fps)
 if(x0>=stop)return null
 const read=i=>{
  const n=v[i]
  if(!Number.isFinite(n))fail('invalid sample '+i+' of '+d.signal)
  return Math.max(d.signed?-1:0,Math.min(1,n))
 }
 let first=Infinity
 for(let i=Math.floor(x0);i<=Math.min(v.length-1,Math.ceil(stop));i++){
  if(read(i)!==0&&first===Infinity)first=Math.max(0,(i-1-x0)/fps)
 }
 if(first>=duration)return null
 const dx=fps/rate
 return {first,level(tick){
  const x=x0+tick*dx,i=Math.floor(x)
  if(x>stop||i>=v.length)return 0
  const a=read(i)
  return a+((i+1<v.length?read(i+1):a)-a)*(x-i)
 },impulse(tick){
  let x=x0+tick*dx
  const end=Math.min(x0+(tick+1)*dx,stop)
  if(x>=end)return 0
  let sum=0
  for(let i=Math.floor(x);x<end;i++){
   const y=Math.min(i+1,end)
   const a=read(i),b=i+1<v.length?read(i+1):a
   sum+=(y-x)*(a+(b-a)*((x-i)+(y-i))*.5)
   x=y
  }
  return sum*d.gain/fps
 }}
}

// Inspect only the visible interval, including cuts inside a sustained note.
// Times are in video seconds. The five percent crossings are sampling hints.
export function driveLandmarks(d,tables,start,from,to){
 if(!d?.gain||!Object.hasOwn(tables??{},d.signal))return
 const {fps,values:v}=tables[d.signal]??{}
 if(!Array.isArray(v)||!(fps>=.1&&fps<=1000))return
 const a=(start+from)*fps,b=Math.min((start+to)*fps,v.length)
 if(!(b>a))return
 const value=x=>{
  const i=Math.min(Math.floor(x),v.length-1)
  const l=Math.max(0,Math.min(1,v[i])),r=Math.max(0,Math.min(1,v[i+1]??v[i]))
  return l+(x-i)*(r-l)
 }
 let peak=a,level=value(a)
 for(let x=Math.floor(a)+1;x<=b;x++){
  const y=value(x)
  if(y>level){level=y;peak=x}
 }
 if(value(b)>level){level=value(b);peak=b}
 if(!(level>0))return
 const time=x=>Math.max(from,Math.min(to,x/fps-start))
 const edge=dir=>{
  const limit=dir<0?a:b
  let x=peak
  while(x!==limit){
   const next=dir<0?Math.max(limit,Math.ceil(x)-1):Math.min(limit,Math.floor(x)+1)
   const h=value(next)
   if(h<=level*.05){
    const l=value(x)
    return time(x+(next-x)*(l-level*.05)/(l-h))
   }
   x=next
  }
  return time(limit)
 }
 return {signal:d.signal,onset:edge(-1),peak:time(peak),level,release:edge(1)}
}
