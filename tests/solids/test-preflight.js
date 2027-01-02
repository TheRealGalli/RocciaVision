import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {normalizeScene} from '../../engine/solids/schema.js'
import {preflight} from '../../engine/solids/preflight.js'

const fixture=extra=>normalizeScene({objects:[{id:'ball'}],...extra})
const guide=readFileSync(new URL('../../guides/solids-preflight.md',import.meta.url),'utf8')
const {scene:input,op,...options}=JSON.parse(guide.split('\n').find(row=>row.startsWith('{"op":"preflight"')))
assert.equal(op,'preflight')
const scene=normalizeScene(input)
const before=JSON.stringify(scene)
const cache=createRequire(import.meta.url).cache
const modules=Object.keys(cache)
const report=await preflight(scene,options)
assert.deepEqual(Object.keys(cache),modules)
assert.equal(report.schema,'roccia.solids.preflight/1')
assert(report.host.parallelism>=1)
assert(report.host.ramMiB>=report.host.availableMiB)
assert.equal(report.webgpu.adapter,'untested')
assert.equal(report.film.frames,62)
assert.equal(report.photo.frames,1)
assert.equal(report.film.primaryRays,1920*1080*8*4*62)
assert(guide.includes(String(report.film.primaryRays).replace(/\B(?=(\d{3})+(?!\d))/g,'.')))
assert.equal(report.film.rawBytes,1920*1080*4*62)
assert.equal(report.film.cache.capacity,8)
assert.equal(report.photo.memory.plannedBackend,'cpu')
assert(report.photo.memory.minimumBytes<report.film.memory.minimumBytes)
assert(report.quality.advice.includes('static-use-one-time-sample'))
assert.equal(JSON.stringify(scene),before)
assert.deepEqual(JSON.parse(JSON.stringify(report)),report)
assert(!JSON.stringify(report).includes(process.cwd()))
const noDisk=await preflight(scene,{projectDir:new URL('absent/volume',import.meta.url),
  shutter:0,temporal:8,cacheMiB:0})
assert.equal(noDisk.settings.effectiveTemporal,1)
assert.equal(noDisk.host.disk,null)
assert.equal(noDisk.film.cache.suggestedMiB,null)
assert(noDisk.photo.warnings.includes('disk-unverified'))
assert(noDisk.quality.advice.includes('shutter-disables-temporal'))
assert.equal(noDisk.film.cache.capacity,0)
const odd=await preflight(fixture({size:[17,4095]}),{backend:'cpu'})
assert(odd.film.blockers.includes('film-needs-even-size'))
assert.deepEqual(odd.film.suggestedSize,[18,4096])
assert.deepEqual(odd.photo.blockers,[])
const huge=await preflight(fixture({size:[4096,4096],duration:300,samples:256,fps:60}),
  {temporal:8,cacheMiB:1})
assert.equal(huge.film.primaryRays,4096*4096*256*8*18000)
assert(Number.isSafeInteger(huge.film.primaryRays))
assert(huge.film.warnings.includes('cache-smaller-than-frame'))
assert.equal(huge.film.cache.capacity,0)
if(huge.host.disk)assert.equal(huge.film.cache.suggestedMiB,0)
const local=await preflight(scene,{projectDir:new URL('.',import.meta.url),cacheMiB:64})
if(local.host.disk){
  assert.equal(local.host.disk.location,'project')
  const block=local.host.disk.blockBytes
  assert.equal(local.film.cache.allocatedBytes,8*Math.ceil(1920*1080*4/block)*block)
  assert(local.film.cache.suggestedMiB>=0&&local.film.cache.suggestedMiB<=64)
}
const bad=fixture({fps:2,duration:1,tracks:[{path:'camera.eye',keys:[[0,[0,0,1]],[1,[0,0,-7]]]}]})
const moving=await preflight(bad,{backend:'cpu',temporal:2,shutter:1,seconds:.5})
assert.equal(moving.quality.steps,2)
assert.deepEqual(moving.photo.blockers,[])
assert(moving.film.blockers.includes('invalid-pose'))
assert.match(moving.film.poseError,/0\.125s/)
const still=await preflight(bad,{backend:'cpu',seconds:.125})
assert(still.photo.blockers.includes('invalid-pose'))
assert.deepEqual(still.film.blockers,[])
const thin=fixture({size:[240,240],camera:{eye:[0,0,120],fov:90},
  objects:[{id:'wire',shape:'box',size:[.125,120,.001],center:[80,0,0]}]})
const {quality}=await preflight(thin,{temporal:8})
assert.equal(quality.sampling.atRisk,1)
assert.equal(quality.detail.testSamples,8)
const {x,width,height}=quality.detail.region
assert(x<=200&&x+width>=200)
assert(width*height*8*(4+8)<=294912)
const env=process.env.VISIONS_GPU
try{
  process.env.VISIONS_GPU='0'
  const manual=await preflight(scene,{backend:'gpu'})
  assert(manual.webgpu.disabled)
  assert(manual.photo.blockers.includes('webgpu-disabled'))
  const auto=await preflight(scene)
  assert.equal(auto.film.memory.plannedBackend,'cpu')
  assert.deepEqual(auto.film.blockers,[])
} finally {
  if(env===undefined)delete process.env.VISIONS_GPU
  else process.env.VISIONS_GPU=env
}
const glass=fixture({materials:{default:{transmission:.5}}})
assert((await preflight(glass,{backend:'gpu'})).photo.blockers.includes('transmission-requires-cpu'))
assert.equal((await preflight(glass)).film.memory.plannedBackend,'cpu')
for(const options of [{seconds:Infinity},{seconds:3},{backend:'none'},{temporal:1.5},{shutter:2},{cacheMiB:1025}])
  await assert.rejects(preflight(scene,options))
await assert.rejects(preflight(scene,{signal:AbortSignal.abort()}),{name:'AbortError'})
console.log('preflight OK · memory and disk snapshot, film grid, photo pose, WebGPU policy, detail budget')
