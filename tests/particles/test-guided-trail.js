// CPU only. Exercise the public example through the compact MCP profile.
// The generated stations stay in the server until it writes the recipe.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {session} from '../bench/bench-ai-client.js'
import {recipe,ride,track} from '../../examples/guided-trail.js'
import {envOf} from '../../engine/video.js'
import model from '../../engine/core/worlds/model.js'

await session('ai',async({call,home})=>{
 const args=structuredClone(recipe)
 delete args.video.duration
 delete args.shots[0].set.posePath
 await call('vision_run',{tool:'project',args:{name:args.project}})
 const route=await call('vision_run',{tool:'particle_catalog',args:{slopeRide:ride},
   pick:['/clipDuration','/peakSpeed']})
 assert.ok(route.ref)
 assert.deepEqual(route.values,{'/clipDuration':3.125,'/peakSpeed':track.peakSpeed})
 const video=await call('vision_run',{tool:'particle_video',args,edits:[
   {path:'/shots/0/set/posePath',from:route.ref,at:'/posePath'},
   {path:'/video/duration',from:route.ref,at:'/clipDuration'}
 ],path:'/timeline/0/posePaths'})
 assert.deepEqual(video.value,[{layer:0,stations:48,first:0,last:.8,span:.2,end:1,radius:20}])
 assert.doesNotMatch(JSON.stringify([route,args,video]),/"points":/)

 const base=join(home,args.project)
 const saved=JSON.parse(readFileSync(join(base,args.name+'.json'),'utf8'))
 assert.equal(saved.duration,track.clipDuration)
 const {set}=saved.acts[0]
 assert.deepEqual(set.posePath,track.posePath)
 assert.equal(set.morph,'p')
 const packed=await model.data({set,build:envOf(base).build})
 const n=packed[0]
 assert.equal(n,16384)
 assert.equal(packed[1],-2)
 // Two matched poses of 12 floats per point, then one arrival per point.
 const arrivals=packed.subarray(4+24*n,4+25*n)
 assert.equal(arrivals.length,n)
 let active=0
 const phases=new Set()
 for(const [i,t] of arrivals.entries()){
   if(t===2)continue
   assert.ok(t>=0 && t<=Math.fround(1-set.posePath.span))
   phases.add(Math.min(3,Math.floor(t/.2)))
   const j=4+12*i,k=j+12*n
   assert.equal(packed[j],packed[k])
   assert.equal(packed[j+2],packed[k+2])
   assert.ok(Math.abs((packed[j+1]-packed[k+1])*ride.posePath.metresPerUnit-.12)<1e-6)
   active++
 }
 assert.equal(phases.size,4)
 assert.equal(active,1675)
 console.log('Guided trail OK · compact MCP, 48 local stations, '+active+'/'+n+' points inside the groove')
})
