import assert from 'node:assert/strict'
import {openVideo,closeChip} from '../../engine/video.js'
import {researchWorlds} from '../../engine/core/worlds/research.js'
import {library} from '../../engine/core/worlds/index.js'

const names=['mandelbulb','cathedral','attractor','superformula','chladni','gyroid']
assert.deepEqual(researchWorlds.map(w=>w.name),names)
for(const world of researchWorlds)assert.equal(library[world.name],world)
// All built-ins can be concatenated when preparing a live performance.
const symbols=new Map()
for(const {name,wgsl} of Object.values(library)){
  for(const [,id] of wgsl.matchAll(/\b(?:fn|struct)\s+(\w+)/g)){
    assert(!symbols.has(id),id+' declared in '+name+' and '+symbols.get(id))
    symbols.set(id,name)
  }
}
const acts=names.map((world,i)=>({world,from:i*2,travel:{cut:true}}))
const video={size:[256,320],duration:acts.length*2,acts}
const dry=await openVideo(video,'.',{plan:true})
assert.deepEqual(dry.worlds,names)
const timing={hits:{kick:acts.flatMap(({from})=>[from+.06,from+.36,from+.66,from+.96])}}
// Compile the six worlds together to catch collisions and verify actual motion
// and kick response independently without an external audio file or score.
const stage=await openVideo({...video,music:{timing}})
const difference=(a,b)=>{
  let sum=0
  for(let i=0;i<a.length;i+=4)
    sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
  return sum*4/(3*a.length)
}
const pixels=async t=>Buffer.from(await stage.pixels(t))
try{
  for(const [index,{world,from}] of acts.entries()){
    const settings=stage.acts[index].layers[0].set
    const t=from+1.12
    const lit=await pixels(t)
    const blank=Buffer.alloc(lit.length)
    const mean=difference(lit,blank)
    assert(mean>1&&mean<215,world+' mean brightness '+mean)
    const moved=difference(lit,await pixels(t+.28))
    assert(moved>1,world+' static')
    settings.kick=0
    const kick=difference(lit,await pixels(t))
    assert(kick>.1,world+' no kick wave')
    settings.kick=1
    settings.voice=1
    const voice=difference(lit,await pixels(t))
    assert(voice>.05,world+' no voice response')
    settings.voice='voice'
    assert(difference(lit,await pixels(t))<.01,world+' changed on seek')
    console.log('✓',world,'mean, motion, kick, voice:',...[mean,moved,kick,voice].map(x=>x.toFixed(2)))
  }
}finally{await stage.free();closeChip()}
