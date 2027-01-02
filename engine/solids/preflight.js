// Local estimates only. No driver loading, project enumeration, subprocesses or test renders.
import os from 'node:os'
import {statfs} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {run as budget} from '../toolkit/budget.js'
import {number} from './schema-values.js'
import {filmFrames} from './frame-count.js'
import {checkCameraSamples,exposureTime} from './camera-check.js'
import {sceneAt} from './motion.js'
import {inspectScene} from './contacts.js'

const MiB=1048576
const root=fileURLToPath(new URL('../../',import.meta.url))
const resolve=createRequire(import.meta.url).resolve

async function volume(projectDir) {
  // projectDir is an internal, trusted store path only. Never return local names.
  const dir=projectDir??(process.env.VISIONS_HOME||path.join(root,'projects'))
  const source=projectDir!==undefined?'project':'projects'
  let stats,location=source
  try {
    stats=await statfs(dir,{bigint:true})
  } catch(error) {
    if(error.code!=='ENOENT'||projectDir!==undefined||process.env.VISIONS_HOME)return null
    location='engine'
    try{stats=await statfs(root,{bigint:true})}catch{return null}
  }
  const {bavail,blocks,bsize}=stats
  if(blocks<=0n||bsize<=0n||bavail<0n)return null
  const blockBytes=Number(bsize)
  const reserveMiB=Math.min(512,Math.ceil(Number(blocks*bsize)/100/MiB))
  return {location,blockBytes,freeMiB:Math.floor(Number(bavail*bsize)/MiB),reserveMiB}
}

function hostInfo(disk) {
  const total=os.totalmem(),cap=process.constrainedMemory?.()
  const limit=cap>0?Math.min(cap,total):total
  const processBytes=process.availableMemory?.()
  const known=Number.isFinite(processBytes)&&processBytes>=0
  return {
    platform:process.platform,arch:process.arch,parallelism:os.availableParallelism(),
    ramMiB:Math.floor(limit/MiB),availableMiB:Math.floor(Math.min(limit,known?processBytes:os.freemem())/MiB),
    memorySource:known?'process.availableMemory':'os.freemem',disk
  }
}

function graphics(scene) {
  let moduleResolved=false
  try { resolve('webgpu'); moduleResolved=true } catch {}
  return {moduleResolved,disabled:process.env.VISIONS_GPU==='0',adapter:'untested',
    transmissionRequiresCPU:Object.values(scene.materials).some(m=>m.transmission>0)}
}

function quality(scene,temporal,shutter) {
  const {steps,sampling,frames}=inspectScene(scene,{steps:scene.tracks.length?3:1})
  const advice=[]
  if(sampling)advice.push(sampling.examples[0].overLimit?'enlarge-detail':'compare-spatial-samples')
  if(frames.some(f=>f.camera.inside>0))advice.push('check-camera-inside')
  if(!shutter&&temporal>1)advice.push('shutter-disables-temporal')
  if(!scene.tracks.length&&shutter&&temporal>1)advice.push('static-use-one-time-sample')
  if(scene.tracks.length&&temporal===1&&shutter)advice.push('compare-temporal-samples')
  if(scene.samples<8&&(scene.camera.aperture>0||scene.lights.some(l=>l.radius>0)))
    advice.push('check-soft-shadows-or-focus')
  const risk=sampling?.examples[0]
  // The detail region from inspect assumes one exposure. Shrink about its
  // centre to preserve the same two-pass native ray budget with motion blur.
  const testSamples=risk?.detail?.testSamples??(scene.samples===256?128:Math.min(256,scene.samples*2))
  const detail={op:'detail',seconds:risk?.detail?.seconds??0,temporal,shutter,testSamples}
  if(risk?.detail){
    const r=risk.detail.region
    const limit=Math.floor(Math.sqrt(294912/((scene.samples+testSamples)*(shutter?temporal:1))))
    const width=Math.min(r.width,limit),height=Math.min(r.height,limit)
    detail.region={x:r.x+Math.floor((r.width-width)/2),y:r.y+Math.floor((r.height-height)/2),width,height}
  }
  return {steps,advice,...(sampling?{sampling}:{}),...(!risk||risk.detail?{detail}:{})}
}

export async function preflight(scene,options={}) {
  const {backend='auto',temporal=1,shutter=.5,cacheMiB=256,seconds=0,projectDir,signal}=options
  signal?.throwIfAborted()
  if(!['auto','cpu','gpu'].includes(backend))throw RangeError('backend must be auto, cpu or gpu')
  number(temporal,1,8,'temporal',true)
  number(shutter,0,1,'shutter')
  number(cacheMiB,0,1024,'cacheMiB',true)
  number(seconds,0,scene.duration,'seconds')
  const host=hostInfo(await volume(projectDir))
  signal?.throwIfAborted()
  const webgpu=graphics(scene)
  const {disabled,moduleResolved,transmissionRequiresCPU}=webgpu
  const cpuOnly=disabled||!moduleResolved||transmissionRequiresCPU
  const {size:[width,height],samples,fps}=scene
  const effectiveTemporal=shutter?temporal:1
  const pixels=width*height,frameBytes=pixels*4
  const common=[]
  if(backend==='gpu'){
    if(transmissionRequiresCPU)common.push('transmission-requires-cpu')
    if(disabled)common.push('webgpu-disabled')
    if(!moduleResolved)common.push('webgpu-unresolved')
  }
  function assess(op) {
    const film=op==='film',frames=film?filmFrames(scene):1
    const blockers=[...common],warnings=[]
    const odd=film&&(width%2||height%2)
    if(odd)blockers.push('film-needs-even-size')
    let poseError
    try {
      if(film)checkCameraSamples(scene,{temporal,shutter,signal})
      else for(let k=0;k<effectiveTemporal;k++)
        sceneAt(scene,exposureTime(seconds,k,effectiveTemporal,shutter,fps,scene.duration))
    } catch(error) {
      signal?.throwIfAborted()
      if(!(error instanceof RangeError))throw error
      blockers.push('invalid-pose')
      poseError=error.message.slice(0,200)
    }
    const job={frames,primaryRays:pixels*samples*effectiveTemporal*frames,
      ...(film?{duration:frames/fps}:{seconds}),blockers,warnings,...(poseError?{poseError}:{})}
    if(odd)return {...job,suggestedSize:[width+width%2,height+height%2]}
    // Use the same single-worker memory model as vision_toolkit. Uncalibrated
    // throughput and the raw byte count are not predictions of time or MP4 size.
    const plannedBackend=backend==='auto'?(cpuOnly?'cpu':'gpu'):backend
    const ramMiB=Math.max(512,Math.min(host.ramMiB,4194304))
    const {memory}=budget({mode:'solid_studio',op,backend:plannedBackend,width,height,frames,
      samples,temporal,shutter,ramMiB,availableMiB:Math.min(host.availableMiB,ramMiB)})
    job.memory={plannedBackend,minimumBytes:memory.minimumBytes,usableBytes:memory.usableBytes,
      deficitBytes:memory.deficitBytes}
    if(memory.deficitBytes)warnings.push('limited-available-memory')
    if(plannedBackend==='gpu')warnings.push('gpu-driver-unmeasured')
    const disk=host.disk
    const usable=disk?Math.max(0,disk.freeMiB-disk.reserveMiB)*MiB:null
    job.rawBytes=frameBytes*frames
    if(!disk)warnings.push('disk-unverified')
    else if(usable<job.rawBytes)warnings.push('below-raw-space-reference')
    if(film){
      const capacity=Math.min(frames,Math.floor(cacheMiB*MiB/frameBytes))
      const allocated=disk?Math.ceil(frameBytes/disk.blockBytes)*disk.blockBytes:null
      const fits=disk?Math.max(0,Math.floor((usable-job.rawBytes)/allocated)):null
      // Convert back to the public whole MiB quota. A byte short of (fits+1)
      // raw frames prevents rounding the recommendation up by one frame.
      const suggestedMiB=fits===null?null:!capacity||!fits?0:fits>=capacity?cacheMiB:
        Math.floor(((fits+1)*frameBytes-1)/MiB)
      job.cache={cacheMiB,capacity,suggestedMiB,allocatedBytes:allocated===null?null:capacity*allocated}
      if(fits!==null&&fits<capacity)warnings.push('reduce-cache-under-raw-reference')
      if(cacheMiB&&capacity===0)warnings.push('cache-smaller-than-frame')
    }
    return job
  }
  return {schema:'roccia.solids.preflight/1',host,webgpu,
    settings:{backend,width,height,fps,samples,temporal,effectiveTemporal,shutter},
    photo:assess('photo'),film:assess('film'),quality:quality(scene,temporal,shutter)}
}
