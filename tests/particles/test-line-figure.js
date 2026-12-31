import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {particles,inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {lineFigure,walkBones,figureParts} from '../../engine/core/line-figure.js'
import {compileParticleMotion,writeParticleMotion,motionRows} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'

let slip=0,stretch=0,landing=0
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
for(const facing of [1,-1])for(const step of [.05,.24,.27]){
 const figure=lineFigure({facing,height:520,at:[-135,-245,60]})
 const rig=compileParticleMotion({kind:'walk',step,figure})
 const rows=Array.from({length:motionRows(rig.length)},()=>[0,0,0,0])
 for(let tick=-240;tick<=480;tick++){
   const phase=tick/120
   const pose=walkBones(figure,phase,step)
   writeParticleMotion(rows,34,rig,value=>value==='beat'?phase:value)
   const [length,start]=rows[NR]
   assert.equal(length,figureParts.length)
   for(const [i,[a,b]] of pose.entries()){
     const [c,d]=rig.rest[i]
     stretch=Math.max(stretch,Math.abs(distance(a,b)-distance(c,d)))
     const m=rows.slice(start+4*i+1,start+4*i+4)
     const apply=q=>m.map(r=>q[0]*r[0]+q[1]*r[1]+q[2]*r[2]+r[3])
     assert.ok(distance(a,apply(c))<1e-8&&distance(b,apply(d))<1e-8)
   }
   for(const side of [0,1]){
     const cycle=2*Math.floor((phase-side)/2)+side,id=side?8:3
     if(phase-cycle<=1.14){
       const planted=walkBones(figure,cycle,step)[id]
       for(let j=0;j<2;j++)slip=Math.max(slip,distance(planted[j],pose[id][j]))
     }
     const [a,b]=pose[id],cos=(b[0]-a[0])*facing/(.095*figure.height),sin=(b[1]-a[1])/(.095*figure.height)
     for(const x of [-.022,.097])landing=Math.max(landing,figure.at[1]-a[1]-figure.height*(x*sin-.038*cos))
   }
 }
}
assert.ok(slip<1e-8&&stretch<1e-8&&landing<1e-8)
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-walk-'))
try{
 const base=path.join(home,'study')
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const source={figure:{height:540,at:[-260,-270,0]}}
 const recipe={source,set:{motion:{kind:'walk',phase:'beat'}},count:4096}
 const original=structuredClone(recipe)
 const video={size:[256,320],duration:2,music:{bpm:120}}
 const join=async phase=>{
   const shot={...recipe,set:{motion:{kind:'walk',phase}}}
   const {data}=await compileParticleVideo(home,base,{direction:'cinema',video,shots:[shot,{...shot,from:1,camera:'locked',motion:{turn:15}}]})
   return data.acts[1].travel
 }
 const travel=await join('beat')
 for(const k of ['spread','swirl','flow','threads'])assert.equal(travel[k],0)
 assert.ok((await join('4*p')).spread>0)
 for(const storage of ['exact','compact']){
   const {file,shot,partsByName}=await particles(home,base,{...recipe,name:storage,storage})
   assert.equal(inspectPack(base,file).totalParts,11)
   assert.equal(partsByName.nearFoot,8)
   const {data,report}=await compileParticleVideo(home,base,{direction:'cinema',video,shots:[recipe,{...shot,from:1,travel:{cut:true}}]})
   assert.equal(data.acts[1].set.motion.phase,'beat')
   assert.ok(!report.warnings.some(w=>w.includes('No kick')))
   shot.set.motion.figure.height+=20
   await assert.rejects(compileParticleVideo(home,base,{video,shots:[shot]}),/rest figure/)
 }
 assert.deepEqual(recipe,original)
 for(const bad of [{height:10},{at:[1,2]},{facing:0},{width:0},{color:'red'},{typo:1}])
   assert.throws(()=>lineFigure(bad),/figure/)
 assert.throws(()=>compileParticleMotion({kind:'walk',figure:{},step:.4}),/step/)
 console.log('Walk OK · 4326 poses, both directions, 3 strides, prefixes, articulated camera cuts and RVP', {slip,stretch,landing})
}finally{fs.rmSync(home,{recursive:true,force:true})}
