// A fixed-end transverse wave attached to a rest-space joint. Each node
// stores a scalar displacement in the single prescribed plane of motion.
// The grouped RVP points retain their own positions, normals and materials.
import {driveCurve} from './elastic-drive.js'
import {FIBER_HZ,fiberHistory} from './motion-rig-physics.js'

const simulations=new WeakMap()
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export function compileString(spec,at){
 const fail=msg=>{throw Error(at+'.string: '+msg)}
 const check=(v,fields)=>{
   if(!v||typeof v!=='object'||Array.isArray(v))fail('expected '+fields.join(', '))
   for(const k of Object.keys(v))if(!fields.includes(k))fail('unknown field '+k)
 }
 const vector=(v,limit,name)=>{
   if(!Array.isArray(v)||v.length!==3||!Array.from(v).every(x=>Number.isFinite(x)&&Math.abs(x)<=limit))
     fail(name+' must be XYZ within ±'+limit)
 }
 const range=(x,min,max,name)=>{
   if(!Number.isFinite(x)||x<min||x>max)fail(name+' must be '+min+'..'+max)
 }
 check(spec,['from','to','segments','speed','damping','pluck','width','drive','hold','mute','clock'])
 const {clock='shot'}=spec
 if(clock!=='shot'&&clock!=='sequence')fail('clock must be shot or sequence')
 const {from,to,segments=20,damping=3,pluck=.3,width=.12,drive,hold,mute}=spec
 vector(from,100000,'from');vector(to,100000,'to')
 const axis=to.map((v,k)=>v-from[k]),length=Math.hypot(...axis)
 if(length<.1)fail('from and to must be at least 0.1 apart')
 const {speed=Math.min(9000,2*length)}=spec
 if(!Number.isInteger(segments))fail('segments must be an integer')
 range(segments,4,24,'segments');range(damping,0,40,'damping')
 range(pluck,.05,.95,'pluck');range(width,.02,.5,'width')
 const limit=Math.min(9000,8*FIBER_HZ*length/segments)
 if(!Number.isFinite(speed)||speed<=0||speed>limit)fail('speed must be positive and at most '+limit+' for this length and segments')
 const signal=(v,name)=>{if(typeof v!=='string'||!/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(v))fail(name+' must name a timing signal')}
 if(drive!==undefined||hold===undefined){
   check(drive,['signal','force','signed'])
   signal(drive.signal,'drive.signal')
   if(drive.signed!==undefined&&typeof drive.signed!=='boolean')fail('drive.signed must be true or false')
   vector(drive.force,30000,'drive.force')
 }
 // A tip that catches the string: while its signal is not zero, the string
 // at pluck cannot stay behind the tip. Back at zero it is free to ring.
 if(hold!==undefined){
   check(hold,['signal','offset'])
   signal(hold.signal,'hold.signal')
   vector(hold.offset,.3*length,'hold.offset')
 }
 // A hand resting on the string: while its signal lasts, every mode returns
 // to rest at this rate without swinging past it.
 if(mute!==undefined){
   check(mute,['signal','damping'])
   signal(mute.signal,'mute.signal')
   range(mute.damping??60,0,400,'mute.damping')
 }
 const gradient=axis.map(v=>v/(length*length))
 const across=(v,name)=>{
   const axial=dot(gradient,v),flat=v.map((x,k)=>x-axial*axis[k]),size=Math.hypot(...flat)
   if(size<1e-8)fail(name+' needs a nonzero component perpendicular to the string')
   return {size,unit:flat.map(x=>x/size)}
 }
 const push=drive&&across(drive.force,'drive.force'),carry=hold&&across(hold.offset,'hold.offset')
 const strength=push?.size??0,direction=(push??carry).unit
 // Each node moves along one line, so a hold and a drive must share it.
 const along=push&&carry?dot(direction,carry.unit):1
 if(Math.abs(along)<.999)fail('hold.offset and drive.force must point along the same line')
 // A compact raised cosine cannot disappear between nodes, even on a
 // very coarse lattice. Both attachments are always immobile.
 const radius=Math.max(width,1/segments),weights=new Float64Array(segments+1)
 let peak=0
 for(let i=1;i<segments;i++){
   const x=(i/segments-pluck)/radius
   if(Math.abs(x)<1)peak=Math.max(peak,weights[i]=.5+.5*Math.cos(Math.PI*x))
 }
 for(let i=1;i<segments;i++)weights[i]*=strength/peak
 return {clock,chord:[...gradient,-dot(gradient,from)],length,speed,damping,segments,weights,direction,
   lead:(drive??hold).signal,
   ...(drive?{drive:{signal:drive.signal,gain:1,...(drive.signed?{signed:true}:{})}}:{}),
   ...(hold?{hold:{signal:hold.signal,gain:1,signed:true,reach:carry.size*Math.sign(along),pluck}}:{}),
   ...(mute?{mute:{signal:mute.signal,gain:1,damping:mute.damping??60}}:{})}
}

export function stringSimulation(s,clock){
 const {length,speed,segments:n,weights,drive,hold,damping,mute}=s
 // u_tt + 2*damping*u_t = speed²*u_xx + force. With a fixed mass
 // density speed² is proportional to tension. Subcycle to keep CFL <= .9.
 const steps=Math.max(1,Math.ceil(speed*n/(.9*length*FIBER_HZ))),rate=FIBER_HZ*steps
 const c2=(speed*n/(length*rate))**2
 const read=(d,field)=>driveCurve(d,clock.tables,(clock.songStart??0)+clock.from,
   clock.duration+(clock.tail??0),rate,'set.motion.string.'+field)
 const curve=drive&&read(drive,'drive'),tip=hold&&read(hold,'hold'),hand=mute&&read(mute,'mute')
 const zero=new Float64Array(n+1)
 if(!curve&&!tip)return {at:()=>({q:zero,level:0})}
 const first=Math.min(curve?.first??Infinity,tip?.first??Infinity)
 // The tip may sit between two nodes: both share the correction, and the
 // pinned ends never move.
 const place=hold?hold.pluck*n:0,node=Math.min(n-1,Math.floor(place+1e-9)),part=Math.max(0,place-node)
 const near=node?1-part:0,far=node+1<n?part:0,grip=near*near+far*far
 const {state,cacheInfo}=fiberHistory([{q:zero,prev:zero}],clock.duration,([old],tick)=>{
   if((tick+1)/FIBER_HZ<=first)return [old]
   let {q,prev}=old
   let level=0
   const a=new Float64Array(n+1),b=steps>1?new Float64Array(n+1):null
   for(let j=0;j<steps;j++){
     const next=j%2?b:a,area=curve?curve.impulse(tick*steps+j):0
     level+=area*FIBER_HZ
     // The impulse of the hand is its mean level over the substep / rate.
     // Its pad resists speed and displacement together (critical damping).
     const palm=hand?mute.damping*hand.impulse(tick*steps+j):0,drag=damping/rate+palm,rest=palm*palm/2
     // After two substeps next aliases prev. Each update only reads
     // prev[i], so only the alternating q/next pair is required.
     for(let i=1;i<n;i++)next[i]=(2*q[i]-(1-drag+rest)*prev[i]+c2*(q[i-1]-2*q[i]+q[i+1])+area*weights[i]/rate)/(1+drag+rest)
     if(tip){
       const s=tip.level(tick*steps+j+1),goal=s*hold.reach,now=near*next[node]+far*next[node+1]
       if(Math.abs(s)>1e-6&&(goal>0?now<goal:now>goal)){
         const push=(goal-now)/grip
         if(near)next[node]+=near*push
         if(far)next[node+1]+=far*push
       }
       if(!curve)level=s
     }
     prev=q;q=next
   }
   return [{q,prev,level}]
 })
 function at(t){
   if(!Number.isFinite(t)||t< -31||t>930)throw Error('set.motion.string: invalid time')
   const index=Math.max(0,t)*FIBER_HZ,tick=Math.floor(index+1e-9),mix=index-tick
   const [a]=state(tick)
   if(mix<=1e-9)return {q:a.q,level:a.level??0}
   const [b]=state(tick+1)
   return {q:a.q.map((v,i)=>v+(b.q[i]-v)*mix),level:a.level??0}
 }
 return {at,cacheInfo}
}

// Reuse the existing GPU fiber rows. Move the offset with the joint,
// including parent rotations and nonuniform scale, leaving the curve of
// the authored rest model intact. Never apply the translation twice.
function simulation(s,clock){
 let sim=simulations.get(s)
 if(!sim){sim=stringSimulation(s,clock);simulations.set(s,sim)}
 return sim
}
export function writeStringRows(p,off,aux,j,matrix,clock){
 const s=j.string
 let sample
 if(clock&&!clock.plan)sample=simulation(s,clock).at(clock.time)
 const axis=matrix.map(r=>dot(r,s.direction))
 p[off]=[j.first,j.last,-2,aux]
 p[aux]=[0,0,0,s.segments]
 p[aux+1]=s.chord
 let excursion=0
 for(let i=1;i<s.segments;i++){
   const d=sample?.q[i]??0
   p[aux+1+i]=[d*axis[0],d*axis[1],d*axis[2],0]
   excursion=Math.max(excursion,Math.abs(d))
 }
 if(clock?.measure)clock.measure({part:j.first,signal:s.lead,level:sample?.level??0,excursion,speed:s.speed,span:s.length})
}

// Sample node displacements at output frame centres. These are local
// distances. Foreshortening, scales, motion blur and visibility come later.
export function stringReport(stage,tables,songStart,timeline,warnings){
 const {fps,frames}=stage
 for(const act of stage.acts)for(const [layer,l] of act.layers.entries()){
   if(!l.motion?.slots)continue
   const span=l.sequence??act
   const clock={from:span.from,duration:span.to-span.from,tail:span.out,tables,songStart}
   const first=Math.max(0,Math.ceil((act.from-1e-6)*fps)),last=Math.min(frames,Math.ceil((act.to-1e-6)*fps))
   for(const {string:s,first:part} of l.motion)if(s){
     const signal=s.lead,sim=simulation(s,clock)
     let peakExcursion=0,peakTime=null
     for(let frame=first;frame<last;frame++){
       const time=frame/fps,{q}=sim.at(time-span.from)
       for(let i=1;i<s.segments;i++)if(Math.abs(q[i])>peakExcursion){
         peakExcursion=Math.abs(q[i]);peakTime=time
       }
     }
     ;(timeline[act.i].strings??=[]).push({layer,part,signal,span:s.length,speed:s.speed,peakExcursion,peakTime,samples:last-first})
     const name='Shot '+act.i+', layer '+layer+', string part '+part+' ('+signal+'): '
     if(peakExcursion<.001*s.length)warnings.push(name+'excursion below 0.1% of span at output frames. Check signal timing, transverse force and speed.')
     if(peakExcursion>.3*s.length)warnings.push(name+'excursion exceeds 30% of span. The linear wave model assumes small deflections. Reduce force or increase speed.')
   }
 }
}
