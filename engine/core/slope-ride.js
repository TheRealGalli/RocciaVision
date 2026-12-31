// A guided sliding point. y increases along the course, x is lateral and z is up.
// Use one length unit throughout, seconds for time, and gravity in length / s².
// The guide constrains direction on the ground. It does not steer a flying point.
const fail=m=>{throw Error('slopeRide: '+m)}
const finite=(v,label)=>{if(!Number.isFinite(v))fail(label+' must be finite');return v}
const {sqrt,hypot,abs,max,min}=Math

// Natural cubic through [y,x] stations. Continue on the endpoint tangents.
export function spline(stations){
 if(!Array.isArray(stations)||stations.length<2||stations.length>1024)fail('needs 2..1024 stations')
 const n=stations.length,Y=[],X=[]
 for(const s of stations){
  if(!Array.isArray(s)||s.length!==2||!Number.isFinite(s[0])||!Number.isFinite(s[1])||
     Y.length&&s[0]<=Y.at(-1))fail('stations need finite [y,x] with increasing y')
  Y.push(s[0]);X.push(s[1])
 }
 const m=new Float64Array(n),c=new Float64Array(n),d=new Float64Array(n)
 for(let i=1;i<n-1;i++){
  const a=Y[i]-Y[i-1],b=Y[i+1]-Y[i],r=6*((X[i+1]-X[i])/b-(X[i]-X[i-1])/a),w=2*(a+b)-a*c[i-1]
  c[i]=b/w;d[i]=(r-a*d[i-1])/w
 }
 for(let i=n-2;i>0;i--)m[i]=finite(d[i]-c[i]*m[i+1],'spline curvature')
 return y=>{
  finite(y,'station')
  let i=0,end=n-1
  while(end-i>1){
   const middle=(end+i)>>1
   if(y<=Y[middle])end=middle
   else i=middle
  }
  const h=Y[i+1]-Y[i],u=y-Y[i],v=Y[i+1]-y
  const secant=(X[i+1]-X[i])/h
  if(u<0||v<0){
   const e=u<0?i:i+1,s=secant+(u<0?-m[i+1]:m[i])*h/6
   return [X[e]+s*(y-Y[e]),s,0]
  }
  return [(m[i]*v*v*v+m[i+1]*u*u*u)/(6*h)+(X[i]/h-m[i]*h/6)*v+(X[i+1]/h-m[i+1]*h/6)*u,
   (m[i+1]*u*u-m[i]*v*v)/(2*h)+secant-(m[i+1]-m[i])*h/6,(m[i]*v+m[i+1]*u)/h]
 }
}

// A fixed sampling grid plus exact contact knots. A seek during a hop evaluates
// the parabola even when both takeoff and landing fall between two output frames.
function sampler(knots,gravity){
 return time=>{
  finite(time,'time')
  const t=min(knots.at(-1).t,max(knots[0].t,time))
  let i=0,j=knots.length
  while(j-i>1){
   const mid=(i+j)>>1
   if(knots[mid].t<=t)i=mid
   else j=mid
  }
  const a=knots[i],b=knots[j],d=t-a.t
  if(!b||!d)return {...a}
  const out={...a,t}
  if(a.air){
   out.x+=a.vx*d;out.y+=a.vy*d;out.z+=(a.vz-gravity*d/2)*d
   out.vz-=gravity*d
  }else{
   const f=d/(b.t-a.t)
   // Cubic positions reproduce constant-acceleration ramps between samples.
   // Clamp the longitudinal station so a sparse sample never runs backwards.
   for(const k of ['x','y','z']){
    const dist=b[k]-a[k],dt=b.t-a.t
    out[k]+=f*f*(3-2*f)*dist+d*(1-f)*((1-f)*a['v'+k]-f*b['v'+k])
   }
   out.y=max(a.y,min(b.y,out.y))
   for(const k of ['vx','vy','vz','side','brake'])out[k]+=f*(b[k]-a[k])
  }
  out.speed=hypot(out.vx,out.vy,out.vz)
  return out
 }
}

export function slopeRide(options={}){
 if(!options||typeof options!=='object')fail('expected an options object')
 const {height,line,from,speed,gravity:g=2600,friction=.12,carve=.1,jumps=[],settle=.12,stop,
  duration,start=0,fps=480,substeps=4,minFlight=.04,gradientStep:e=max(speed,g*.1)*1e-6}=options
 if(typeof height!=='function'||typeof line!=='function')fail('needs height(x,y) and line(y)')
 for(const [k,v] of Object.entries({from,speed,gravity:g,friction,carve,settle,duration,start,minFlight,gradientStep:e}))finite(v,k)
 if(speed<0||g<=0||friction<0||carve<0||settle<=0||e<=0)fail('positive gravity, settle and gradientStep, nonnegative speed, friction and carve required')
 if(minFlight<0||minFlight>1)fail('minFlight must be in 0..1 seconds')
 if(!Number.isInteger(fps)||fps<1||fps>1000||!Number.isInteger(substeps)||substeps<1||substeps>64)
  fail('fps must be 1..1000 and substeps 1..64, both integers')
 const intervals=duration*fps,end=start+duration
 const frames=max(1,Math.ceil(intervals-4*Number.EPSILON*intervals)),steps=max(substeps,Math.ceil(240/fps))
 if(!(duration>0&&duration<=600&&end>start)||frames>100000||frames*steps>500000)
  fail('duration must be in (0,600] seconds, at most 100000 intervals and 500000 integration steps')
 if(!Array.isArray(jumps)||jumps.length>128)fail('jumps must contain at most 128 windows')
 for(const w of jumps)if(!Array.isArray(w)||w.length!==2||!Number.isFinite(w[0])||!Number.isFinite(w[1])||w[0]>=w[1])
  fail('each jump window needs increasing [from,to] stations')
 if(stop!==undefined&&(!stop||!Number.isFinite(stop.t)||!Number.isFinite(stop.y)||stop.y<from))
  fail('stop needs finite t and y at or beyond the starting station')
 const rows=[],events=[],knots=[],dt=1/(fps*steps)
 const floor=(x,y)=>finite(height(x,y),'height')
 const guide=y=>{
  const p=line(y)
  if(!p||!Number.isFinite(p[0])||!Number.isFinite(p[1])||!Number.isFinite(p[2]))
   fail('line must return finite [x,dx/dy,d²x/dy²]')
  return p
 }
 // Resume on a parallel track at touchdown. The lateral error decays with
 // travelled distance, so coming to rest cannot pull a stationary body sideways.
 let offset=0,origin=from,recovery=1
 function track(y){
  const [x,s,k]=guide(y),o=offset*Math.exp(-(y-origin)/recovery)
  return [x+o,s-o/recovery,k+o/recovery/recovery]
 }
 // At a step in the height field a centred derivative would turn the cliff
 // height into an unbounded launch angle. Prefer the locally flatter side.
 function gradient(before,z,after){
  const u=(z-before)/e,v=(after-z)/e
  if(abs(u-v)>10*(1+min(abs(u),abs(v))))return abs(u)<abs(v)?u:v
  return (u+v)/2
 }
 function contact(y,v,t){
  const [x,s,k]=track(y),z=floor(x,y)
  const gx=gradient(floor(x-e,y),z,floor(x+e,y)),gy=gradient(floor(x,y-e),z,floor(x,y+e))
  const rise=gx*s+gy,L=hypot(1,s),D=finite(hypot(L,rise),'track tangent')
  const vy=v/D,side=finite(k*vy*vy/L,'turn acceleration')
  // Passive loss per unit length along the path. Additional braking is a
  // controller, limited to removing energy. It cannot propel a body uphill.
  const loss=friction*g*L/D+carve*abs(side),natural=-g*rise/D-loss
  const brake=stop&&t>=stop.t&&stop.y>y&&v>0?max(0,natural+v*v/(2*D*(stop.y-y))):0
  finite(loss+brake,'drag')
  return {row:{t,x,y,z,vx:s*vy,vy,vz:rise*vy,speed:v,side,air:false,brake},
   D,gx,gy,loss:loss+brake,a:natural-brake}
 }

 const ballistic=(r,d)=>({t:r.t+d,x:r.x+r.vx*d,y:r.y+r.vy*d,z:r.z+d*(r.vz-.5*g*d),
  vx:r.vx,vy:r.vy,vz:r.vz-g*d,speed:hypot(r.vx,r.vy,r.vz-g*d),side:0,air:true,brake:0})
 function gap(r,d){
  const x=r.x+r.vx*d,y=r.y+r.vy*d
  return finite(r.z-floor(x,y)+d*(r.vz-.5*g*d),'flight clearance')
 }
 let probes=0
 function takeoff(r,h){
  if(!r.speed||!jumps.some(w=>r.y>=w[0]&&r.y<=w[1])||gap(r,h)<=0)return false
  // Check real clearance before committing to a jump. Never stretch a short
  // flight artificially or emit a fictitious pair of leave/land events.
  if(minFlight<=h)return true
  if(gap(r,minFlight)<=0)return false
  for(let d=h+dt;d<minFlight;d+=dt){
   if(++probes>2000000)fail('too many flight probes, reduce substeps or narrow jump windows')
   if(gap(r,d)<=0)return false
  }
  return true
 }
 function knot(row){
  // If a discontinuity falls on a sample, expose the post-event value
  // both through rows[i] and at(rows[i].t).
  if(knots.at(-1)?.t===row.t)Object.assign(knots.at(-1),row)
  else knots.push(row)
 }
 let ground=contact(from,speed,start),flight=null,rest=null
 function stopHere(row,reason='rest'){
  // A braking controller can converge to within a few ulps of the target
  // on a bend. Do not misreport an early stop or snap across a real ledge.
  if(stop&&row.t>=stop.t&&reason!=='target'){
   const tolerance=1e-8*(stop.y-from)+32*Number.EPSILON*abs(stop.y)
   if(abs(row.y-stop.y)<=tolerance){
    const target=contact(stop.y,0,row.t).row
    if(hypot(target.x-row.x,target.y-row.y,target.z-row.z)<=tolerance){
     if(row.y<stop.y)row=target
     reason='target'
    }
   }
  }
  rest={...row,speed:0,vx:0,vy:0,vz:0,brake:0,side:0}
  const {t,x,y,z}=rest
  events.push({type:'stop',t,x,y,z,speed:0,reason})
  knot(rest)
 }
 function advance(t){
  if(rest)return
  if(flight){
   const elapsed=t-flight.t
   if(gap(flight,elapsed)>0)return
   // Refine impact against the terrain rather than rounding it to a frame.
   let lo=max(0,elapsed-dt),hi=elapsed
   for(let j=0;j<36;j++){
    const mid=(lo+hi)/2
    if(gap(flight,mid)>0)lo=mid
    else hi=mid
   }
   const hit=ballistic(flight,hi),{x,y,vx,vy,vz}=hit
   origin=y;offset=x-guide(y)[0];recovery=max(e,vy*settle)
   const {row,gx,gy}=contact(y,1,hit.t)
   const impact=max(0,(gx*vx+gy*vy-vz)/hypot(gx,gy,1))
   const speed=max(0,vx*row.vx+vy*row.vy+vz*row.vz)
   ground=contact(y,speed,hit.t)
   events.push({type:'land',t:hit.t,x,y,z:row.z,impact,air:hi})
   knot(ground.row)
   flight=null
  }
  const r=ground.row
  if(t<=r.t)return
  if(stop&&r.t<stop.t&&stop.t<t){
   advance(stop.t)
   return advance(t)
  }
  if(stop&&r.t>=stop.t&&r.y>=stop.y)return stopHere(r,r.y>stop.y?'past-target':'target')
  const h=t-r.t
  if(takeoff(r,h)){
   flight={...r,air:true,side:0,brake:0}
   const {x,y,z,speed,vz,vx,vy}=r
   events.push({type:'leave',t:r.t,x,y,z,speed,angle:Math.atan2(vz,hypot(vx,vy))*180/Math.PI})
   knot(flight)
   return
  }
  const {D,loss,a}=ground,v=r.speed
  if(!v&&a<=0)return stopHere(r)
  // Midpoint travel estimate. Correct kinetic energy with the measured
  // height difference, so a curved slope cannot inject numerical work.
  const elapsed=a<0?min(h,-v/a):h,ds=elapsed*(v+.5*a*elapsed)
  const midY=r.y+.5*ds/D,mid=contact(midY,v,r.t)
  const braking=stop&&r.t>=stop.t
  let y=finite(r.y+ds/mid.D,'station')
  if(braking)y=min(y,stop.y)
  const budget=station=>v*v+2*g*(r.z-floor(track(station)[0],station))-2*loss*(station-r.y)*mid.D
  const energy=finite(budget(y),'energy')
  if(energy < -1e-10*max(v*v,loss*ds)){
   // A steep rise within this tick can cost more energy than remains.
   // Locate the furthest reachable contact instead of climbing with zero speed.
   let lo=r.y,hi=y
   for(let j=0;j<36;j++){
    const m=(lo+hi)/2
    if(budget(m)>=0)lo=m
    else hi=m
   }
   const fraction=y===r.y?0:(lo-r.y)/(y-r.y)
   return stopHere(contact(lo,0,r.t+elapsed*fraction).row)
  }
  const next=finite(sqrt(max(0,energy)),'speed')
  ground=contact(y,next,elapsed<h?r.t+elapsed:t)
  if(elapsed<h||braking&&y>=stop.y||!next&&ground.a<=0)stopHere(ground.row,braking&&y>=stop.y?'target':'rest')
 }
 for(let i=0;i<=frames;i++){
  const t=i===frames?end:start+i/fps
  if(i){
   const previous=rows.at(-1).t
   if(!(t>previous))fail('time resolution too coarse for start and duration')
   for(let j=1;j<=steps;j++)advance(j===steps?t:previous+(t-previous)*j/steps)
  }
  const row=rest?{...rest,t}:flight?ballistic(flight,t-flight.t):{...ground.row,t}
  rows.push(row)
  knots.push(row)
 }
 return {rows,events,at:sampler(knots,g),fps,substeps:steps}
}
