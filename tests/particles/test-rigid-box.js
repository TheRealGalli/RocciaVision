import assert from 'node:assert/strict'
import {createGranular,granularRecipe} from '../../engine/core/granular.js'
import {rigidBeat,rigidTracks,tiltOf} from '../../engine/core/rigid-beat.js'

const near=(a,b,e,m='')=>assert(Math.abs(a-b)<=e,m+' '+a+' != '+b),len=v=>Math.hypot(...v)
const empty={floor:null,gravity:[0,0,0]}
const spinEnergy=b=>b.box?b.axes.reduce((s,a,i)=>s+b.moments[i]*(a[0]*b.angularVelocity[0]+a[1]*b.angularVelocity[1]+a[2]*b.angularVelocity[2])**2,0):b.inertia*len(b.angularVelocity)**2
const energy=w=>w.bodies.reduce((s,b)=>s+.5*(b.mass*len(b.velocity)**2+spinEnergy(b)),0)
const momentum=(w,k)=>w.bodies.reduce((s,b)=>s+b.mass*b.velocity[k],0)
// A cube at rest stays where it is, on the floor and in a stack of five.
{
 const w=createGranular({hz:480,iterations:12,bodies:[0,1,2,3,4].map(i=>({id:i,size:[1,1,1],position:[0,.5+i,0]}))})
 for(let i=0;i<480*4;i++)w.step()
 for(const [i,b] of w.bodies.entries()){near(b.position[1],.5+i,.004,'stack');near(b.position[0],0,.002);assert(tiltOf(b)<.1&&len(b.velocity)<.03)}
}
// Sliding on a slope: friction holds below its angle, slips above it.
for(const [angle,slips] of [[24,false],[36,true]]){
 const a=angle*Math.PI/180,w=createGranular({hz:480,iterations:12,gravity:[9.81*Math.sin(a),-9.81*Math.cos(a),0],bodies:[{size:[1,.4,1],position:[0,.2,0],friction:.55,restitution:0}]})
 for(let i=0;i<480;i++)w.step()
 const expected=slips?.5*9.81*(Math.sin(a)-.55*Math.cos(a)):0
 near(w.bodies[0].position[0],expected,slips?.02*expected:.002,'slope '+angle)
}
// Tipping over an edge follows the exact pendulum: ω² = 2 m g r (cosφ₀ − cosφ) / I
{
 const w=createGranular({hz:1920,iterations:12,bodies:[{size:[1,1,1],position:[0,0,0],friction:4,restitution:0,rotation:[0,0,Math.sin(-23.5*Math.PI/180),Math.cos(-23.5*Math.PI/180)]}]})
 const b=w.bodies[0],r=Math.SQRT1_2,p0=2*Math.PI/180;b.position[1]=r*Math.cos(p0)
 let seen=0
 for(let i=0;i<1920*2;i++){
   w.step();const phi=2*Math.atan2(-b.rotation[2],b.rotation[3])-Math.PI/4
   if(phi>.5&&phi<.75){seen++;near(b.angularVelocity[2]**2,2*9.81*r*(Math.cos(p0)-Math.cos(phi))/(1/6+r*r),.35,'tipping')}
   if(phi>.75)break
 }
 assert(seen>20)
}
// Free flight of a brick: the angular momentum stays, the spin axis wanders.
{
 const w=createGranular({...empty,hz:960,bodies:[{size:[1,2,.3],position:[0,0,0],angularVelocity:[.2,4,.3]}]}),b=w.bodies[0]
 const L=()=>[0,1,2].map(k=>b.axes.reduce((s,a,i)=>s+a[k]*b.moments[i]*(a[0]*b.angularVelocity[0]+a[1]*b.angularVelocity[1]+a[2]*b.angularVelocity[2]),0))
 w.step();const a=L(),e=energy(w);for(let i=0;i<960*4;i++)w.step()
 L().forEach((v,k)=>near(v,a[k],1e-9,'momentum'));near(energy(w)/e,1,.02,'free energy')
}
// Boxes, spheres and capsules thrown together never gain energy or momentum.
{
 let seed=912771,hits=0,gain=0,drift=0
 const u=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),v=s=>[0,1,2].map(()=>s*(u()-.5))
 for(let n=0;n<60;n++){
   const w=createGranular({...empty,hz:480,iterations:12,bodies:Array.from({length:8},(_,i)=>({id:i,position:v(2.2),velocity:v(6),angularVelocity:v(8),mass:.3+u(),restitution:.6*u(),friction:u(),...(i%3===2?{radius:.15,length:i%2?.3:.7,axis:v(1)}:{size:[.2+u()*.4,.2+u()*.4,.2+u()*.4]})}))})
   w.step();const p=[0,1,2].map(k=>momentum(w,k));let e=energy(w)
   for(let i=0;i<300;i++){w.step();hits+=w.events.length;const x=energy(w);gain=Math.max(gain,(x-e)/e);e=x;for(let k=0;k<3;k++)drift=Math.max(drift,Math.abs(momentum(w,k)-p[k]))}
 }
 console.log({hits,gain,drift});assert(hits>300&&gain<.02&&drift<1e-9)
}
// A moving support carries the box. A yielding one gives way and comes back.
{
 const w=createGranular({hz:480,iterations:12,floor:null,bodies:[{id:'box',size:[1,1,1],position:[0,.5,0],friction:1,restitution:0},{id:'lift',size:[3,.2,3],position:[0,-.1,0],fixed:true,track:[[0,0,-.1,0],[1,0,-.1,0],[2,.6,0,0],[3,.6,0,0]]}]})
 for(let i=0;i<480*3;i++)w.step()
 near(w.bodies[0].position[0],.6,.03,'carried');near(w.bodies[0].position[1],.6,.005,'lifted')
 const s=createGranular({hz:960,iterations:12,floor:null,bodies:[{id:'box',size:[1,1,1],position:[0,1.5,0],mass:1,restitution:0},{id:'step',size:[2,1,2],position:[0,-.5,0],fixed:true,mass:4,spring:{hz:6,damping:.3}}]})
 let low=0;for(let i=0;i<960*4;i++){s.step();low=Math.min(low,s.bodies[1].position[1]+.5)}
 assert(low<-.015&&low>-.04);near(s.bodies[1].position[1]+.5,-1*9.81/(4*(12*Math.PI)**2),.002,'sag');near(tiltOf(s.bodies[0]),0,.1)
}
// Saving and loading a state repeats the same future exactly.
{
 const w=createGranular({hz:480,bodies:[{size:[1,1,1],position:[0,3,0],angularVelocity:[1,2,3],velocity:[1,0,0]}]})
 for(let i=0;i<200;i++)w.step();const s=w.save();for(let i=0;i<300;i++)w.step();const a=structuredClone(w.save());w.load(s);for(let i=0;i<300;i++)w.step();assert.deepEqual(w.save(),a)
}
// A cube goes down three stairs and lands on the beat, then rests flat.
{
 const step=(i)=>({id:'s'+i,size:[1.1,4,2],position:[1.1*i,-2-i,0],fixed:true,friction:.7})
 const recipe={hz:480,iterations:10,floor:null,gravity:[0,-24,0],bodies:[{id:'cube',size:[1,1,1],position:[0,1.4,0],restitution:.15,friction:.7},...[0,1,2,3].map(step)]}
 const hits=[{time:.35,on:'s0'},{time:.95,on:'s1'},{time:1.5,on:'s2'},{time:2.1,on:'s3'}],o={body:'cube',hits,push:3,spin:3,tries:90,refine:60,beam:3,rest:{time:3,x:[3.3,.3]}}
 const t0=performance.now(),a=rigidBeat(recipe,o)
 console.log(a.landings.map(l=>l.on+' '+(l.error*1000).toFixed(1)+'ms '+l.tilt.toFixed(0)+'°').join(' · '),Math.round(performance.now()-t0)+'ms')
 for(const l of a.landings)assert(Math.abs(l.error)<.006)
 const b=rigidTracks(a.recipe,{seconds:3.2,at:10.004,bodies:['cube'],parts:{cube:{firstPart:7,lastPart:7}}})
 const [j]=b.motion;assert.equal(j.firstPart,7);assert(b.signals[j.shift[0]]&&b.signals[j.rotate[2]])
 const last=b.signals[j.rotate[2]].values;near(last.at(-3),0,.5,'rest angle');assert(Math.abs(last[Math.floor(10.004*120)])>80)
 near(Math.round(last[0]/90)*90,last[0],2,'whole turns')
}
for(const bad of [{size:[0,1,1]},{size:[1,1]},{size:[1,1,1],radius:1},{size:[1,1,1],spring:{hz:3}},{size:[1,1,1],fixed:true,release:1},{size:[1,1,1],track:[[1,0,0,0],[0,0,0,0]]}])
 assert.throws(()=>createGranular({bodies:[{position:[0,0,0],...bad}]}),/granular:/)
const g=granularRecipe({hz:240,steps:240,every:60,bodies:[{size:[.1,.1,.1],position:[0,.5,0],angularVelocity:[0,0,4]}]})
assert(g.events.length>0&&g.events[0].b===null)
console.log('Rigid boxes OK · stack, slope, tipping, free flight, mixed shapes, supports, saved states, landings on the beat')
