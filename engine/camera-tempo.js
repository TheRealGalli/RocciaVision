import {c2Profile} from './curve-c2.js'

// Only for unmodified output of effectCamera. A cue is the *selected*
// result of planCue, not a request. From and snap are absolute video times.
export function cueClock({from=0,seconds=6,cue,easing=cue?.easing??'smooth'}={}){
 if(!Number.isFinite(from)||!Number.isFinite(seconds)||seconds<=0||seconds>900)throw Error('Use actual shot seconds')
 if(!['smooth','c2'].includes(easing))throw Error('Expected smooth or c2')
 const at=cue?.at??.5
 if(cue!=null&&(![cue.at,cue.target,cue.snap].every(Number.isFinite)||Math.abs(cue.target-from-at*seconds)>1e-8))
   throw Error('Use planCue with matching from and seconds')
 const shift=cue?(cue.target-cue.snap)/seconds:0
 const knot=at-shift
 if(!(at>0&&at<1&&knot>0&&knot<1)||Math.abs(shift)>.6*Math.min(at,1-at)+1e-10)throw Error('Unexpected cue displacement')
 const c2=easing==='c2'
 function step(u){
   if(!c2)return u*u*(3-2*u)
   const v=Math.min(u,1-u),w=v*v*v*(10+v*(6*v-15))
   return u>.5?1-w:w
 }
 const rate=u=>c2?30*(u*(1-u))**2:6*u*(1-u)
 const p=s=>s+shift*step(s<knot?s/knot:(1-s)/(1-knot))
 const speed=s=>1+shift*(s<knot?rate(s/knot)/knot:-rate((1-s)/(1-knot))/(1-knot))
 function inverse(x){
  if(!shift||x===0||x===1)return x
  if(x===at)return knot
  let a=0,b=1
  for(let n=0;n<52;n++){const m=.5*(a+b);if(p(m)<x)a=m;else b=m}
  return .5*(a+b)
 }
 if(cue?.progress)for(const s of [.2*knot,.5*knot,(1+knot)/2]){
   if(Math.abs(cue.progress(from+s*seconds)-p(s))>1e-8)throw Error('Selected easing differs from planCue')
 }
 const critical=[knot/2,knot,(1+knot)/2]
 return {from,seconds,at,knot,shift,easing,p,inverse,speed,critical,range:[Math.min(...critical.map(speed)),Math.max(...critical.map(speed))]}
}

export function prepareAxis(keys){
 const {pieces}=c2Profile(keys)
 function position(p){
   const i=p<keys[1][0]?0:p<keys[2][0]?1:2
   const {span,l,c3,c4,c5}=pieces[i]
   const u=(p-keys[i][0])/span
   return keys[i][1]+u*(l+u*u*(c3+u*(c4+u*c5)))
 }
 function slope(p){
   const i=p<keys[1][0]?0:p<keys[2][0]?1:2
   const {span,l,c3,c4,c5}=pieces[i]
   const u=(p-keys[i][0])/span
   return (l+u*u*(3*c3+u*(4*c4+u*5*c5)))/span
 }
 return {keys,pieces,position,slope}
}

// C2 pieces have one possible interior speed extremum. The cue rate
// reaches extrema halfway through either side of the snapped instant.
// Between consecutive extrema both absolute factors are monotone. Their
// individual maxima bound the product, even at unobserved subframe times.
function axisPeak(axis,clock,j){
 const {inverse,seconds,p,speed,critical}=clock
 const {keys,pieces,slope}=axis
 const {span,c3,c5}=pieces[j]
 const a=inverse(keys[j][0]),b=inverse(keys[j+1][0])
 const root=c5 ? .3*c3/c5 : 0
 const splits=critical.filter(t=>t>a&&t<b)
 if(root>0&&root<1)splits.push(inverse(keys[j][0]+span*root))
 const points=[a,...splits.sort((x,y)=>x-y),b]
 let lower=0,when=a,upper=0
 function evaluate(s){
   const v=Math.abs(slope(p(s)))/seconds,r=speed(s)
   if(r*v>lower){lower=r*v;when=s}
   return {s,v,r}
 }
 function search(a,b,depth){
   const bound=Math.max(a.v,b.v)*Math.max(a.r,b.r)
   if((a.v-b.v)*(a.r-b.r)>=0||bound<=lower*1.0001+1e-10||!depth){
      upper=Math.max(upper,bound)
      return
   }
   const m=evaluate((a.s+b.s)/2)
   search(a,m,depth-1)
   search(m,b,depth-1)
 }
 const pts=points.map(evaluate)
 for(let i=1;i<pts.length;i++)search(pts[i-1],pts[i],13)
 return {lower,upper:Math.max(lower,upper),at:seconds*when}
}

// All camera axes stay inside their authored ranges. At the selected
// instant, each transformed axis has exactly its original pose. If only
// part of an excursion would exceed the limit, reduce that axis as a
// whole, including both sides of the cue. Never clip per-frame speed.
export function cameraTempo(patch,options={}){
 const clock=cueClock(options)
 const {camera,motion,curves=[]}=patch
 if(camera!=='locked'||!motion||patch.bindings?.some(b=>b.target.startsWith('camera.')))
   throw Error('Expected effectCamera output without camera bindings')
 if(![motion.turn,motion.tilt,motion.distance,motion.lens].every(Number.isFinite)||
    Object.keys(motion).some(k=>!['turn','tilt','distance','lens','target'].includes(k))||
    (motion.target!==undefined&&(!Array.isArray(motion.target)||motion.target.length!==3||
       !motion.target.every(Number.isFinite)||motion.target[2]!==0)))throw Error('Use the base motion of effectCamera')
 if(!curves.length)return {patch,axes:{},changed:false,rate:clock.range}
 const first=curves[0].keys
 if(!first||first.length!==4||first[0][0]!==0||first[3][0]!==1||
    !(first[1][0]>0&&first[2][0]>first[1][0]&&first[2][0]<1))throw Error('Expected four effect camera keys')
 const distance=curves.find(c=>c.target==='camera.distance')
 const focus=curves.find(c=>c.target==='camera.focus')
 if(JSON.stringify(distance?.keys)!==JSON.stringify(focus?.keys))throw Error('Keep focus and distance together')
 const far=Math.max(motion.distance,...(distance?.keys.map(k=>k[1])??[]))
 const angular=Math.min(1,1800/far)
 const caps={turn:12*angular,tilt:7*angular,distance:160,focus:160,x:60,y:52}
 const axes={}
 const start={...motion,target:[...(motion.target??[0,0,0])]}
 let changed=false
 const adjusted=curves.map(c=>{
   const name=c.target.slice(7)
   if(Object.keys(c).some(k=>!['target','keys','time','easing'].includes(k))||!c.target.startsWith('camera.')||!Object.hasOwn(caps,name)||Object.hasOwn(axes,name)||
      c.easing!=='c2'||(c.time??'p')!=='p'||c.keys.length!==4||
      !c.keys.every(([p,v],i)=>p===first[i][0]&&Number.isFinite(v)))throw Error('Expected unmodified guided camera curves')
   const axis=prepareAxis(c.keys)
   const pose=axis.position(clock.at)
   const peaks=[0,1,2].map(j=>axisPeak(axis,clock,j))
   const upper=Math.max(...peaks.map(x=>x.upper)),limit=caps[name]
   const scale=upper>limit+1e-8?limit/upper:1
   axes[name]={peaks,upper,limit,scale,pose}
   if(scale===1)return c
   changed=true
   const keys=c.keys.map(([t,v])=>[t,pose+scale*(v-pose)])
   if(name==='x'||name==='y')start.target[name==='x'?0:1]=keys[0][1]
   else if(name!=='focus')start[name]=keys[0][1]
   return {...c,keys}
 })
 return {patch:changed?{...patch,motion:start,curves:adjusted}:patch,axes,changed,rate:clock.range}
}

const unit=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])unit.push([x/Math.sqrt(3),y/Math.sqrt(3),z/Math.sqrt(3)])

// An optical-flow proxy. The 14 landmarks are stationary in world space,
// unrelated to weather trajectories or model motion. Speeds are pixels/s
// at a 1080-pixel short edge. This is not a perceptual quality score.
function projectionProbe({motion,curves=[]},options={}){
 const {radius=450}=options
 if(!(radius>0&&Number.isFinite(radius)))throw Error('Use a positive subject radius')
 const clock=cueClock(options)
 const axes=Object.fromEntries(curves.map(c=>[c.target.slice(7),prepareAxis(c.keys)]))
 const defaults={...motion,x:motion.target?.[0]??0,y:motion.target?.[1]??0}
 const far=(k)=>axes[k]?Math.max(...axes[k].keys.map(k=>Math.abs(k[1]))):Math.abs(defaults[k])
 const near=axes.distance?Math.min(...axes.distance.keys.map(k=>k[1])):motion.distance
 const radiusFromAim=radius+Math.hypot(far('x'),far('y'))
 const margin=near>radiusFromAim+14 ? .5-motion.lens*radiusFromAim/Math.sqrt(near*near-radiusFromAim*radiusFromAim)/1080:-Infinity
 const inside=margin>=.06-1e-10
 const points=unit.map(v=>v.map(t=>t*radius))
 const rad=Math.PI/180
 function sample(s,save=false){
   const p=clock.p(s),rate=clock.speed(s)/clock.seconds
   const val=k=>axes[k]?axes[k].position(p):defaults[k]
   const vel=k=>axes[k]?rate*axes[k].slope(p):0
   const a=val('turn')*rad,b=val('tilt')*rad,A=vel('turn')*rad,B=vel('tilt')*rad
   const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b)
   const aimX=val('x'),aimY=val('y'),dx=vel('x'),dy=vel('y')
   const distance=val('distance'),dd=vel('distance')
   let sum=0
   const locations=save?[]:null
   for(const [x,y,z] of points){
     const u=x-aimX,v=y-aimY,w=u*sa+z*ca
     const X=u*ca-z*sa,Y=v*cb-w*sb,Z=v*sb+w*cb
     const depth=distance-Z
     if(depth<=14)throw Error('Probe intersects near plane')
     const f=motion.lens/depth
     const dX=-ca*dx-A*w
     const dY=sa*sb*dx-cb*dy-A*sb*X-B*Z
     const dZ=dd+sa*cb*dx+sb*dy-A*cb*X-B*Y
     const vx=f*(dX-X*dZ/depth),vy=f*(dY-Y*dZ/depth)
     sum+=vx*vx+vy*vy
     if(save)locations.push([f*X,f*Y,vx,vy])
   }
   return {rms:Math.sqrt(sum/points.length),locations}
 }
 return {clock,margin,inside,sample}
}

export function projectedTempo(patch,options={}){
 const {fps=30,steps=80}=options
 if(!Number.isInteger(steps)||steps<8||steps>500||!(fps>=1&&fps<=120))throw Error('Invalid sample count or fps')
 const {clock,margin,inside,sample}=projectionProbe(patch,options)
 const keys=patch.curves?.[0]?.keys
 if(!keys)return {margin,inside,still:true}
 const time=keys.map(([p])=>clock.inverse(p))
 const phases=time.slice(0,3).map((lo,i)=>{
   const hi=time[i+1],seconds=clock.seconds*(hi-lo)
   const frame=s=>Math.ceil((clock.from+s*clock.seconds)*fps-1e-8)
   let sum=0,peak=0
   for(let j=0;j<=steps;j++){
     const v=sample(lo+(hi-lo)*(j/steps)).rms
     sum+=v*(j===0||j===steps ? .5 : 1)
     peak=Math.max(peak,v)
   }
   return {seconds,frames:frame(hi)-frame(lo),peak,mean:sum/steps}
 })
 const ratios=name=>[0,2].map(j=>phases[1][name]/Math.max(1e-12,phases[j][name]))
 return {margin,inside,phases,peakRatio:ratios('peak'),meanRatio:ratios('mean')}
}


// Optional second pass. Only score the motion of the *camera* around
// stationary landmarks. It is not a substitute for a preview of the scene.
function settle(patch,options={}){
 const safe=cameraTempo(patch,options)
 if(!options.radius)return {...safe,damped:false}
 const before=projectedTempo(safe.patch,options)
 const unchanged={...safe,before,after:before,damped:false}
 if(before.still||!before.inside)return unchanged
 const slow=sample=>Math.max(...sample.meanRatio)
 const surge=sample=>Math.max(...sample.peakRatio)
 if(slow(before)<=.4&&surge(before)<=.68)return unchanged
 const anchor=options.cue?.at??.5
 const motion={...patch.motion,target:[...(patch.motion.target??[0,0,0])]}
 // Draw the two inner poses towards one another. Keep the selected
 // pose unchanged by recentring the new curve at the exact same p.
 const curves=patch.curves.map(c=>{
   const keys=c.keys
   const middle=.5*(keys[1][1]+keys[2][1])
   const proposed=keys.map(([t,v],i)=>[t,(i===1||i===2)?middle+.5*(v-middle):v])
   const pose=prepareAxis(keys).position(anchor),offset=prepareAxis(proposed).position(anchor)
   const lo=Math.min(...keys.map(k=>k[1])),hi=Math.max(...keys.map(k=>k[1]))
   let scale=1
   for(const [,v] of proposed){
     const delta=v-offset
     if(Math.abs(delta)>1e-10)scale=Math.min(scale,((delta<0?lo:hi)-pose)/delta)
   }
   if(scale<.8)return c
   const replacement=proposed.map(([p,v])=>[p,pose+scale*(v-offset)])
   const name=c.target.slice(7)
   if(name==='x'||name==='y')motion.target[name==='x'?0:1]=replacement[0][1]
   else if(name!=='focus')motion[name]=replacement[0][1]
   return {...c,keys:replacement}
 })
 const candidate=cameraTempo({...patch,motion,curves},options).patch
 const after=projectedTempo(candidate,options)
 return after.inside&&slow(after)<slow(before)&&surge(after)<surge(before)?
   {...safe,changed:true,patch:candidate,before,after,damped:true}:unchanged
}

// The camera guard is explicitly requested at shot level. Non-camera tracks
// and bindings are compiled once, untouched, by particles(). Only camera
// tracks are regenerated, using the final song offset and act boundaries.
export function timeEffectCamera(shot,{from,to,cue},fps){
 const {cameraTiming:opts,camera,motion,bindings}=shot
 if(!opts||Array.isArray(opts)||typeof opts!=='object'||Object.keys(opts).some(k=>k!=='radius'))
   throw Error('Use cameraTiming {radius} with a guided camera and a cue')
 const {radius=450}=opts
 if(!Number.isFinite(radius)||radius<0)throw Error('Use a nonnegative cameraTiming.radius')
 const curves=shot.curves?.filter(c=>c.target.startsWith('camera.'))
 if(!curves?.length||!cue)throw Error('cameraTiming needs guided camera curves and cue')
 const result=settle({camera,motion,curves,bindings},{from,seconds:to-from,fps,cue,radius})
 const {changed,damped,patch,rate,after}=result
 const report={changed,damped,rate,...(after?{referenceInside:after.inside,slowFrames:after.phases[1].frames}:{})}
 return {report,...(changed?{patch}:{})}
}
