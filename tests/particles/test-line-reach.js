import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {particles,inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {compileParticleMotion,writeParticleMotion,motionRows} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {rigKick} from '../../engine/quality.js'

const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const offsets={near:[.23,.09],far:[.12,-.25]}
const reach={near:{offset:offsets.near,amount:'lift',roll:'turn'},far:{offset:offsets.far,amount:'lift'}}
let slip=0,lengthError=0,targetError=0,poses=0
for(const facing of [-1,1]){
 const figure={height:530,facing,at:[-170,-210,77]}
 const walk=compileParticleMotion({kind:'walk',phase:'beat',step:.27,reach,grips:['far','near'],figure})
 const table=Array.from({length:motionRows(walk.length)},()=>[0,0,0,0])
 for(let i=0;i<=1000;i++){
   const lift=Math.min(1,i/600),turn=i*.2,beat=i/200
   writeParticleMotion(table,34,walk,x=>typeof x==='number'?x:({lift,turn,beat})[x])
   const [length,start]=table[NR]
   assert.equal(length,13)
   const transform=(j,q)=>table.slice(start+4*j+1,start+4*j+4).map(r=>r[0]*q[0]+r[1]*q[1]+r[2]*q[2]+r[3])
   for(const [side,id,grip] of [['near',10,12],['far',5,11]]){
     const [[s,e],[,w]]=walk.rest.slice(id-1,id+1)
     const shoulder=transform(id-1,s),elbow=transform(id,e),wrist=transform(id,w)
     const prop=transform(grip,w)
     slip=Math.max(slip,distance(wrist,prop),distance(elbow,transform(id-1,e)))
     lengthError=Math.max(lengthError,Math.abs(distance(shoulder,elbow)-.174*530),Math.abs(distance(elbow,wrist)-.178*530))
     const edge=transform(grip,[w[0]+50,w[1],w[2]])
     const angle=side==='near'?turn*Math.PI/180:0
     assert.ok(distance(edge,[prop[0]+50*Math.cos(angle),prop[1]+50*Math.sin(angle),prop[2]])<1e-8)
     if(lift===1)targetError=Math.max(targetError,distance(wrist,[shoulder[0]+facing*530*offsets[side][0],shoulder[1]+530*offsets[side][1],shoulder[2]]))
   }
   poses++
 }
}
assert.ok(Math.max(slip,lengthError,targetError)<1e-8)

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-reach-'))
try{
 const base=path.join(home,'study')
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const source={figure:{height:510},held:{
   far:[{points:[[0,0],[10,40]],repeat:{count:80,step:[1,0,0]}}],
   near:[{ellipse:{center:[0,28],radii:[25,28]}},{points:[[0,0],[0,40]]}]}}
 const motion={kind:'walk',phase:'beat',reach:{near:{offset:[.31,0],amount:'smooth(.3,.7,p)',roll:'30*kick'}}}
 const video={duration:3,size:[256,320],music:{timing:{hits:{kick:[1]}}}}
 const input={source,set:{motion},count:16384},saved=structuredClone(input)
 assert.equal(rigKick(motion),true)
 for(const storage of ['exact','compact']){
   const {file,shot,partsByName}=await particles(home,base,{...input,storage,name:storage})
   assert.equal(partsByName.nearGrip,12)
   assert.equal(partsByName.farGrip,11)
   assert.equal(inspectPack(base,file).totalParts,13)
   assert.deepEqual(input,saved)
   const compile=shot=>compileParticleVideo(home,base,{direction:'cinema',video,shots:[shot]})
   const a=await compile(input),b=await compile(shot)
   assert.deepEqual(a.data.acts[0].set.motion,b.data.acts[0].set.motion)
   await assert.rejects(compile({...shot,count:100}),/increase count/)
   shot.set.motion.grips=['near']
   await assert.rejects(compile(shot),/grips differ/)
 }
 for(const offset of [[.45,0],[0,0],[-.2,0],[0,1,0]])assert.throws(()=>compileParticleMotion({kind:'walk',figure:{},reach:{near:{offset}}}),/reach/)
 await assert.rejects(particles(home,base,{source:{figure:{},held:{near:[{part:3,points:[[0,0],[5,5]]}]}}}),/part/)
 // A camera cut during a reach must not restart p or t in a formula.
 const gesture=extra=>({...input,count:4096,set:{motion:{...motion,reach:{
   near:{offset:[.31,0],amount:'smooth(.3,.7,p)',roll:'60*t+30*kick'}
 },...extra}}})
 const split=(a,b=a,travel={cut:true})=>[a,{...b,from:1.5,camera:'locked',motion:{turn:15},travel}]
 const direct=shots=>compileParticleVideo(home,base,{direction:'cinema',video,shots})
 const a=gesture({}),b=gesture({clock:'sequence'})
 const joined=await direct(split(a,b))
 const custom=gesture({phase:'4*p',clock:'sequence'})
 const local=gesture({phase:'4*p'})
 const reset=gesture({clock:'shot'})
 for(const g of [local,reset]){
   const {data}=await direct(split(g,g,{}))
   const plan=await openVideo(data,base,{plan:true})
   assert.equal(plan.acts[1].layers[0].sequence,undefined)
 }
 assert.throws(()=>compileParticleMotion({kind:'walk',figure:{},clock:'oops'}),/clock/)
 if(!process.env.VISION_RIG_CPU_ONLY)await withHeavyJob('walk continuity',async()=>{
   const times=[1.5,1.4,1.51,1.25,2.4,.74,1.499999,1.69,2.99]
   async function poses({data},blend=false){
     const stage=await openVideo(data,base)
     try{
       let pairs=0
       const list=times.map(t=>{
         const rows=stage.sheet(t)
         const read=k=>{
           const [length,start]=rows[NR+k]
           assert.equal(length,13)
           return rows.slice(start,start+4*length)
         }
         const pose=read(0)
         if(rows[NR+3][0]){
           pairs++
           assert.deepEqual(pose,read(3),'incoming and outgoing pose differ at '+t)
         }
         return pose
       })
       if(blend)assert.ok(pairs>0)
       return list
     }finally{await stage.free()}
   }
   try{
     assert.deepEqual(await poses(joined),await poses(await direct([a])))
     const travel=await direct(split(custom,custom,{seconds:.6}))
     assert.deepEqual(await poses(travel,true),await poses(await direct([custom])))
     // A stationary figure enters late. A cue retimes p inside its own
     // interval while t keeps counting seconds from the entrance.
     const hold=gesture({phase:0,clock:'sequence',reach:{near:{offset:[.31,0],roll:'180*p+30*t'}}})
     const delayed=await direct([a,{...hold,from:.5,cue:{at:.5,prefer:'kick'},travel:{cut:true}},
       {...hold,from:2,travel:{cut:true}}])
     assert.deepEqual(delayed.report.timeline.map(t=>t.rigs[0].first),[0,1,1])
     const stage=await openVideo(delayed.data,base)
     try{
       for(const [t,degrees] of [[2.5,204],[1,69],[.5,0]]){
         const rows=stage.sheet(t),start=rows[NR][1]+12*4,angle=degrees*Math.PI/180
         assert.ok(Math.abs(rows[start+1][0]-Math.cos(angle))<1e-10)
         assert.ok(Math.abs(rows[start+2][0]-Math.sin(angle))<1e-10)
       }
     }finally{await stage.free()}
   }finally{closeChip()}
 })
 console.log('Hand contact OK', {poses,slip,lengthError,targetError})
}finally{fs.rmSync(home,{recursive:true,force:true})}
