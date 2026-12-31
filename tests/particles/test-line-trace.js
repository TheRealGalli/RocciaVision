import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {particles,particleCatalog} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {prepareTrace} from '../../engine/line-trace.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {withHeavyJob} from '../../engine/heavy.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-curve-'))
const root=path.join(home,'study')
try{
 fs.mkdirSync(path.join(root,'assets'),{recursive:true})
 const shape={formula:'sin(tau*8*u)*sin(pi*u)^2',samples:1025}
 const recipe=trace=>({source:{trace},count:16384})
 const before=structuredClone(shape)
 const plan=prepareTrace(recipe(shape))
 assert.deepEqual(shape,before)
 const lines=plan.source.strokes.filter(l=>l.part===1)
 assert.equal(lines.length,3)
 for(let i=1;i<lines.length;i++)assert.deepEqual(lines[i-1].points.at(-1),lines[i].points[0])
 for(const {points} of lines)for(const [x,y] of points){
   const u=(x+360)/720
   assert.ok(Math.abs(y-145*Math.sin(16*Math.PI*u)*Math.sin(Math.PI*u)**2)<1e-8)
 }
 const video={duration:3,size:[320,400],fps:24,hold:0,music:{start:1,bpm:120,
   timing:{signals:{bass:{fps:2,values:[0,0,.2,.6,1,0,.4,.6,.3]}}}}}
 const compile=shots=>compileParticleVideo(home,root,{direction:'cinema',video,shots})
 const measured=recipe({signal:'bass',from:.25,duration:1.75,amplitude:100,span:700})
 const {data}=await compile([measured,{...measured,from:1.5,travel:{cut:true}}])
 const {scene}=data.acts[0].set
 const points=scene.strokes.at(-1).points
 assert.equal(points.length,5)
 for(const [i,y] of [40,60,100,0,40].entries())assert.ok(Math.abs(points[i][1]-y)<1e-8)
 assert.equal(points[1][0],-250)
 assert.deepEqual(data.acts[1].set.pen,data.acts[0].set.pen)
 for(const trace of [{signal:'missing',duration:2},{signal:'bass',duration:6},{formula:'1/0'},{formula:'sin(u)',samples:7},{formula:'sin(u)',signal:'bass'},{formula:'x+1'},{formula:'0',bad:true}])
   await assert.rejects(compile([recipe(trace)]))
 for(const storage of ['exact','compact']){
   const p=await particles(home,root,{name:storage,storage,...recipe(shape)})
   assert.deepEqual(p.partsByName,{axes:0,curve:1})
   assert.equal(p.trace.samples,1025)
   assert.equal(p.shot.set.pen.span,720)
   assert.equal((await compile([p.shot])).data.acts[0].set.scene,p.file)
 }
 const orbit=recipe({signal:'bass',from:.25,duration:1.75,amplitude:50,radius:180,at:[24,-17,0]})
 const round=(await compile([orbit])).data
 const circle=round.acts[0].set.scene.strokes[1].points
 assert.ok(circle.length>=193)
 for(const [x,y] of circle)assert.ok(Math.hypot(x-24,y+17)>=179.999)
 assert.deepEqual(round.acts[0].set.pen.center,[24,-17])
 await assert.rejects(compile([recipe({formula:'-1',amplitude:60,radius:50})]),/centre/)
 await assert.rejects(compile([recipe({formula:'0',radius:50,span:300})]),/span/)
 const effects=particleCatalog(home,{kind:'effect'}).effect
 for(const name of ['impactDust','collapse','ignite'])assert.ok(effects[name].set.fracture)
 const combo={source:{strokeLayers:[{name:'tower',strokes:[{points:[[-100,-180,-100],[100,-180,-100],[100,-180,100],[-100,-180,100]],closed:true,
   extrude:{by:[0,360,0],twist:100,scale:.55,sections:16}}]}]},effect:'collapse',layers:[{source:measured.source,set:{count:measured.count}}]}
 const layered=(await compile([combo])).data.acts[0].world
 assert.equal(layered[0].set.breakCell,42)
 assert.deepEqual(layered[1].set.pen,data.acts[0].set.pen)
 if(!process.env.VISION_RIG_CPU_ONLY)await withHeavyJob('trace',async()=>{
   let v
   try{
     v=await openVideo(data,root)
     const last=Buffer.from(await v.pixels(2.5))
     const red=buf=>{let n=0;for(let i=0;i<buf.length;i+=4)if(buf[i]>70&&buf[i]>buf[i+2]*1.4)n++;return n}
     const counts=[red(await v.pixels(.1)),red(await v.pixels(1.125)),red(last)]
     assert.ok(counts[0]===0&&counts[1]>20&&counts[2]>counts[1],JSON.stringify(counts))
     assert.deepEqual(Buffer.from(await v.pixels(2.5)),last)
     for(const t of [.1,.25,.5,1.125,1.5,1.9,2,2.1])assert.ok(Math.abs(v.sheet(t)[43][2]-Math.max(0,Math.min(1,(t-.25)/1.75)))<1e-8)
     await v.free();v=null
     v=await openVideo(round,root)
     const half=Buffer.from(await v.pixels(1.125))
     let L=0,R=0
     for(let i=0;i<half.length;i+=4)if(half[i]>70&&half[i]>half[i+2]*1.4){
       if((i/4)%320<160)L++;else R++
     }
     assert.ok(R>30&&L<3,JSON.stringify({L,R}))
     assert.ok(red(await v.pixels(2.5))>R)
     assert.deepEqual(half,Buffer.from(await v.pixels(1.125)))
     console.log('Trace GPU: highlighted pixels',counts,{L,R})
   }finally{await v?.free();closeChip()}
 })
 console.log('Trace OK · equation, exact signal corners, offset, reuse, layer and cut')
}finally{fs.rmSync(home,{recursive:true,force:true})}
