import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {particles,particleCatalog,inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openVideo,closeChip} from '../../engine/video.js'

// Synthetic controls only. No audio files, external models or private assets.
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-strata-'))
const base=path.join(home,'material')
fs.mkdirSync(path.join(base,'assets'),{recursive:true})
let stage
try{
  const catalog=particleCatalog(home,{kind:'effect',query:'strata'})
  const recipe=catalog.effect.strata.set
  assert.equal(recipe.strata,1)
  assert.equal(recipe.waveTrack,0)
  assert.equal(recipe.innerTrack,1)
  assert.equal(recipe.trailTrack,3)
  const source={grid:32,parametric:[0,1].map(part=>({
    part,position:[part?'u*.95+.05':'u*.95-1','1.6*v-.8','.24*sin(4*u)*sin(3*v)'],
    color:part?'#fed78a':'#5cbceb'
  }))}
  const model=await particles(home,base,{name:'panels',source,count:8192,camera:'locked',effect:'strata'})
  assert.equal(inspectPack(base,model.file).totalParts,2)
  assert.equal(model.act.set.trailShare,recipe.trailShare)
  const song={timing:{hits:{kick:[1]},signals:{
    bass:{fps:2,values:[0,0,1,1,1,0,0,0]},
    effects:{fps:2,values:[0,0,1,1,1,0,0,0]}
  }}}
  const camera={turn:0,tilt:9,distance:1800}
  const set=model.act.set
  const {data,report}=await compileParticleVideo(home,base,{
    video:{duration:3,music:song,size:[256,256]},
    shots:[{source:model.file,effect:'strata',camera:'locked',
      curves:[{target:'set.release',keys:[[0,0],[.45,.8],[1,0]]}],
      bindings:[{target:'set.curl',signal:'bass',amp:.15}],
      layers:[{source:model.file,share:.2,set:{strata:1,wave:.7,lastPart:0}}]}]
  })
  assert.match(data.acts[0].world[0].set.release,/smooth/)
  assert.match(data.acts[0].world[0].set.curl,/bass/)
  assert.deepEqual(report.timeline[0].worlds,['model','model'])
  assert.equal(report.modelBytes,16+8192*48)
  // Keep the rotational pose fixed, so the comparisons below measure only
  // material deformation. All sampled states use the same source buffer.
  const cases=[
    {}, // 0, no input
    {innerShare:1,trailShare:0}, // 1, bass
    {innerShare:0,trailShare:0}, // 2, kick
    {innerShare:0,trailShare:1}, // 3, effects
    {release:.9,wave:0}, // 4
    {release:.9,wave:0,firstPart:2}, // 5, exclude every part
    {release:.9,wave:0,firstPart:1,lastPart:1}, // 6, right only
    {release:.9,wave:0,curl:0}, // 7, no tangent
    {release:.9,wave:0,inner:0,surface:0,trail:0}, // 8, gains off
    {release:.9,wave:0,strata:0}, // 9, legacy
    {innerShare:0,trailShare:1,lag:0}, // 10, effects without delay
    {}, // 11, restored after sound
    {innerShare:0,trailShare:0,wavePath:{points:[[-450,0,0],[450,0,0]]}}, // 12
    {innerShare:0,trailShare:0,wavePath:{points:[[-450,0,0],[450,0,0]],origin:1}} // 13
  ]
  // Every panel point projects onto the end of this guide. A fixed end
  // cancels there, a free end doubles and exp(-ln 2) halves the response.
  for(const [reflection,attenuation,wave] of [[-1,0,.4],[1,0,.2],[0,0,.4],[0,Math.LN2,.8]])
    cases.push({strata:0,wave,wavePath:{points:[[0,0,-1200],[0,0,-300]],reflection,attenuation}})
  const signals={}
  for(const [name,index] of [['bass',1],['effects',3]]){
    const values=Array(48).fill(0)
    values[4*index+1]=1
    if(name==='effects')values[41]=1
    signals[name]={fps:4,values}
  }
  stage=await openVideo({size:[256,256],duration:18,music:{timing:{hits:{kick:[2.2,12.2,13.2,14.2,15.2,16.2,17.2]},signals}},
    acts:cases.map((extra,from)=>({from,world:'model',camera,light:{glow:0,whiteGlow:0},travel:{cut:true},
      set:{...set,waveSpeed:3600,...extra}}))},base)
  const frame=async t=>Buffer.from(await stage.pixels(t))
  const diff=(a,b)=>a.reduce((s,x,i)=>s+Math.abs(x-b[i]),0)
  const rest=await frame(.2)
  const samples=[]
  for(const i of [1,2,3,4,6,7,10]){
    samples[i]=await frame(i+.46)
    assert(diff(rest,samples[i])>30000,'expected motion in case '+i)
  }
  assert(diff(samples[4],samples[6])>30000,'part mask')
  assert(diff(samples[4],samples[7])>30000,'tangent sweep')
  assert(diff(samples[3],samples[10])>30000,'delayed outer track')
  for(const i of [5,8,9,11])assert(rest.equals(await frame(i+.46)),'restoration in case '+i)
  const right=await frame(12.38),left=await frame(13.38)
  assert(diff(right,left)>30000,'origin changes direction')
  assert(right.equals(await frame(12.38)),'routed seek')
  const fixed=await frame(14.5),free=await frame(15.5),direct=await frame(16.5),damped=await frame(17.5)
  console.log('Boundary checks',diff(fixed,rest),diff(free,direct),diff(damped,direct),diff(direct,rest))
  assert(diff(direct,rest)>30000,'signal reaches boundary')
  assert(diff(fixed,rest)<1000,'fixed end')
  assert(diff(free,direct)<1000,'free end')
  assert(diff(damped,direct)<1000,'attenuation')
  assert(samples[3].equals(await frame(3.46)),'same sample after arbitrary seek')
  assert(rest.equals(await frame(.2)),'rewind')
  console.log('Strata OK · RVP, score, 3 tracks, lag, curl, release, masks, gains and seek')
}finally{
  await stage?.free()
  closeChip()
  fs.rmSync(home,{recursive:true,force:true})
}
