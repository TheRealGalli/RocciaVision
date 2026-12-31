import assert from 'node:assert/strict'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openVideo,closeChip} from '../../engine/video.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rv-sigillo-'))
const video={size:[256,320],fps:30,duration:12,music:{timing:{hits:{kick:[1,3,5,7,9]}}}}
const source={parametric:[{position:['cos(u*tau)*300','v*700','sin(u*tau)*300']}]}
const shots=[{source,count:4096},{from:3,environment:'menger'},{from:9,source}]
const compile=s=>compileParticleVideo(root,root,{video,direction:'sigillo',shots:s})
try{
 const before=structuredClone(shots)
 const {data,report}=await compile(shots)
 assert.deepEqual(before,shots)
 assert.equal(report.continuity.geometrySeconds,6)
 assert.equal(report.continuity.transitions.length,2)
 assert.equal(data.acts[2].world[0].set.count,4096)
 assert.ok(data.acts.every(a=>a.marks.shape==='letters'))
 assert.ok(data.acts.slice(1).every(a=>a.travel.seconds>0))
 for(const wrong of [{mark:'pixel'},{count:555},{travel:{cut:true}},{travel:{seconds:0}}]){
   await assert.rejects(compile([...shots.slice(0,2),{...shots[2],...wrong}]),/sigillo:/)
 }
 const stage=await openVideo(data,root)
 try{
 const first=Buffer.from(await stage.pixels(2.4))
 assert.notDeepEqual(first,Buffer.from(await stage.pixels(3.2)))
 assert.deepEqual(first,Buffer.from(await stage.pixels(2.4)))
 }finally{await stage.free();closeChip()}
 console.log('Sigillo GPU, samples, marks, timing and travel OK')
}finally{fs.rmSync(root,{recursive:true,force:true})}
