import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'

// Use the real store and encoder, but never a personal project or the live monitor.
const root=fs.mkdtempSync(fileURLToPath(new URL('./resume-',import.meta.url)))
const previous={VISIONS_HOME:process.env.VISIONS_HOME,ROCCIA_AUTO_PREVIEW:process.env.ROCCIA_AUTO_PREVIEW}
process.env.VISIONS_HOME=path.join(root,'projects')
process.env.ROCCIA_AUTO_PREVIEW='0'
try{
  const {create,HOME}=await import('../../engine/project.js')
  assert.equal(HOME,process.env.VISIONS_HOME)
  const {runSolidJob,solid}=await import('../../engine/solids/index.js')
  const {openStore}=await import('../../engine/solids/storage.js')
  const {render}=await import('../../engine/solids/render.js')
  const {validatePhoto}=await import('../../engine/solids/photo.js')
  const {ffmpegPath}=await import('../../engine/shared.js')
  const project='test-resume',name='ball'
  const dir=create(project)
  const store=openStore(project,name)
  const scene={
    size:[48,32],samples:1,fps:8,duration:.5,objects:[{id:'ball'}],
    tracks:[{path:'objects.ball.center',keys:[[0,[-1,0,0]],[.5,[1,0,0]]]}]
  }
  const {revision}=await solid({op:'save',project,name,scene})
  const options={op:'film',revision,backend:'cpu',cacheMiB:1}
  const cache=path.join(dir,'.solids-checkpoints-v1')
  const frames=()=>fs.readdirSync(cache).filter(n=>n.endsWith('.rgba')).length
  const stop=new AbortController()
  let count=0
  await assert.rejects(runSolidJob(project,name,{
    ...options,signal:stop.signal,onProgress(){if(++count===2)stop.abort()}
  }),{name:'AbortError'})
  assert.equal(count,2)
  assert.equal(frames(),2)
  assert.deepEqual(fs.readdirSync(path.join(dir,'out')),[])

  // Different fps, same number of frames. A successful export for this
  // alternate clock must not consume or erase the interrupted job's prefix.
  const source=(await solid({op:'read',project,name,revision})).scene
  const other=await render(source,{...options,name,fps:8.5,grade:validatePhoto()},store)
  assert.equal(other.frames,4)
  assert.equal(other.reused,0)
  assert.equal(frames(),2)
  const resumed=await runSolidJob(project,name,options)
  assert.equal(resumed.backend,'cpu')
  assert.equal(resumed.reused,2)
  assert.equal(resumed.frames,4)
  assert.deepEqual(resumed.checkpoints,{capacity:4,written:2,skipped:0})
  assert.equal(resumed.warnings,undefined)
  assert.equal(frames(),0)
  const pixels=result=>execFileSync(ffmpegPath(),['-v','error','-threads','1','-i',
    path.join(dir,result.file),'-filter_threads','1','-f','rawvideo','-pix_fmt','rgb24','-'])
  const decoded=pixels(resumed)
  const bytes=48*32*3
  assert.equal(decoded.length,4*bytes)
  assert.notDeepEqual(decoded.subarray(0,bytes),decoded.subarray(3*bytes))
  const clean=await runSolidJob(project,name,{...options,cacheMiB:0})
  assert.equal(clean.reused,0)
  assert.equal(clean.checkpoints,undefined)
  assert.deepEqual(decoded,pixels(clean))
  assert.equal(resumed.review.endpoints.frames,4)
  assert.deepEqual(resumed.review.endpoints,clean.review.endpoints)

  // Internal fractional budget forces a one-frame capacity on this tiny
  // fixture. The public controller accepts whole MiB only.
  const tiny=await render(source,{...options,name,cacheMiB:48*32*4/1048576},store)
  assert.deepEqual(tiny.checkpoints,{capacity:1,written:1,skipped:3})
  assert.equal(tiny.warnings,undefined)
  assert.equal(frames(),0)
  fs.renameSync(cache,cache+'-old')
  fs.mkdirSync(cache)
  fs.writeFileSync(path.join(cache,'keep'),'foreign')
  const unowned=await runSolidJob(project,name,options)
  assert.deepEqual(unowned.checkpoints,{capacity:4,written:0,skipped:4})
  assert.deepEqual(unowned.warnings,['checkpoint write skipped'])
  assert.deepEqual(fs.readdirSync(cache),['keep'])
  const cut={...scene,fps:25,duration:.58}
  const out=await solid({op:'save',project,name:'cut',scene:cut})
  const half=await runSolidJob(project,'cut',{...options,revision:out.revision,cacheMiB:0})
  assert.equal(half.frames,15)
  assert.equal(half.review.endpoints.frames,15)
  assert.equal(pixels(half).length,15*bytes)
  console.log('Decoded 15 frames at 25 fps from 0.58s')
  console.log('solids resume OK · 2/4 reused · decoded frames match a clean CPU film')
} finally {
  for(const [k,v] of Object.entries(previous)){
    if(v===undefined)delete process.env[k]
    else process.env[k]=v
  }
  fs.rmSync(root,{recursive:true,force:true})
}
