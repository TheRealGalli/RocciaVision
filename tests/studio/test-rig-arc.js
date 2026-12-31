import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {writeGlb} from '../../engine/glb.js'
import {importParticles} from '../../engine/particle-import.js'
import {inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {readParticles} from '../../engine/particle-pack.js'
import {envOf} from '../../engine/video.js'
import {rigPair} from '../../engine/rig-pair.js'
import {skinKey} from '../../engine/core/model-window.js'
import model from '../../engine/core/worlds/model.js'

// A rigid linkage and its child weight travel through 180 degrees about a
// fixed pin. The offset along Z makes this a volume with front and rear faces.
function box(name,material,origin,extent){
  const pos=[],nor=[],tri=[]
  for(let k=0;k<3;k++)for(const sign of [-1,1]){
    const a=pos.length/3
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const p=[0,0,0],n=[0,0,0]
      p[k]=n[k]=sign;p[(k+1)%3]=u*sign;p[(k+2)%3]=v
      pos.push(...p.map((x,i)=>origin[i]+extent[i]*x));nor.push(...n)
    }
    tri.push(a,a+1,a+2,a,a+2,a+3)
  }
  const uv=new Float32Array(pos.length/3*2),col=Float32Array.from(pos,(_,i)=>.85+.05*(i%3))
  return {name,prims:[{pos:new Float32Array(pos),nor:new Float32Array(nor),tri,material,uv,col}]}
}
export async function linkage(base,count){
  const file=path.join(base,'hinge.glb')
  const r={times:[0,1,2],values:[[0,0,0,1],[0,0,1,0],[0,0,0,1]]}
  const data=writeGlb({
    nodes:[{parent:-1,mesh:0},{parent:0,mesh:1,move:{r}},{parent:1,mesh:2,t:[1.7,0,0]}],
    materials:[{name:'pin',color:[.14,.42,.86,1]},{name:'arm',color:[1,.62,.18,1]},
      {name:'tip',color:[.9,.12,.02,1]}],
    meshes:[box('pin',0,[0,0,0],[.17,.17,.23]),box('arm',1,[.86,0,0],[.72,.085,.09]),
      box('tip',2,[0,0,0],[.18,.21,.17])]
  })
  fs.mkdirSync(path.join(base,'assets'))
  fs.writeFileSync(file,data)
  const {source}=await importParticles(base,file,{count})
  const opts={name:'turn',source,from:0,to:1,count}
  const pair=await rigPair(base,opts)
  assert.deepEqual(fs.readFileSync(file),data)
  return {opts,pair}
}

async function verify(base){
  const {opts,pair}=await linkage(base,8241)
  const read=f=>readParticles(path.join(base,f))
  const {shot}=pair,a=read(shot.source),b=read(shot.target)
  const moving=[]
  for(let i=0;i<a.length;i+=12)if(a[i+11]>0)moving.push(i)
  const extent=f=>Math.max(...moving.map(f))-Math.min(...moving.map(f))
  const before=extent(i=>a[i]),straight=extent(i=>(a[i]+b[i])*.5)
  console.log('moving samples',moving.length,'rest X span',before,'linear midpoint X span',straight)
  assert(before>300 && straight<.001)
  assert(shot.set.midPose,'rig_pair should preserve the arc')
  const m=read(shot.set.midPose)
  assert.equal(pair.files.length,3)
  assert.ok(pair.bytes<144*(opts.count+1))
  const raw=await rigPair(base,{...opts,name:'raw',storage:'raw'})
  assert.equal(raw.bytes,144*(opts.count+1))
  for(let i=0;i<3;i++)assert.deepEqual(read(raw.files[i].file),read(pair.files[i].file))
  console.log('Lossless hinge',opts.count,'points, bytes',raw.bytes,'->',pair.bytes)
  assert.equal(inspectPack(base,shot.set.midPose).totalParts,3)
  assert(pair.midpoint.maxDeviation>400)
  const err=extent(i=>m[i+1])-before
  assert(Math.abs(err)<.001)
  for(const i of moving){
    const x=(a[i]+b[i])*.5,y=(a[i+1]+b[i+1])*.5
    assert(Math.abs(m[i]-(x-a[i+1]+y))<.001)
    assert(Math.abs(m[i+1]-(y+a[i]-x))<.001)
    assert.equal(m[i+2],a[i+2])
    assert(Math.abs(m[i+4]+a[i+5])<1e-6)
    assert(Math.abs(m[i+5]-a[i+4])<1e-6)
  }
  const {data,report}=await compileParticleVideo(base,base,{video:{duration:2,size:[320,320]},shots:[shot]})
  const set=data.acts[0].set
  assert.equal(report.modelBytes,96*opts.count+16)
  assert.notEqual(skinKey(set),skinKey({...set,midPose:undefined}))
  const build={cloud:({scene},n)=>readParticles(path.join(base,scene),n)}
  const packed=await model.data({set,build})
  const direct=envOf(base).build
  const same=(a,b)=>a.length===b.length&&Buffer.from(a.buffer).equals(Buffer.from(b.buffer))
  assert(same(await model.data({set,build:direct}),packed))
  const rawSet={...set,...raw.shot.set,scene:raw.shot.source,target:raw.shot.target}
  assert(same(await model.data({set:rawSet,build:direct}),packed))
  for(const partial of [{...set,count:257},{...set,midPose:undefined,face:{}},
    {...set,paired:false,midPose:undefined}]){
    assert(same(await model.data({set:partial,build:direct}),await model.data({set:partial,build})))
  }
  // The final, short block also participates in the semantic checks.
  const mismatch={...direct,readPack(scene,n,sink){
    direct.readPack(scene,n,scene!==set.midPose?sink:(rows,offset)=>{
      if(offset===8192)rows[8]=.123
      sink(rows,offset)
    })
  }}
  await assert.rejects(model.data({set,build:mismatch}),/material/)
  assert.equal(packed.byteLength,report.modelBytes)
  assert.equal(packed[2],-1)
  for(const i of moving){
    const j=4+a.length+i
    assert.deepEqual(packed.subarray(j+8,j+11),m.subarray(i,i+3))
    assert.deepEqual([packed[j+3],packed[j+7],packed[j+11]],Array.from(m.subarray(i+4,i+7)))
  }
  await assert.rejects(model.data({set:{...set,paired:false},build}),/midPose/)
  await assert.rejects(model.data({set,build:{cloud:({scene})=>scene===set.midPose?m.subarray(12):read(scene)}}),/counts/)
  const bad=m.slice();bad[11]=99
  await assert.rejects(model.data({set,build:{cloud:({scene})=>scene===set.midPose?bad:read(scene)}}),/part IDs/)
  bad[11]=m[11];bad[8]=.123
  await assert.rejects(model.data({set,build:{cloud:({scene})=>scene===set.midPose?bad:read(scene)}}),/material/)
  const legacy=await rigPair(base,{...opts,name:'legacy',path:'linear'})
  assert.equal(legacy.files.length,2)
  assert.equal(legacy.shot.set.midPose,undefined)
  await assert.rejects(rigPair(base,{...opts,name:'bad',path:'x'}),/path/)
  fs.writeFileSync(path.join(base,'assets/reserved-mid.rvp'),'keep')
  await assert.rejects(rigPair(base,{...opts,name:'reserved'}),/already exists/)
  assert.equal(fs.readFileSync(path.join(base,'assets/reserved-mid.rvp'),'utf8'),'keep')
  assert(!fs.existsSync(path.join(base,'assets/reserved-a.rvp')))
  console.log('OK hinged GLB, inherited turn, material, normals, shared GPU budget and legacy pair')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'rv-arc-'))
  try{await verify(base)}finally{fs.rmSync(base,{recursive:true,force:true})}
}
