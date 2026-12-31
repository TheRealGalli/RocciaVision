// Side-view gait in a shared XYZ frame. Phase advances by one per step.
// A foot is stationary for 1.14 steps, giving a short double-support interval.
const fail=m=>{throw Error('figure: '+m)}
const {sin,cos,hypot,sqrt,PI,floor}=Math
function fields(o,keys){
 if(!o||typeof o!=='object'||Array.isArray(o))fail('expected an object')
 for(const k of Object.keys(o))if(!keys.includes(k))fail('unknown field '+k)
}
function range(x,a,b,name){
 if(!Number.isFinite(x)||x<a||x>b)fail(name+' must be in '+a+'..'+b)
 return x
}
export function lineFigure(o){
 fields(o,['height','at','color','farColor','width','facing'])
 const {height=480,at=[0,-height/2,0],width=height*.0045,color='#ffffff',farColor='#838b98',facing=1}=o
 range(height,40,1200,'height')
 range(width,.05,30,'width')
 if(facing!==1&&facing!==-1)fail('facing needs 1 or -1')
 if(!Array.isArray(at)||at.length!==3||!at.every(x=>Number.isFinite(x)&&Math.abs(x)<=900))fail('at needs ground XYZ')
 for(const v of [color,farColor])if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))fail('use #rrggbb colours')
 return {height,at,width,color,farColor,facing}
}
export const figureParts=['body','farThigh','farShin','farFoot','farArm','farForearm','nearThigh','nearShin','nearFoot','nearArm','nearForearm']
const smooth=u=>u*u*u*(10-15*u+6*u*u)
export function walkBones(f,phase,step=.24){
 range(phase,-10000,10000,'phase')
 const {at,height:h,facing}=f
 const hipX=phase*step,hipY=.505+.021*sin(PI*phase)**2
 const point=(x,y,z)=>[at[0]+x*h*facing,at[1]+y*h,at[2]+z*h]
 const bones=[[point(hipX,hipY,0),point(hipX+.025,hipY+.294,0)]]
 for(const side of [0,1]){
   const z=side?.042:-.042
   const cycle=2*floor((phase-side)/2)+side,p=phase-cycle
   const u=Math.max(0,Math.min(1,(p-1.14)/.86)),lift=sin(PI*u)**2
   const ax=(cycle+.57+2*smooth(u))*step,ay=.038+.066*lift
   const dx=ax-hipX,dy=ay-hipY,d=hypot(dx,dy)
   // Intersection of the thigh and shin circles, forward knee branch.
   const a=.26,b=.25,r=(a*a-b*b+d*d)/(2*d)
   if(d>a+b+1e-8||d<Math.abs(a-b))fail('step exceeds leg reach')
   const v=sqrt(Math.max(0,a*a-r*r))
   const hip=point(hipX,hipY,z),ankle=point(ax,ay,z)
   const knee=point(hipX+(dx*r-dy*v)/d,hipY+(dy*r+dx*v)/d,z)
   const roll=-.28*lift*cos(PI*u)
   const toe=point(ax+.095*cos(roll),ay+.095*sin(roll),z)
   const shoulder=point(hipX+.025,hipY+.294,z)
   const swing=-1.52*step*cos(PI*p)
   const elbow=point(hipX+.025+.174*sin(swing-.17),hipY+.294-.174*cos(swing-.17),z)
   const wrist=[elbow[0]+h*facing*.178*sin(swing+.35),elbow[1]-h*.178*cos(swing+.35),elbow[2]]
   bones.push([hip,knee],[knee,ankle],[ankle,toe],[shoulder,elbow],[elbow,wrist])
 }
 return bones
}
export function figureStrokes(spec){
 const f=lineFigure(spec),bones=walkBones(f,0)
 const {height:h,width,color,farColor,facing}=f
 const strokes=[]
 for(const [part,[a,b]] of bones.entries()){
   const line={part,color:part>0&&part<=5?farColor:color,width}
   const xy=(x,y)=>[a[0]+x*h*facing,a[1]+y*h,a[2]]
   if(part===0){
     strokes.push({...line,closed:true,points:[[-.042,0],[-.046,.072],[-.04,.15],[-.045,.26],[-.025,.295],[.008,.315],[.008,.35],[.052,.35],[.052,.315],[.081,.28],[.087,.23],[.05,.14],[.04,.032],[.019,-.012]].map(p=>xy(...p))},
       {...line,ellipse:{center:xy(.034,.401),radii:[.061*h,.075*h]}},
       {...line,points:[xy(.086,.424),xy(.109,.39),xy(.09,.386)]})
   }else if(part===3||part===8){
     strokes.push({...line,closed:true,points:[[-.022,.012],[.019,.012],[.04,-.006],[.097,-.02],[.097,-.038],[-.022,-.038]].map(p=>xy(...p))})
   }else{
     // Tapered outlines with shared circular joints.
     const type=(part-1)%5,ra=[.04,.025,0,.029,.021][type],rb=[.025,.014,0,.021,.012][type]
     const dx=b[0]-a[0],dy=b[1]-a[1],l=hypot(dx,dy)
     const edge=(q,w)=>[q[0]-dy*h*w/l,q[1]+dx*h*w/l,q[2]]
     for(const sign of [-1,1])strokes.push({...line,points:[edge(a,sign*ra),edge(b,sign*rb)]})
     strokes.push({...line,ellipse:{center:a,radii:[h*ra,h*ra]}})
     if(type===4)strokes.push({...line,ellipse:{center:b,radii:[h*.016,h*.025]}})
   }
 }
 return strokes
}
const hands=['far','near']
const forearm=side=>side==='near'?10:5
const handID=side=>side==='near'?12:11

// Author props in the wrist frame. Moving the original drawing into rest
// coordinates happens once. The GPU uses the same range table as the body.
export function heldStrokes(figure,held){
 if(held===undefined)return {strokes:[],grips:[]}
 fields(held,hands)
 const bones=walkBones(figure,0),grips=hands.filter(k=>held[k]!==undefined),strokes=[]
 if(!grips.length)fail('held needs near or far strokes')
 for(const side of grips){
   const wrist=bones[forearm(side)][1]
   if(!Array.isArray(held[side])||!held[side].length||held[side].length>64)fail('held.'+side+' needs 1..64 strokes')
   function locate(p){
     if(!Array.isArray(p)||![2,3].includes(p.length)||!p.every(Number.isFinite))fail('held: expected wrist-local XY or XYZ')
     return wrist.map((v,k)=>v+(p[k]??0))
   }
   for(const line of held[side]){
     if(!line||typeof line!=='object'||Array.isArray(line)||line.part!==undefined)fail('held assigns the part automatically')
     const row={...line,part:handID(side)}
     if(line.ellipse)row.ellipse={...line.ellipse,center:locate(line.ellipse.center)}
     if(Array.isArray(line.points))row.points=line.points.map(locate)
     strokes.push(row)
   }
 }
 return {strokes,grips}
}
function compileReach(reach,grips){
 if(reach===undefined)return []
 fields(reach,hands)
 return Object.entries(reach).map(([side,o])=>{
   fields(o,['offset','amount','roll'])
   const {offset,amount=1,roll=0}=o
   if(!Array.isArray(offset)||offset.length!==2||!offset.every(Number.isFinite)||offset[0]<0)
     fail('reach.'+side+'.offset needs [forward,up] in fractions of body height')
   const [dx,dy]=offset,d=hypot(dx,dy),a=.174,b=.178
   if(d<.09||d>a+b+1e-10)fail('reach.'+side+' outside arm reach (0.09..0.352 of height)')
   if(o.roll!==undefined&&!grips.includes(side))fail('roll needs a held prop on the same hand')
   for(const v of [amount,roll])if(!Number.isFinite(v)&&typeof v!=='string')fail('amount and roll need a number or formula')
   // The forearm turns forward relative to the upper arm. Solve in joint
   // angles so every intermediate pose has the original two bone lengths.
   const bend=Math.acos(Math.max(-1,Math.min(1,(d*d-a*a-b*b)/(2*a*b))))
   const upper=Math.atan2(dx,-dy)-Math.atan2(b*sin(bend),a+b*cos(bend))
   return {side,upper,bend,amount,roll}
 })
}

function stepPlan(phase){
 if(typeof phase==='string'||Number.isFinite(phase))return phase
 fields(phase,['steps','delayBeats','beatsPerStep','align'])
 const {steps,delayBeats=0,beatsPerStep=1,align='beat'}=phase
 if(!Number.isInteger(steps)||steps<1||steps>10000)fail('phase.steps needs an integer in 1..10000')
 if(align!=='beat'&&align!=='entry')fail('phase.align must be beat or entry')
 range(delayBeats,0,10000,'phase.delayBeats')
 range(beatsPerStep,.125,16,'phase.beatsPerStep')
 return {steps,delayBeats,beatsPerStep,align}
}

// Anchor once to the score, independent of camera cuts and seek order.
export function walkTiming(plan,from,offset,beatSeconds){
 const {steps,delayBeats,beatsPerStep,align}=plan
 const earliest=from+delayBeats*beatSeconds
 const first=Math.ceil((earliest-offset)/beatSeconds-1e-9)
 const start=align==='beat'?Math.max(earliest,offset+first*beatSeconds):earliest
 const secondsPerStep=beatsPerStep*beatSeconds
 return {start,end:start+steps*secondsPerStep,secondsPerStep,steps}
}
// C2 ease into and out of a steady stride. Only the outer half-steps
// change speed, so every integer footfall stays on its scheduled beat.
function launch(x){return x*x*x*(6+x*(-8+3*x))}
export function walkPhase({start,end,secondsPerStep,steps},time){
 if(time<=start)return 0
 if(time>=end)return steps
 const u=(time-start)/secondsPerStep
 if(u<.5)return .5*launch(2*u)
 if(u>steps-.5)return steps-.5*launch(2*(steps-u))
 return u
}

export function compileWalk(spec){
 fields(spec,['kind','figure','phase','step','reach','grips','clock'])
 const figure=lineFigure(spec.figure),phase=stepPlan(spec.phase??'beat'),step=range(spec.step??.24,.05,.27,'step')
 const clock=spec.clock===undefined?(phase==='beat'||typeof phase==='object'?'sequence':'shot'):spec.clock
 if(clock!=='sequence'&&clock!=='shot')fail('clock must be shot or sequence')
 const grips=spec.grips??[]
 if(!Array.isArray(grips)||grips.some((key,i)=>!hands.includes(key)||i&&key!=='near')||new Set(grips).size!==grips.length)
   fail('use the original ordered grips returned by particles')
 const reach=compileReach(spec.reach,grips)
 return {kind:'walk',figure,phase,step,clock,grips,reach,rest:walkBones(figure,0),length:figureParts.length+grips.length}
}
export function writeWalk(p,start,walk,evaluate){
 const phase=evaluate(walk.phase,'set.motion.phase')
 const pose=walkBones(walk.figure,phase,walk.step)
 const {height:h,facing}=walk.figure
 const turns={}
 for(const {side,upper,bend,amount,roll} of walk.reach){
   const label='set.motion.reach.'+side
   const t=Math.max(0,Math.min(1,evaluate(amount,label+'.amount')))
   turns[side]=evaluate(roll,label+'.roll')*PI/180
   if(!t)continue
   const id=forearm(side),shoulder=pose[id-1][0]
   const swing=-1.52*walk.step*cos(PI*(phase-(side==='near'?1:0)))
   const first=(swing-.17)*(1-t)+upper*t
   const second=first+.52*(1-t)+bend*t
   const tip=(p,length,angle)=>[p[0]+h*facing*length*sin(angle),p[1]-h*length*cos(angle),p[2]]
   const elbow=tip(shoulder,.174,first)
   pose[id-1][1]=pose[id][0]=elbow
   pose[id][1]=tip(elbow,.178,second)
 }
 for(const [i,[a,b]] of walk.rest.entries()){
   const [c,d]=pose[i],x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1]
   const m=hypot(x,y)*hypot(u,v),cs=(x*u+y*v)/m,sn=(x*v-y*u)/m
   const j=start+i*4
   p[j]=[i,i,0,0]
   p[j+1]=[cs,-sn,0,c[0]-cs*a[0]+sn*a[1]]
   p[j+2]=[sn,cs,0,c[1]-sn*a[0]-cs*a[1]]
   p[j+3]=[0,0,1,c[2]-a[2]]
 }
 // A held object stays upright unless its own roll is directed.
 for(const [i,side] of walk.grips.entries()){
   const id=forearm(side),a=walk.rest[id][1],c=pose[id][1]
   const angle=turns[side]??0,cs=cos(angle),sn=sin(angle)
   const j=start+(walk.rest.length+i)*4
   p[j]=[handID(side),handID(side),0,0]
   p[j+1]=[cs,-sn,0,c[0]-cs*a[0]+sn*a[1]]
   p[j+2]=[sn,cs,0,c[1]-sn*a[0]-cs*a[1]]
   p[j+3]=[0,0,1,c[2]-a[2]]
 }
}
