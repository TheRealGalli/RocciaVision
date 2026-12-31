import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {particleCatalog} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {profilePath} from '../../engine/profile-path.js'
import {motionPhrase} from '../../engine/motion-phrase.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {openVideo,closeChip} from '../../engine/video.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-cards-')),root=path.join(home,'test')
try{
 fs.mkdirSync(path.join(root,'assets'),{recursive:true})
 const {source,motion}=profilePath({points:[[-26,-24,0],[4,2,3],[22,30,0]],radii:[6,8,2],metal:.73,color:'#d69549'})
 const video={size:[320,400],fps:24,duration:4,hold:0,music:{bpm:80}}
 const shot={source,count:4096,material:'studio',light:{glow:0,whiteGlow:0},effect:'still',camera:'locked',set:{motion,spin:0,dust:0}}
 const build=shots=>compileParticleVideo(home,root,{direction:'manual',video,shots})
 assert.ok(particleCatalog(home,{kind:'material'}).material.studio)
 for(const softbox of [false,null,[],{unknown:0},{strength:-1},{roughness:'p'},{roughness:1.01},{anisotropy:-1},{anisotropy:NaN},{anisotropy:1.01},{grain:1},{grain:'axial'}])
  await assert.rejects(build([{...shot,set:{softbox}}]),/softbox/)
 const {curves}=motionPhrase({duration:1,first:.3,second:.6,axes:{'camera.turn':[-25,12,35]}})
 const test=[{softbox:undefined},{softbox:{strength:0}},{softbox:{}},{softbox:{roughness:.8}}]
 const {data,report}=await build(test.map((config,from)=>{
   const s={...shot,from,travel:{seconds:0},set:{...shot.set,...config}}
   if(from===0){s.material='original';delete s.set.softbox;Object.assign(s.set,{shade:.71,shine:.82,rim:.11,worldLight:1})}
   if(from===3)s.curves=curves
   return s
 }))
 const mats=particleCatalog(home,{kind:'material'}).material
 assert.equal(mats.brushed.set.softbox.grain,'parallel')
 assert.equal(mats.vinyl.set.softbox.grain,'circular')
 const finishes=[{}, {anisotropy:0,grain:'circular'}, {anisotropy:.85}, {anisotropy:.85,grain:'circular'}]
 const grainScene=await build(finishes.map((finish,from)=>({...shot,from,travel:{seconds:0},
  set:{...shot.set,softbox:{strength:1,roughness:.34,...finish}}})))
 assert.equal(grainScene.report.modelBytes,report.modelBytes)
 const single=await build([shot])
 assert.equal(single.report.modelBytes,report.modelBytes)
 // Two small coloured panels at identical screen positions. Alternate
 // their order to verify nearest depth, soft falloff and clearing on seek.
 const panels={depthLight:true,wgsl:`fn w_panels(i:u32,P:u32)->R{
  var o:R;
  if(i>=128u){return o;}
  let nearRed=i<64u;
  let index=i%64u;
  let z=select(0.,select(60.,-60.,tt>1.),nearRed);
  let mag=rlProject(vec3f(0.,0.,z),1500.).z;
  let xy=vec2f(2.*f32(index%8u)-8.,8.-2.*f32(index/8u))/U;
  let j=vec2f(h(i,6u)-.5,.5-h(i,7u))/U;
  o.p=vec3f((xy-j)/mag,z);
  o.h=1.;o.o=.6;o.c=select(vec3f(0.,0.,1.),vec3f(1.,0.,0.),nearRed);
  return o;}`}
 const sample=async(occlusion,check=false,pointShoulder=0)=>{
   const stage=await openVideo({...video,occlusion,worlds:{panels},acts:[{world:'panels',light:{glow:0,whiteGlow:0,pointShoulder}}]},root)
   try{
     const read=async t=>Buffer.from(await stage.pixels(t))
     const img=await read(.5),at=(200*320+160)*4
     const pixel=b=>[...b.subarray(at,at+3)]
     if(check){
       const reverse=await read(1.7)
       assert(pixel(reverse)[2]>90&&pixel(reverse)[0]<6,'blue surface must occlude red')
       assert.deepEqual(await read(.5),img)
     }
     return {img,rgb:pixel(img)}
   }finally{await stage.free()}
 }
 for(const occlusion of [false,null,[],{unknown:1},{depth:0},{strength:-1},{threshold:1.02},{depth:null},{strength:'0.3'}]){
   await assert.rejects(compileParticleVideo(home,root,{video:{...video,occlusion},shots:[shot]}),/occlusion/)
 }
 const configured=await compileParticleVideo(home,root,{video:{...video,occlusion:{depth:4}},shots:[shot]})
 assert.equal(configured.report.depthBytes,320*400*4)
 assert.equal(configured.report.modelBytes,single.report.modelBytes)
 await withHeavyJob('point occlusion',async()=>{
   try{
     const base=await sample(),off=await sample({strength:0}),front=await sample({depth:10},true)
     const fade=await sample({depth:40}),both=await sample({depth:65})
     const soft=await sample({depth:10},true,1)
     assert(soft.rgb[0]>100&&soft.rgb[0]<front.rgb[0]&&soft.rgb[2]<6)
     console.log('Depth and highlight test',base.rgb,front.rgb,fade.rgb,both.rgb,soft.rgb)
     assert.deepEqual(base.img,off.img)
     assert.deepEqual(base.img,both.img)
     assert(base.rgb[0]>90&&base.rgb[2]>90)
     assert(front.rgb[0]>90&&front.rgb[2]<6)
     assert(fade.rgb[2]>front.rgb[2]&&fade.rgb[2]<base.rgb[2])
   }finally{closeChip()}
 })
 await withHeavyJob('area lights',async()=>{
   let v
   try{
    v=await openVideo(data,root)
    const at=async t=>Buffer.from(await v.pixels(t))
    const unlit=await at(.5),off=await at(1.5),lit=await at(2.5),pan=await at(3.1)
    assert.ok(unlit.equals(off),'zero gain must bypass reflection')
    const delta=unlit.reduce((d,x,i)=>d+Math.abs(x-lit[i]),0)
    assert.ok(delta>10000&& !lit.equals(pan))
    assert.ok((await at(3.8)).equals(pan)===false)
    assert.ok((await at(2.5)).equals(lit),'seek must reproduce static lighting')
    await v.free()
    v=null
    v=await openVideo(grainScene.data,root)
    const base=await at(.5),zero=await at(1.5),axial=await at(2.5),disc=await at(3.5)
    assert.ok(base.equals(zero),'zero anisotropy must bypass packing')
    assert.ok(!base.equals(axial)&&!base.equals(disc))
    const grainDelta=axial.reduce((d,x,i)=>d+Math.abs(x-disc[i]),0)
    assert.ok(grainDelta>100,'grain direction must affect highlight shape')
    assert.ok((await at(2.5)).equals(axial),'grain must be seek-stable')
    console.log('studio light', {delta,grainDelta,bytes:report.modelBytes})
   }finally{await v?.free();closeChip()}
 })
}finally{fs.rmSync(home,{recursive:true,force:true})}
