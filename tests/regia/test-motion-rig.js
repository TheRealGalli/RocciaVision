import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {motionRig,motionRigSchema} from '../../engine/motion-rig.js'
import {compileRig,sampleRig,solveRigChain,worldPoint,len,sub,add,mul} from '../../engine/core/motion-rig.js'
import {compileParticleMotion,writeParticleMotion,motionRows} from '../../engine/core/particle-motion.js'
import {readParticles} from '../../engine/particle-pack.js'
import {inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {NR} from '../../engine/core/gpu.js'
import {fiberSimulation,FIBER_HZ} from '../../engine/core/motion-rig-physics.js'
import {fiberClearance} from '../../engine/core/fiber-check.js'
import {withHeavyJob} from '../../engine/heavy.js'

const recipe=file=>JSON.parse(fs.readFileSync(new URL('../../examples/'+file+'.json',import.meta.url)))
const example={...recipe('motion-rig'),count:8192}
const grasp={...recipe('motion-rig-presa'),count:4096}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vision-motion-rig-'))
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b)
const close=(a,b,tol)=>near(len(sub(a,b)),0,tol)
const apply=(matrix,q)=>matrix.map(r=>q.reduce((s,v,i)=>s+r[i]*v,r[3]))
const reject=(o,re)=>assert.rejects(motionRig(tmp,{...example,name:'invalid',...o}),re)
let video
try{
 assert.equal(motionRigSchema.additionalProperties,false)
 assert.ok(!motionRigSchema.properties.project)
 await reject({name:'../../escape'},/name/)
 await reject({count:262145},/count/)
 await reject({count:100},/increase count/)
 await reject({foo:1},/unknown field/)
 await reject({storage:'compact'},/exact or raw/)
 await reject({clock:'film'},/clock/)
 for(const physics of [{mass:0},{damping:-1},{slack:.8},{segments:25},{segments:4.5},{iterations:256},
     {gravity:[0,Infinity,0]},{guide:-2},{stiffness:1.1},{floor:NaN},{spheres:[{center:'missing:1',radius:1}]},
     {spheres:[{center:[1,2,3],radius:0}]},{unknown:true},false]){
   await reject({fibers:[{...example.fibers[0],physics}]},/physics/)
 }
 await reject({fibers:example.fibers.map(f=>({...f,physics:{segments:24}}))},/slots/)
 await reject({chains:[example.chains[0],example.chains[0]]},/duplicate/)
 await reject({chains:[{...example.chains[0],root:'est:2'}]},/unknown anchor/)
 await reject({chains:[{...example.chains[0],target:[[0,1,1,1],[0,2,2,2]]}]},/increase/)
 await reject({chains:[{...example.chains[0],lengths:[0,1]}]},/length/)
 await reject({chains:[{...example.chains[0],power:24}]},/power/)
 await reject({chains:[{...example.chains[0],lengths:Array(12).fill(60)}],fibers:[]},/slots/)
 await reject({chains:[{...example.chains[0],contacts:[{from:.5,to:.502,at:[810,12,44]}]}],fibers:[]},/unreachable contact/)
 await reject({fibers:[{from:'ovest:0',to:'est:9'}]},/unknown anchor/)
 await reject({fibers:[{from:'ovest:0',to:'ovest:0'}]},/different anchors/)
 assert.deepEqual(fs.readdirSync(tmp),[])
 const external=fs.mkdtempSync(path.join(os.tmpdir(),'vision-motion-external-'))
 try{
   fs.symlinkSync(external,path.join(tmp,'assets'),'dir')
   await reject({},/outside|regular directory/)
   assert.deepEqual(fs.readdirSync(external),[])
   fs.unlinkSync(path.join(tmp,'assets'))
 }finally{fs.rmSync(external,{recursive:true})}

 const a=await motionRig(tmp,example),b=await motionRig(tmp,{...example,name:'second'})
 const read=file=>fs.readFileSync(path.join(tmp,file))
 assert.ok(read(a.file).equals(read(b.file)))
 assert.equal(a.storage,'exact')
 const raw=await motionRig(tmp,{...example,name:'raw',storage:'raw'})
 assert.equal(raw.format,'rvp-1')
 assert.deepEqual(readParticles(path.join(tmp,a.file)),readParticles(path.join(tmp,raw.file)))
 assert.deepEqual(JSON.parse(read(a.rigFile)).shot,a.shot)
 assert.equal(a.parts,13)
 assert.equal(a.mapping.reduce((s,q)=>s+q.count,0),example.count)
 assert.equal(inspectPack(tmp,a.file).totalParts,a.parts)
 assert.ok(a.diagnostics.pinned>20&&a.diagnostics.maxLengthError<1e-7)
 assert.deepEqual(a.diagnostics.warnings,[])
 assert.ok(a.diagnostics.framing.distance>1020)
 assert.equal(a.diagnostics.framing.target.length,3)
 assert.ok(a.diagnostics.framing.target.every(Number.isFinite))
 await assert.rejects(motionRig(tmp,example),/already exists/)
 fs.writeFileSync(path.join(tmp,'assets/invalid.rig.json'),'keep')
 await reject({},/already exists/)
 assert.equal(read('assets/invalid.rig.json').toString(),'keep')
 assert.ok(!fs.existsSync(path.join(tmp,'assets/invalid.rvp')))

 // Radius applies between nodes too. Five segments put the crossing inside both middle edges.
 assert.ok(!('fiberCheck' in a.diagnostics))
 const pairRig=(z,end=z)=>({
   count:1024,chains:[
     {name:'a',root:[-100,0,0],target:[100,0,0],pole:[0,50,0],lengths:[200]},
     {name:'b',root:[[0,0,-100,z],[1,0,-100,end]],target:[[0,0,100,z],[1,0,100,end]],pole:[100,0,0],lengths:[200]}],
   fibers:['a','b'].map(id=>({from:id+':0',to:id+':1',spread:0,
     physics:{gravity:[0,0,0],slack:1,segments:5,radius:2,stiffness:0}})),
   fiberCheck:{pair:[0,1],ticks:1}
 })
 for(const [k,[z,status]] of [[0,'overlap'],[3.9,'overlap'],[4,'touch'],[4.1,'clear']].entries()){
   const study=await motionRig(tmp,{...pairRig(z),name:'cross'+k})
   const check=study.diagnostics.fiberCheck
   assert.equal(check.status,status)
   near(check.clearance,z-4)
   near(check.lowerBound,z-4)
   assert.deepEqual(check.closest.segments,[2,2])
   assert.deepEqual(JSON.parse(read(study.rigFile)).diagnostics.fiberCheck,check)
   assert.equal(study.diagnostics.warnings.length,status==='clear'?0:1)
 }
 const silent=pairRig(-10,20)
 const probe=await motionRig(tmp,{...silent,name:'moving'})
 const swept=probe.diagnostics.fiberCheck
 assert.ok(swept.tickClearance>0&&swept.clearance< -3.999&&swept.status==='overlap')
 assert.ok(swept.closest.tick>0&&swept.closest.tick<1&&swept.evaluations<=500075)
 delete silent.fiberCheck
 const unprobed=await motionRig(tmp,{...silent,name:'unprobed'})
 assert.ok(read(probe.file).equals(read(unprobed.file)))
 assert.deepEqual(probe.shot.set,unprobed.shot.set)
 for(const fiberCheck of [null,false,{ticks:0,pair:[0,1]},{ticks:721,pair:[0,1]},{ticks:1,pair:[1,1]},
     {ticks:1,pair:[0,2]},{ticks:1,pair:[0,1],other:true},{ticks:1.5,pair:[0,1]}]){
   await reject({...pairRig(1),name:'invalidPair',fiberCheck},/fiberCheck/)
 }
 await reject({...example,name:'invalidPair',fiberCheck:{ticks:1,pair:[0,1]}},/fiberCheck/)
 // Isolate a rigid sweep from the inertia of the actual rig, including an off-centre crossing.
 const axis=[-100,0,0,100,0,0]
 for(const end of [10,70]){
   const check=fiberClearance(t=>{
     const z=t?end:-10
     return [axis,[0,-100,z,0,100,z]]
   },1,4)
   near(check.tickClearance,6)
   near(check.clearance,-4)
   near(check.closest.tick,10/(10+end))
 }
 for(const edge of [[-50,3,4,50,3,4],[0,3,4,0,3,4],[103,4,0,104,4,0]])
   near(fiberClearance(()=>[axis,edge],1,4).clearance,1)

 // Move a first key without rebaking. The original bind transforms survive.
 const edited=structuredClone(a.shot.set.motion)
 edited.chains[0].target[0][1]+=40
 const bound=compileRig(edited)
 assert.deepEqual(bound.rest.frames,a.shot.set.motion.bind)
 assert.ok(len(sub(sampleRig(bound,0).frames[4].center,bound.rest.frames[4].center))>39)
 edited.bind[0].axes[0]=[0,0,0]
 assert.throws(()=>compileRig(edited),/invalid bind/)

 // Exercise the inner and outer reach limits, arbitrary lengths, a shared
 // branching joint, a singular pole, and a degenerate folded chain.
 for(const lengths of [[80],[80,40],[70,70],[100,200,30],[54,120,56,210,121]]){
   const sum=lengths.reduce((x,y)=>x+y),min=Math.max(0,2*Math.max(...lengths)-sum)
   for(const d of [0,1,19,76,155,255,780]){
     const {joints,error}=solveRigChain([0,0,0],lengths,[0,0,d],[0,0,100])
     near(error,Math.max(0,min-d,d-sum))
     lengths.forEach((v,i)=>near(len(sub(joints[i],joints[i+1])),v))
   }
 }
 const branch=compileRig({kind:'rig',chains:[example.chains[0],{...example.chains[1],root:'ovest:1',contacts:[]}]})
 const tree=sampleRig(branch,.3,.2)
 close(tree.poses.get('ovest').joints[1],tree.poses.get('est').joints[0])
 assert.equal(branch.parts.length,9)
 const c=await motionRig(tmp,grasp),hand=compileParticleMotion(c.shot.set.motion)
 const rig=compileParticleMotion(a.shot.set.motion)
 const data=readParticles(path.join(tmp,a.file)),samples=[]
 for(let i=0;i<data.length;i+=12)if(data[i+11]===10)samples.push(Array.from(data.slice(i,i+3)))
 const rest=rig.rest.frames[10]
 const A=rest.center,B=worldPoint(rest,[1,0,0])
 for(const q of [A,B])assert.equal(samples.filter(v=>len(sub(q,v))<.0001).length,example.fibers[0].strands)

 // Rebuild exactly the affine and quadratic position terms sent to WGSL.
 // Round uniforms to f32 as on the GPU and measure real RVP endpoint rows.
 const table=Array.from({length:motionRows(rig.length)},()=>[0,0,0,0])
 let maxEndpointError=0,maxContactError=0
 for(let i=0;i<=120;i++){
   const p=i/120,kick=(i%7)/6
   const frame=sampleRig(rig,p,kick),target=frame.frames[10]
   const {poses}=sampleRig(hand,p,kick)
   if(p>=.3&&p<=.68){
     const x=poses.get('perno').joints.at(-1),y=poses.get('presa').joints.at(-1)
     maxContactError=Math.max(maxContactError,len(sub(x,y)))
   }
   writeParticleMotion(table,34,rig,k=>k==='p'?p:kick)
   const start=table[NR][1]
   const j=start+4*10,aux=table[j][3]
   const m=table.slice(j+1,j+4).map(row=>row.map(Math.fround))
   const delta=table[aux].slice(0,3).map(Math.fround),grad=table[aux+1].map(Math.fround)
   const point=q=>{
     const t=Math.max(0,Math.min(1,apply([grad],q)[0]))
     return add(apply(m,q),mul(delta,4*t*(1-t)))
   }
   for(const [q,anchor] of [[A,target.center],[B,worldPoint(target,[1,0,0])]]){
     const hit=samples.find(v=>len(sub(v,q))<.0001)
     maxEndpointError=Math.max(maxEndpointError,len(sub(point(hit),anchor)))
   }
   const belly=f=>add(worldPoint(f,[.5,0,0]),f.bend)
   close(point(belly(rest)),belly(target),.001)
   near(table[start+4][2],frame.poses.get('ovest').power)
 }
 assert.ok(maxEndpointError<.001&&maxContactError<1e-7)
 const clip=await compileParticleVideo(tmp,tmp,{direction:'cinema',video:{
   size:[320,256],fps:24,duration:4,music:{timing:{hits:{kick:[1,2,3]}}}},
   shots:[{...a.shot,camera:'locked',motion:{turn:15,tilt:9,distance:1260}}]})
 assert.equal(clip.report.packs[a.file],example.count)
 assert.equal(clip.report.timeline[0].kickHits,3)
 const testRig=physics=>compileRig({kind:'rig',chains:[
   {name:'a',root:[-150,0,0],target:[150,0,0],lengths:[300],pole:[0,1,0]}],
   fibers:[{from:'a:0',to:'a:1',spread:0,bend:[0,-25,0],physics:{segments:12,iterations:20,...physics}}]})
 const tick=1/FIBER_HZ
 const stillClock={from:3,hits:[[3.25,1]],progress:()=>0,kick:()=>0}
 const rope=(physics,clock=stillClock)=>fiberSimulation(testRig(physics),clock,sampleRig)
 const centre=(sim,t)=>sim.at(t)[0].nodes.slice(18,21)
 const drive={signal:'voice',force:[0,0,800]}
 const curveClock={...stillClock,from:1,songStart:.5,duration:6,hits:[],
   tables:{voice:{fps:4,values:[0,0,0,0,0,0,0,0,0,1,1,1,0,0,0,0]}}}
 const driven={drive,damping:4,slack:1.15,floor:-110}
 const strand=rope(driven,curveClock)
 assert.deepEqual(centre(strand,.5),centre(rope({...driven,drive:undefined}),.5))
 const middle=centre(strand,1.1)
 assert.ok(middle[2]>10)
 let edge=0
 for(let j=0;j<=96;j++){
   const [{nodes}]=strand.at(j/32,undefined,m=>{
     edge=Math.max(edge,m.maxEdgeError)
     assert.equal(m.signal,'voice')
     assert.ok(m.maxPenetration<.001)
     if(j===32)near(m.level,1)
   })
   assert.deepEqual([...nodes.slice(0,3)],[-150,0,0])
   assert.deepEqual([...nodes.slice(-3)],[150,0,0])
 }
 const residual=centre(strand,6)[2]
 console.log('Fiber continuous drive',{z:middle[2],residual,edge})
 assert.ok(edge<.01&&Math.abs(residual)<1)
 assert.deepEqual(centre(strand,1.1),middle)
 assert.deepEqual(centre(rope(driven,{...curveClock,tables:{}}),1.1),centre(rope({...driven,drive:undefined}),1.1))
 assert.throws(()=>testRig({drive:{signal:'voice',force:[1,2]}}),/drive.force/)
 assert.throws(()=>testRig({drive:{...drive,signal:'a.b'}}),/drive.signal/)
 assert.throws(()=>rope(driven,{...curveClock,tables:{voice:{fps:0}}}),/physics.drive/)
 const impulse=[0,0,150],free={gravity:[0,0,0],stiffness:0,impulse}
 const light=rope(free),heavy=rope({...free,mass:2})
 close(centre(light,.25),centre(light,0))
 near(centre(light,.25+tick)[2]/centre(heavy,.25+tick)[2],2,.005)
 const delayed=rope(free,{...stillClock,hits:[[3.254,1]]})
 near(centre(delayed,.253)[2],0)
 assert.ok(centre(delayed,.28)[2]>1)
 assert.ok(centre(light,.35)[2]>10)
 assert.ok(centre(rope({...free,damping:20}),.35)[2]<centre(light,.35)[2])
 assert.ok(centre(rope({stiffness:0}),.15)[1]<centre(light,0)[1]-.5)
 const floor=rope({floor:-38}),sphere=rope({stiffness:0,spheres:[{center:[12,-93,0],radius:48}]})
 for(let i=0;i<70;i++){
   for(const sim of [floor,sphere]){
     const [{nodes}]=sim.at(i/33,undefined,m=>assert.ok(m.maxPenetration<.001,'floor or sphere penetration'))
     close(nodes.slice(0,3),[-150,0,0]);close(nodes.slice(-3),[150,0,0])
     assert.ok(nodes.every(Number.isFinite))
   }
 }
 // The distance from a sphere to the between-node chord must also be valid.
 const collision=sphere.at(1)[0].nodes
 let closest=Infinity
 for(let j=0;j<collision.length-3;j+=3)for(let k=0;k<=256;k++){
   const point=[0,1,2].map(n=>collision[j+n]+(collision[j+n+3]-collision[j+n])*k/256)
   closest=Math.min(closest,len(sub(point,[12,-93,0])))
 }
 near(closest,50,.001)
 assert.ok(centre(floor,1)[1]>=-36)
 // A collider on a second chain lifts the rope. A more compliant
 // material stretches further under the same load and contacts.
 const lifted=compliance=>{
   const rig=compileRig({kind:'rig',chains:[
     {name:'a',root:[-150,0,0],target:[150,0,0],lengths:[300],pole:[0,1,0]},
     {name:'lift',root:[[0,12,-93,0],[1,12,-74,0]],lengths:[25],target:[12,-40,0],pole:[10,0,5]}],
     fibers:[{from:'a:0',to:'a:1',spread:0,bend:[0,-25,0],physics:{
       segments:12,iterations:20,stiffness:0,spheres:[{center:'lift:0',radius:48}],compliance}}]})
   const sim=fiberSimulation(rig,{from:0,hits:[],progress:t=>Math.min(1,t/3),kick:()=>0},sampleRig)
   let length
   for(let i=0;i<96;i++)sim.at(i/30,undefined,m=>{
     assert.ok(m.maxPenetration<.0001)
     length=m.length
   })
   assert.ok(centre(sim,3)[1]>centre(sim,0)[1]+10)
   return length
 }
 assert.ok(lifted(.001)>lifted(0)+1)
 const measured=structuredClone(grasp)
 measured.name='simulated'
 measured.fibers[0].physics={segments:14,slack:1.15,damping:1.6,impulse:[0,240,95],guide:5,
   floor:-150,spheres:[{center:[40,-90,0],radius:64}]}
 const physical=await motionRig(tmp,measured)
 assert.equal(physical.diagnostics.physics[0].hz,120)
 assert.ok(physical.diagnostics.physics[0].minSlack>=1)
 // Two cameras can divide one gesture without starting a second simulation.
 const take=await motionRig(tmp,{...grasp,name:'carry',clock:'sequence',fibers:[{...grasp.fibers[0],
   physics:{segments:14,slack:1.15,damping:3,drive,impulse:[0,240,95],guide:5}}]})
 const angle={...take.shot,camera:'locked',motion:{turn:15,tilt:9,distance:1570}}
 const meta={size:[320,400],fps:24,duration:3,hold:0,music:{start:.5,timing:{hits:{kick:[1.42,2.4]},
   signals:{voice:{fps:4,values:[0,0,0,0,0,1,1,1,0,0,0,0,0,0,0,0]}}}}}
 const multi=(shots,direction='manual')=>compileParticleVideo(tmp,tmp,{direction,video:meta,shots})
 const second=structuredClone(angle)
 second.set.motion=Object.fromEntries(Object.entries(second.set.motion).reverse())
 second.from=1.1
 const directed=await multi([angle,second],'cinema')
 assert.equal(directed.data.acts[1].travel.swirl,0)
 assert.deepEqual(directed.report.timeline.map(t=>t.rigs),Array(2).fill([{layer:0,first:0,last:1,from:0,to:3}]))
 const explicit=await multi([angle,{...second,travel:{seconds:.4,swirl:.5}}],'cinema')
 assert.equal(explicit.data.acts[1].travel.swirl,.5)
 const different=structuredClone(second)
 different.set.motion.fibers[0].physics.mass=2
 const split=await multi([angle,{...different,travel:{cut:true}},{...angle,from:2,travel:{cut:true}}])
 assert.deepEqual(split.report.timeline.map(t=>t.rigs[0].first),[0,1,2])
 const delayedTake=await multi([{...different,from:0},...[.5,1.1,2.1].map(from=>({...angle,from,travel:{cut:true}}))])
 const later=await openVideo(delayedTake.data,tmp,{plan:true})
 const offsetClock=later.acts[3].layers[0].sequence
 assert.equal(offsetClock,later.acts[1].layers[0].sequence)
 assert.notEqual(offsetClock,later.acts[0].layers[0].sequence)
 near(offsetClock.progress(.25),0)
 near(offsetClock.progress(1.75),.5)
 near(offsetClock.progress(3),1)
 const marks=await openVideo({...directed.data,acts:directed.data.acts.map((q,i)=>i?q:{...q,cue:{at:.72,prefer:'kick'}})},tmp,{plan:true})
 const run=marks.acts[1].layers[0].sequence
 assert.equal(marks.acts[0].layers[0].motion,marks.acts[1].layers[0].motion)
 near(run.progress(marks.acts[0].cue.snap),.72*1.1/3)
 near(run.progress(1.1),1.1/3)
 near(run.progress(1.61),1.61/3)
 const rig3=compileRig(physical.shot.set.motion)
 const clock={from:0,hits:Array.from({length:90},(_,i)=>[i*.4,1]),
   progress:t=>Math.min(t/36,1),kick:t=>Math.exp(-(t%.4)*6.25)}
 const t0=performance.now(),sim=fiberSimulation(rig3,clock,sampleRig),t1=performance.now()
 const sought=sim.at(33.367),t2=performance.now()
 sim.at(30.367)
 const t3=performance.now()
 assert.deepEqual(sim.at(33.367),sought)
 const continuous=fiberSimulation(rig3,clock,sampleRig)
 let maxRopeError=0,maxPenetration=0
 for(let i=0;i<=36*30;i++){
   const t=i/30,pose=sampleRig(rig3,clock.progress(t),clock.kick(t))
   const [{nodes:q,length:L}]=continuous.at(t,pose,m=>{
     maxRopeError=Math.max(maxRopeError,m.maxEdgeError/(m.restLength/14))
     maxPenetration=Math.max(maxPenetration,m.maxPenetration)
   })
   assert.ok(q.every(x=>Number.isFinite(x)&&Math.abs(x)<1000))
   close(q.slice(0,3),pose.poses.get('perno').joints[1])
   close(q.slice(-3),pose.poses.get('presa').joints[1])
   if(i===1001)assert.deepEqual(continuous.at(33.367),sought)
   assert.ok(L>0)
 }
 assert.deepEqual(continuous.at(33.367),sought)
 const memory=continuous.cacheInfo()
 assert.ok(memory.checkpoints<=64&&memory.recent<=16&&memory.arrayBytes<65536)
 assert.ok(maxRopeError<.005&&maxPenetration<.0001)
 console.log('Fiber simulation 36 s', {initMs:t1-t0,seekMs:t2-t1,backMs:t3-t2,maxRopeError,maxPenetration,memory})
 if(!process.env.VISION_RIG_CPU_ONLY)await withHeavyJob('motion_rig GPU',async()=>{
   video=await openVideo(clip.data,tmp)
   const before=Buffer.from(await video.pixels(.2))
   const moved=Buffer.from(await video.pixels(1.7))
   let red=0,metal=0,difference=0
   for(let j=0;j<before.length;j+=4){
     if(before[j]>80&&before[j+1]<before[j]*.5)red++
     if(before[j+2]>100&&before[j+1]>85)metal++
     difference+=Math.abs(before[j]-moved[j])
   }
   assert.ok(red>40&&metal>50&&difference>10000,JSON.stringify({red,metal,difference}))
   assert.ok(before.equals(await video.pixels(.2)),'seek order must not affect pixels')

   // Isolate both nonlinear GPU branches. All camera, light and joint
   // transforms are constant. The same source serves both halves of a cut.
   await video.free();video=null
   const isolate=power=>{
     const set=structuredClone(a.shot.set)
     set.scene=a.file;set.count=a.count
     for(const q of set.motion.chains){
       q.target=q.target[0].slice(1);q.contacts=[];q.kick=[0,0,0]
       if(!power)q.power=6
     }
     for(const f of set.motion.fibers){
       if(Array.isArray(f.bend[0]))f.bend=f.bend[0].slice(1)
       f.kick=power?[0,0,0]:[0,-105,28]
     }
     return {world:'model',set,camera:{tilt:9,distance:1260},light:{glow:0,whiteGlow:0}}
   }
   video=await openVideo({size:[320,256],fps:24,duration:4,music:{timing:{hits:{kick:[3]}}},
     acts:[isolate(true),{...isolate(false),from:2,travel:{cut:true}}]},tmp)
   const delta=async(t,u)=>{
     const x=Buffer.from(await video.pixels(t)),y=Buffer.from(await video.pixels(u))
     let sum=0
     for(let i=0;i<x.length;i+=4)sum+=Math.abs(x[i]-y[i])
     return sum
   }
   assert.ok(await delta(.02,.5)>10000,'power keyframes change the actual bone surface')
   assert.equal(await delta(2.2,2.7),0,'static pose before the kick')
   assert.ok(await delta(2.7,3.05)>10000,'kick changes only fiber curvature')
   await video.free();video=null
   // Isolate actual GPU rope interpolation. Only a scored impulse is active.
   const ropeSet=structuredClone(physical.shot.set)
   ropeSet.scene=physical.file;ropeSet.count=physical.count
   for(const q of ropeSet.motion.chains){q.target=q.target[0].slice(1);q.contacts=[];q.kick=[0,0,0]}
   ropeSet.motion.fibers[0].physics={...free,impulse:[0,360,0],segments:14}
   video=await openVideo({size:[320,256],fps:30,duration:36,music:{start:3,timing:{hits:{kick:[4,34]}}},
     acts:[{world:'model',set:ropeSet,camera:{tilt:9,distance:1260},light:{glow:0,whiteGlow:0}}]},tmp)
   assert.equal(await delta(.1,.85),0,'rope at rest until score reaches kick')
   assert.ok(await delta(.85,1.28)>10000,'physical displacement in GPU image')
   const stats={}
   const seek=Buffer.from(await video.pixels(31.365,stats))
   assert.equal(stats.fibers.length,1)
   assert.equal(stats.fibers[0].maxPenetration,0)
   await video.pixels(.2)
   assert.ok(seek.equals(await video.pixels(31.365)),'physical seek is pixel-exact')
   await video.free();video=null
   const frames=async shots=>{
     const clip=await multi(shots)
     video=await openVideo(clip.data,tmp)
     const pixels=[]
     for(const time of [2.91,.5,1.08,1.14,1.21,1.37,1.72,2.45,1.21]){
       const stats={}
       const image=Buffer.from(await video.pixels(time,stats))
       const fibers=stats.fibers.map(({act,layer,...f})=>f)
       pixels.push({image,fibers})
     }
     await video.free();video=null
     return pixels
   }
   const whole=await frames([angle])
   assert.ok(!whole[0].image.equals(whole[1].image))
   for(const travel of [{cut:true},{seconds:.5}]){
     const result=await frames([angle,{...second,travel}])
     let error=0
     for(const [i,{image,fibers}] of result.entries()){
       for(const fiber of fibers)assert.deepEqual(fiber,whole[i].fibers[0])
       // Mixing two equal colours can round by one code value in a dissolve.
       const diff=image.reduce((s,v,j)=>s+Math.abs(v-whole[i].image[j]),0)
       assert.ok(diff<=(travel.cut?0:1),'rig sequence frame '+i+' error '+diff)
       error+=diff
     }
     console.log('Rig sequence · 9 GPU frames, exact fiber metrics, cumulative channel error',error,travel)
   }
   closeChip()
 },{timeoutMs:600000})
 console.log('Motion rig OK', {frames:121,maxEndpointError,maxContactError,gpu:!process.env.VISION_RIG_CPU_ONLY})
}finally{
 await video?.free();closeChip()
 fs.rmSync(tmp,{recursive:true,force:true})
}
