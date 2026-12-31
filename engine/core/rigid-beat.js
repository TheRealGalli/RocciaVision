// Rigid bodies that land on the music, and poses turned into joints.
//
// Between two contacts only gravity, inertia, friction and corners decide.
// At a contact the author may add a small push. rigidBeat searches the
// smallest pushes that bring each following impact onto its hit, so the
// motion stays physical and the rhythm stays exact.
import {createGranular} from './granular.js'
import {rigidSearchPool} from './rigid-search-pool.js'
const check=(ok,msg)=>{if(!ok)throw Error('rigid beat: '+msg)}
const num=(v,lo,hi,name)=>{check(Number.isFinite(v)&&v>=lo&&v<=hi,name+' outside '+lo+'..'+hi);return v}
const len=v=>Math.hypot(...v)
function dice(seed){
 let s=seed>>>0
 const u=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
 return {u,g:()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u())}
}
const kinetic=b=>.5*b.mass*len(b.velocity)**2+.5*b.axes.reduce((s,a,i)=>s+b.moments[i]*(a[0]*b.angularVelocity[0]+a[1]*b.angularVelocity[1]+a[2]*b.angularVelocity[2])**2,0)
// Tilt from the nearest flat pose, in degrees, for a box on a horizontal face.
export function tiltOf(b){return Math.acos(Math.min(1,Math.max(...b.axes.map(a=>Math.abs(a[1])))))*180/Math.PI}

// Keep JSON input separate from the author's unrestricted Node API and score
// callback. All times here are seconds relative to the simulated scene.
function fields(o,keys,where){
 check(o&&typeof o==='object'&&!Array.isArray(o),where+' needs an object')
 for(const key of Object.keys(o))check(keys.includes(key),where+': unknown field '+key)
}
function band(values,name){
 check(Array.isArray(values)&&values.length===2,name+' needs two numbers')
 const tilt=name==='tilt'
 num(values[0],tilt?0:-1e12,tilt?90:1e12,name)
 num(values[1],tilt?values[0]:0,tilt?90:1e12,name)
}
export function solveRigidBeat(recipe,beat,seconds){
 num(seconds,1e-6,900,'seconds')
 check(Array.isArray(recipe?.bodies)&&recipe.bodies.length<=16,'search needs 1..16 bodies')
 num(recipe.hz===undefined?240:recipe.hz,1,1920,'hz')
 num(recipe.maxSubsteps===undefined?64:recipe.maxSubsteps,1,64,'maxSubsteps')
 for(const b of recipe.bodies){
   check(b?.track===undefined||Array.isArray(b.track)&&b.track.length<=4096,'search track needs up to 4096 rows')
   check(b?.kicks===undefined||Array.isArray(b.kicks)&&b.kicks.length<=256,'search kicks needs up to 256 entries')
 }
 fields(beat,['body','hits','from','rest','seed','beam','tries','refine','push','spin','energy','tolerance','plane','yaw','tilt','firstPush','window','reach','minSpeed'],'beat')
 const world=createGranular(recipe),me=world.bodies.find(b=>b.id===beat.body)
 check(me?.box&&!me.fixed,'body must be the id of a moving box')
 check(world.hz*seconds<=100000,'search needs at most 100000 ticks per replay')
 const {hits,rest,from=me.release}=beat
 num(from,me.release,seconds,'from')
 check(Array.isArray(hits)&&hits.length>0&&hits.length<=16,'search needs 1..16 landings')
 const support=id=>check(id===null?world.floor!==null:world.contacts&&id!==me.id&&world.bodies.some(b=>b.id===id),'missing or disabled support')
 let previous=Math.ceil(from*world.hz-1e-9)/world.hz
 for(const h of hits){
   fields(h,['time','on','free','push','x','tilt'],'hit')
   num(h.time,0,seconds,'hit time')
   check(h.time>previous,'hit times must increase after launch')
   previous=h.time
   support(h.on)
   if(h.free!==undefined){
     check(Array.isArray(h.free)&&h.free.length<=16,'free needs up to 16 supports')
     h.free.forEach(support)
   }
   if(h.push!==undefined)check(Array.isArray(h.push)&&h.push.length===6&&h.push.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e9),'hit.push needs six finite components within ±1e9')
   if(h.x!==undefined)band(h.x,'x')
   if(h.tilt!==undefined)band(h.tilt,'tilt')
 }
 if(rest!==undefined){
   fields(rest,['time','x','y'],'rest')
   num(rest.time,previous+2/world.hz,seconds,'rest.time')
   if(rest.x!==undefined)band(rest.x,'x')
   if(rest.y!==undefined)num(rest.y,-1e12,1e12,'rest.y')
 }
 if(beat.tilt!==undefined)band(beat.tilt,'tilt')
 for(const [k,min,max] of [['seed',0,4294967295],['tries',1,512],['beam',1,8],['refine',0,256]]){
   if(beat[k]!==undefined)check(Number.isInteger(num(beat[k],min,max,k)),k+' must be an integer')
 }
 for(const [k,min,max] of [['yaw',0,10],['firstPush',1e-6,100],['window',1e-6,1],['reach',0,2],['minSpeed',0,1e12]])
   if(beat[k]!==undefined)num(beat[k],min,max,k)
 // Scale the search to the size of the box, including metre-scale models.
 const opts={tries:48,refine:24,beam:3,push:Math.max(1e-9,Math.min(1e9,6*Math.max(...me.box))),...beat,from}
 // Charge every actual substep across all branches, including replay. A
 // worst-case estimate using maxSubsteps rejects even ordinary free flight.
 // Include a quadratic allowance for broad-phase pairs and extra work for
 // contact passes. Never refund a branch when loading a saved state.
 let remaining=230000000
 const n=world.bodies.length,base=n*n+n*world.iterations+32
 function bounded(w){
   const step=w.step
   w.step=()=>{
     step()
     const {substeps,candidates}=w.stats
     remaining-=base*(substeps+Number(w.tick===1))+w.iterations*(8*candidates+16*w.held.size)
     check(remaining>=0,'search work limit reached, reduce tries, beam, refine, hz, duration or bodies')
     return w
   }
   return w
 }
 return search(recipe,opts,{world:bounded(world),replay:r=>bounded(createGranular(r)),seconds})
}

// recipe: the createGranular input. body: id of the box that must play.
// hits: [{time,on}] in seconds, on = id of the support, null for the floor.
// from: launch time. push/spin: size of a push that already feels like a cheat.
// plane:'xy' keeps the motion facing the camera, 'free' lets it turn in 3D.
export function rigidBeat(recipe,o){
 return search(recipe,o)
}
function search(recipe,o,bounds){
 const {body,hits,from=0,rest,seed=1,beam=5,tries=240,refine=120,push=300,spin=3,energy=1,tolerance=.002,plane='xy',yaw=0,tilt,firstPush=6,window=.03,reach=.35,minSpeed,score}=o
 check(Array.isArray(hits)&&hits.length>0&&hits.length<=128,'hits needs 1..128 landings')
 num(from,0,1e6,'from');num(beam,1,64,'beam');num(tries,1,20000,'tries');num(refine,0,20000,'refine')
 num(push,1e-9,1e9,'push');num(spin,1e-9,1e6,'spin');num(tolerance,1e-6,1,'tolerance');num(energy,.1,100,'energy')
 check(['xy','free'].includes(plane),"plane is 'xy' or 'free'")
 hits.reduce((a,h)=>{num(h.time,a,1e6,'hit time');return h.time},from)
 const world=bounds?.world??createGranular(recipe),index=world.bodies.findIndex(b=>b.id===body)
 check(index>=0&&world.bodies[index].box,'body must be the id of a box')
 const me=world.bodies[index],size=Math.max(...me.box),loud=minSpeed??Math.max(world.minImpactSpeed,.08*Math.sqrt(2*len(world.gravity)*size))
 for(const h of hits)check(h.on===null||world.bodies.some(b=>b.id===h.on),'unknown support '+h.on)
 while(world.time<from-1e-9||bounds&&!me.active)world.step()
 const D=dice(seed),legs=[],pad=2/world.hz
 let states=[{at:world.save(),cost:0,kicks:[]}]
 // One leg: push now, then read when and how the wanted support is touched.
 function fly(state,kick,goal,next,limit=Infinity){
   world.load(state.at)
   const had=state.before??Infinity
   // At tick zero the solver resolves existing contacts *before* kicks.
   // Queue this trial after any authored launch, then restore its cursor.
   const queued=bounds&&world.tick===0
   if(!queued)for(let k=0;k<3;k++){me.velocity[k]+=kick[k];me.angularVelocity[k]+=kick[k+3]}
   let cost=(Math.hypot(kick[0],kick[1],kick[2])/push)**2+(Math.hypot(kick[3],kick[4],kick[5])/spin)**2
   if(state.kicks.length===0&&from<=hits[0].time)cost/=firstPush**2
   else{const e=kinetic(me);if(e>had*energy)cost+=30*(e/Math.max(had,1e-9)-energy)}
   // Once a valid incumbent exists, the nonnegative timing penalty alone
   // bounds the last useful instant for a trial. Keep the full horizon when
   // looking for a first solution or evaluating a custom author score.
   const prune=limit<1e5&&!score
   if(prune&&cost>=limit)return {cost:Infinity}
   const horizon=goal.time+(prune?Math.min(reach,window,tolerance*Math.sqrt((limit-cost)/.6)):reach)
   let hit=null
   // Look past the hit too: a late landing still tells which way to push.
   while(world.time<horizon){
     const e0=next||score?kinetic(me):0
     if(queued&&!world.tick){
       const saved=me.kicks
       me.kicks=[...saved,{time:0,velocity:kick.slice(0,3),angularVelocity:kick.slice(3)}].sort((a,b)=>a.time-b.time)
       world.step()
       me.kicks=saved;me.kick--
     }else world.step()
     for(const e of world.events)if((e.a===body||e.b===body)&&e.speed>loud){
       const other=e.a===body?e.b:e.a
       if(other===goal.on){hit={time:e.time,speed:e.speed,before:e0,tilt:tiltOf(me)};break}
       if(!goal.free?.includes(other)&&other!==state.on)return {cost:1e6+cost+1e4*Math.abs(world.time-goal.time)}
     }
     if(hit)break
   }
   if(!hit)return {cost:1e7+cost+Math.abs(me.position[1])/size}
   const error=hit.time-goal.time
   if(Math.abs(error)>window||bounds&&hit.time>bounds.seconds)return {cost:1e5+1e6*Math.abs(error)+cost}
   cost+=(error/tolerance)**2*.6
   const band=goal.tilt??tilt;if(band){const q=hit.tilt<band[0]?band[0]-hit.tilt:hit.tilt>band[1]?hit.tilt-band[1]:0;cost+=(q/8)**2}
   if(goal.x)cost+=Math.max(0,Math.abs(me.position[0]-goal.x[0])-goal.x[1])**2/(size*size)*30
   if(score)cost+=score({body:me,hit,goal,world,index:legs.length})
   const until=world.time+pad
   if(bounds&&rest&&goal===hits.at(-1)&&until>rest.time+1e-9)return {cost:1e5+cost}
   if(next)while(world.time<until-1e-9)world.step()
   return {cost,kick,hit,error,at:next?world.save():null,before:hit.before,on:goal.on}
 }
 const random=(wide,base)=>{
   const k=base??[0,0,0,0,0,0],s=wide*push,w=wide*spin
   return plane==='xy'?[k[0]+D.g()*s,k[1]+D.g()*s,0,0,0,k[5]+D.g()*w]:k.map((v,i)=>v+D.g()*(i<3?(i===2?yaw*s:s):(i<5?yaw*w:w)))
 }
 // A single unspun box above the floor has a constant vertical extent.
 // Solve the vertical parabola first and check it in the actual integrator.
 // Aim just inside the plane at the nearest tick to avoid a round-off miss.
 function floorPush(state,goal){
   if(!bounds||world.bodies.length!==1||hits.length!==1||goal.on!==null||
      rest||goal.push||goal.x||goal.tilt||tilt||me.kicks.length)return
   world.load(state.at)
   if(len(me.angularVelocity)>.01||me.lo[1]<world.floor-.01*size)return
   const dt=Math.round(goal.time*world.hz)/world.hz-world.time
   if(dt<=0)return
   const g=world.gravity[1],height=me.lo[1]-world.floor
   const bias=1e-10*Math.max(size,height,Math.abs(g)*dt*dt)
   const delay=(me.touch||height===0) ? .5*g/world.hz**2 : 0
   const dv=(delay-height-bias)/dt-.5*g*dt-me.velocity[1]
   if(Math.abs(dv)<=1e12)return [0,dv,0,0,0,0]
 }
 for(const goal of hits){
   const pool=rigidSearchPool({beam,goal,fly,bounded:!!bounds,terminal:!rest&&legs.length===hits.length-1})
   for(const state of states){
     const first=state.kicks.length===0,wide=first?firstPush:1.2,own=[]
     const aim=floorPush(state,goal)
     if(aim)own.push({...fly(state,aim,goal,false),kick:aim})
     const direct=own[0]?.cost<1e5
     for(let i=0;i<(direct?1:tries);i++){const kick=i?random(wide*(.15+.85*D.u()),goal.push&&[...goal.push]):goal.push?[...goal.push]:[0,0,0,0,0,0],r=fly(state,kick,goal,false);own.push({...r,kick,state})}
     own.sort((a,b)=>a.cost-b.cost)
     for(const head of own.slice(0,direct?1:3)){
       let best=head,w=.25*wide
       for(let i=0;i<refine&&!direct;i++){const kick=random(w,best.kick),r=fly(state,kick,goal,false,best.cost);if(r.cost<best.cost){best={...r,kick,state}}else w=Math.max(.002,w*.955)}
       if(best.cost<1e5)pool.add(state,best)
     }
   }
   states=pool.take()
   check(states.length,'no landing on '+goal.on+' at '+goal.time+'. Raise tries, push or window, or move the support')
   legs.push(goal)
 }
 // The end: from the last landing to a flat, quiet pose before rest.time.
 if(rest){
   const pool=[]
   for(const state of states){
     const end=(kick,limit=Infinity)=>{
       world.load(state.at);for(let k=0;k<3;k++){me.velocity[k]+=kick[k];me.angularVelocity[k]+=kick[k+3]}
       let cost=(len(kick.slice(0,3))/push)**2+(len(kick.slice(3))/spin)**2;const e=kinetic(me);if(e>state.before*energy)cost+=30*(e/Math.max(state.before,1e-9)-energy)
       if(cost>=limit)return Infinity
       while(world.time<rest.time-1e-9)world.step()
       cost+=(len(me.velocity)/(.01*push))**2*.02+(tiltOf(me)/.5)**2
       if(rest.x)cost+=Math.max(0,Math.abs(me.position[0]-rest.x[0])-rest.x[1])**2/(size*size)*400
       if(rest.y!==undefined)cost+=Math.max(0,Math.abs(me.position[1]-rest.y)-.02*size)**2/(size*size)*1000
       return cost
     }
     let best={kick:[0,0,0,0,0,0]};best.cost=end(best.kick)
     for(let i=0;i<tries;i++){const kick=random(1.2*D.u());const c=end(kick,best.cost);if(c<best.cost)best={kick,cost:c}}
     let w=.3;for(let i=0;i<refine;i++){const kick=random(w,best.kick),c=end(kick,best.cost);if(c<best.cost)best={kick,cost:c};else w=Math.max(.003,w*.96)}
     pool.push({...state,cost:state.cost+best.cost,rest:best.cost,kicks:[...state.kicks,{time:state.at.time,velocity:best.kick.slice(0,3),angularVelocity:best.kick.slice(3)}]})
   }
   pool.sort((a,b)=>a.cost-b.cost);states=pool
 }
 const [win]=states
 const own=recipe.bodies.find((b,i)=>(b.id??i)===body)
 const kicks=[...(own.kicks??[]),...win.kicks]
 const done={...recipe,bodies:recipe.bodies.map(b=>b===own?{...b,kicks}:b)}
 // Play the finished recipe from the start: it must repeat what was found.
 const again=bounds?bounds.replay(done):createGranular(done),mine=again.bodies[index],landings=win.land;let k=0
 const until=rest?.time??Math.min(bounds?.seconds??Infinity,hits.at(-1).time+window)
 while(again.time<until-1e-9){
   again.step()
   for(const e of again.events)if(k<hits.length&&(e.a===body?e.b:e.b===body?e.a:NaN)===hits[k].on&&e.speed>loud&&Math.abs(e.time-hits[k].time-landings[k].error)<1e-6){landings[k].replay=e.time-hits[k].time;k++;break}
 }
 check(k===hits.length&&landings.every(l=>Math.abs(l.replay-l.error)<1e-6),'the finished recipe does not repeat the search')
 return {recipe:done,kicks,pose:{position:mine.position.slice(),rotation:mine.rotation.slice(),tilt:tiltOf(mine),speed:len(mine.velocity)},landings:win.land,cost:win.cost,...(rest?{rest:win.rest}:{})}
}

// Sample a recipe at a fixed rate and return what particle_video reads:
// one curve per moving channel for music.timing.signals and one joint each.
// at = seconds of song before the recipe starts. The rest pose of the model is
// the pose at `rest` (default the last one), so there every channel is zero.
export function rigidTracks(recipe,{seconds,fps=120,at=0,rest=seconds,bodies,parts={},prefix='r'}){
 num(seconds,1/fps,900,'seconds');num(fps,12,480,'fps')
 const world=createGranular(recipe),n=Math.round(seconds*fps)+1
 const wanted=bodies??world.bodies.filter(b=>!b.fixed||b.spring||b.track).map(b=>b.id)
 const rows=new Map(wanted.map(id=>[id,[]])),events=[]
 const read=()=>{for(const b of world.bodies)if(rows.has(b.id)){
   const m=b.axes??basis(b.rotation)
   rows.get(b.id).push([...b.position,m[0].slice(),m[1].slice(),m[2].slice()])}}
 const every=world.hz/fps;check(Number.isInteger(every),'hz must be a multiple of fps')
 world.prime();read()
 for(let i=1;i<n;i++){for(let k=0;k<every;k++){world.step();for(const e of world.events)events.push({...e})}read()}
 const signals={},motion=[],lead=Math.floor(at*fps),r0=Math.min(n-1,Math.round(rest*fps))
 for(const [i,id] of wanted.entries()){
   const list=rows.get(id),home=list[r0],name=(prefix+i).replace(/[^A-Za-z0-9_]/g,'_')
   // Relative rotation Q = R(t)·R(rest)ᵀ, as Z·Y·X angles without jumps.
   const angles=list.map(q=>{
     const M=[0,1,2].map(r=>[0,1,2].map(c=>[3,4,5].reduce((s,a)=>s+q[a][r]*home[a][c],0)))
     const y=Math.asin(Math.max(-1,Math.min(1,-M[2][0])))
     return [Math.atan2(M[2][1],M[2][2]),y,Math.atan2(M[1][0],M[0][0])].map(v=>v*180/Math.PI)
   })
   for(let k=0;k<3;k++){for(let j=r0+1;j<n;j++)angles[j][k]-=360*Math.round((angles[j][k]-angles[j-1][k])/360);for(let j=r0-1;j>=0;j--)angles[j][k]-=360*Math.round((angles[j][k]-angles[j+1][k])/360)}
   const joint={name,...(parts[id]??{}),pivot:home.slice(0,3).map(v=>+v.toFixed(4)),rotate:[0,0,0],shift:[0,0,0],scale:[1,1,1]}
   const put=(field,k,values)=>{
     if(Math.max(...values.map(Math.abs))<1e-3)return
     const key=name+field[0]+'xyz'[k];joint[field][k]=key
     // Keep the curve aligned with the song even when at is not on the grid.
     const at0=j=>{const x=(lead+j)-at*fps,a=Math.max(0,Math.min(n-1,x)),q=Math.floor(a),v=values[q];return v+((values[q+1]??v)-v)*(a-q)}
     signals[key]={fps,values:Array(lead).fill(+values[0].toFixed(4)).concat(Array.from({length:n+1},(_,j)=>+at0(j).toFixed(4)))}
   }
   for(let k=0;k<3;k++){put('rotate',k,angles.map(a=>a[k]));put('shift',k,list.map(q=>q[k]-home[k]))}
   motion.push(joint)
 }
 return {signals,motion,events}
}
function basis([x,y,z,w]){return [[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]]}
