import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-release-')))
Object.assign(process.env,{VISIONS_HOME:home,ROCCIA_AUTO_PREVIEW:'0',ROCCIA_MUSIC_LOCK:path.join(home,'test.lock')})
try{
  const {create,HOME}=await import('../../engine/project.js')
  const {solid}=await import('../../engine/solids/index.js')
  const {writeParticleRows}=await import('../../engine/particle-pack.js')
  assert.equal(HOME,home)
  const p={project:'release',name:'lens'},dir=create(p.project)
  const file='assets/arc.rvp'
  const rows=new Float32Array(120*12)
  for(let i=0;i<120;i++){
    const a=2*Math.PI*i/120
    rows.set([Math.cos(a),Math.sin(a),0,1,1,0,0,1,1,.5,.1,0],i*12)
  }
  writeParticleRows(dir,file,rows,{storage:'exact'})
  const scene={size:[64,48],samples:1,materials:{lens:{transmission:.9,ior:1.55,absorption:[0,1,1]}},objects:[{id:'ball',material:'lens'}]}
  const layer={file,count:16,radius:.05}
  const saved=await solid({op:'save',...p,scene,layer})
  assert.equal(saved.layer.added,16)
  await assert.rejects(solid({op:'preflight',...p,layer}),/new scene source/)
  const check=await solid({op:'preflight',...p,cacheMiB:0})
  assert.equal(check.next.photo.revision,saved.revision)
  assert.equal(check.next.film.cacheMiB,0)
  assert.equal(check.photo.memory.plannedBackend,'cpu')
  assert.deepEqual((await solid({op:'preflight',...p,backend:'gpu'})).next,{})
  await solid({op:'save',...p,example:'orbit'})
  const first=await solid(check.next.photo)
  assert.equal(first.width,64)
  assert.equal(first.backend,'cpu')
  const archive=await solid({op:'inventory',project:p.project})
  assert.equal(archive.counts.alerts,0)
  const again=await solid(archive.scenes[0].exports[0].replay)
  assert.notEqual(first.file,again.file)
  assert.deepEqual(fs.readFileSync(path.join(dir,first.file)),fs.readFileSync(path.join(dir,again.file)))
  console.log('OK · local RVP + glass + pinned export + byte-identical replay')
}finally{fs.rmSync(home,{recursive:true,force:true})}
