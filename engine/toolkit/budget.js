import {solidPlan} from './budget/solid.js'

// A resource plan, never an allocator or scheduler. All sizes below are bytes.
const MiB = 1048576
const reference = {pointNs:8.7,pixelNs:11.2}
export const info = {
  description:'Stima tempo, RAM, cache e lotti per particelle Vision e solid_studio.',
  example:{width:1280,height:720,frames:120,points:262144,ramMiB:8192,availableMiB:1024}
}

const allowed = [
  'width','height','frames','completed','points','worlds','poses','samples',
  'ramMiB','availableMiB','reserveMiB','gpuMiB','extraMiB','cacheMiB','diskMiB',
  'maxWorkers','batchFrames','maxBatchMs','batchOverheadMs','startupMs','observedFrameMs','recentFrameMs','calibration'
]
function check(ok, text) {
  if (!ok) throw new RangeError('budget: ' + text)
}
function record(obj, fields, name) {
  check(obj && typeof obj === 'object' && [Object.prototype,null].includes(Object.getPrototypeOf(obj)),
    name + ' must be a JSON object')
  for (const key of Reflect.ownKeys(obj)) {
    const d = Object.getOwnPropertyDescriptor(obj,key)
    check(fields.includes(key) && d.enumerable && Object.hasOwn(d,'value') && d.value !== undefined,
      name + ' invalid field ' + String(key))
  }
}
function number(obj, key, min, max, fallback, integer=false) {
  const value = Object.hasOwn(obj,key) ? obj[key] : fallback
  check((integer ? Number.isSafeInteger(value) : Number.isFinite(value)) && value>=min && value<=max,
    key + (integer ? ' integer' : '') + ' in ' + min + '..' + max + ' required')
  return value
}

// Nearest-rank p90 over a bounded window. Do not retain or sort caller data.
function observedWindow(values) {
  check(Array.isArray(values) && Object.getPrototypeOf(values)===Array.prototype &&
    values.length>=1 && values.length<=32 && Reflect.ownKeys(values).length===values.length+1,
    'recentFrameMs requires 1..32 measurements')
  const sorted = []
  for (let i=0; i<values.length; i++) {
    const d = Object.getOwnPropertyDescriptor(values, i)
    check(d?.enumerable && Object.hasOwn(d,'value') && Number.isFinite(d.value) &&
      d.value>=.001 && d.value<=3600000, 'recentFrameMs invalid measurement at ' + i)
    sorted.push(d.value)
  }
  sorted.sort((a,b)=>a-b)
  const n = sorted.length
  return {count:n,p50Ms:sorted[Math.ceil(n/2)-1],p90Ms:sorted[Math.ceil(.9*n)-1]}
}

// Measures are per single worker. Repeated passes reuse a single accumulator.
function timing(input, pixels, rows, samples) {
  const custom = Object.hasOwn(input,'calibration')
  const profile = custom ? input.calibration : reference
  record(profile,['pointNs','pixelNs','fixedMs'],'calibration')
  const pointNs = number(profile,'pointNs',.001,1e6)
  const pixelNs = number(profile,'pixelNs',.001,1e6)
  const fixedMs = number(profile,'fixedMs',0,3600000,0)
  const pointsMs = rows * samples * pointNs / 1e6
  const pixelsMs = pixels * samples * pixelNs / 1e6
  const proxyMs = fixedMs + pointsMs + pixelsMs
  const observed = Object.hasOwn(input,'observedFrameMs')
  const recent = Object.hasOwn(input,'recentFrameMs') ? observedWindow(input.recentFrameMs) : null
  check(!(observed && recent),'choose observedFrameMs or recentFrameMs')
  const frameMs = observed ? number(input,'observedFrameMs',.001,3600000) : recent?.p90Ms ?? proxyMs
  const source = recent ? 'observed-p90' : observed ? 'observed' : custom ? 'calibration' : 'reference-js'
  return {source,recent,
    pointNs,pixelNs,fixedMs,pointsMs,pixelsMs,proxyMs,frameMs,
    batchOverheadMs:number(input,'batchOverheadMs',0,3600000,0),
    startupMs:number(input,'startupMs',0,3600000,0)}
}

export function run(input) {
  // Inspect the data descriptor before dispatch so an invalid mode accessor never runs.
  if (input && Object.getOwnPropertyDescriptor(input,'mode')?.value==='solid_studio')
    return solidPlan(input, {record,number,check,observedWindow})
  record(input,allowed,'input')
  const int = (key,min,max,value) => number(input,key,min,max,value,true)
  const width = int('width',1,16384), height = int('height',1,16384)
  const frames = int('frames',1,1e6), completed = int('completed',0,frames,0)
  const points = int('points',1,1e6), worlds = int('worlds',1,3,1)
  const poses = int('poses',1,3,1), samples = int('samples',1,64,1)
  const requested = int('maxWorkers',1,32,1), batchCap = int('batchFrames',1,256,8)
  const ram = int('ramMiB',512,4194304,8192)
  const available = int('availableMiB',0,ram,Math.floor(ram/8))
  const reserve = int('reserveMiB',0,ram,256)
  const gpu = int('gpuMiB',0,1048576,0)*MiB
  const extra = int('extraMiB',0,4194304,0)*MiB
  const cacheLimit = int('cacheMiB',0,4194304,64)*MiB
  const diskLimit = int('diskMiB',0,1e9,0)*MiB
  const maxBatchMs = number(input,'maxBatchMs',1,86400000,2000)

  const remaining = frames - completed
  const pixels = width*height, frame = pixels*4, accumulator = pixels*16
  const rows = points*worlds
  const model = rows*48*Math.min(poses,2)
  const scratch = poses===3 ? Math.min(points,8192)*48 : 0
  // Conservative host staging plus the device copy on unified memory.
  const device = model + accumulator
  const workerBase = 192*MiB + extra + MiB + model + scratch + (gpu ? 0 : device)
  const perWorker = workerBase + frame
  const small = ram<=8192
  const systemCap = Math.floor(ram*MiB/(small ? 4 : 2))
  const usable = Math.min(systemCap, Math.max(0,available-reserve)*MiB)
  const time = timing(input,pixels,rows*poses,samples)
  const timeCap = Math.floor((maxBatchMs-time.batchOverheadMs)/time.frameMs)
  const reasons = [], warnings = []
  if (!Object.hasOwn(input,'availableMiB')) warnings.push('assumed-available-memory')
  if (!time.source.startsWith('observed')) warnings.push('proxy-time-only')
  if (time.recent?.count<10) warnings.push('few-observations')
  if (small && requested>1) warnings.push('single-worker-small-host')
  if (remaining) {
    if (model>128*MiB) reasons.push('model-over-128-MiB')
    if (gpu && device>gpu) reasons.push('insufficient-dedicated-gpu')
    if (perWorker>usable) reasons.push('insufficient-ram')
    if (timeCap<1) reasons.push('frame-exceeds-batch-time')
  }
  const status = !remaining ? 'complete' : reasons.length ? 'paused' : 'ready'
  const slots = status==='ready' ? Math.min(small?1:requested,remaining,
    Math.floor(usable/perWorker),gpu ? Math.floor(gpu/device) : requested) : 0
  const batchSize = slots ? Math.min(batchCap,timeCap,Math.ceil(remaining/slots),
    Math.floor((usable-slots*workerBase)/(slots*frame))) : 0
  const batches = batchSize ? Math.ceil(remaining/batchSize) : 0
  const workers = Math.min(slots,batches)
  const waves = workers ? Math.ceil(batches/workers) : 0
  const tail = batches ? remaining - (batches-1)*batchSize : 0
  const inFlight = Math.min(remaining,workers*batchSize)
  const active = workers*workerBase + inFlight*frame
  const cached = workers ? Math.min(remaining,Math.floor(Math.min(cacheLimit,usable-active)/frame)) : 0
  const peak = active + cached*frame
  const diskFrames = Math.min(remaining,Math.floor(diskLimit/frame))
  // Round-robin batches. Only if the last wave has just one worker does its
  // short tail reduce the longest queue. No promise of linear CPU/GPU speedup.
  const longest = workers ? (waves-1)*batchSize + (batches%workers===1 || workers===1 ? tail : batchSize) : 0
  const seconds = (n,b) => (time.startupMs + n*time.frameMs + b*time.batchOverheadMs)/1000
  const inactive = remaining ? null : 0
  if (workers && workers<requested && !small) warnings.push('worker-count-reduced')
  if (workers && batchSize<Math.min(batchCap,Math.ceil(remaining/workers))) warnings.push('batch-shortened')
  check(Number.isSafeInteger(frame*frames) && peak<=usable && (!workers || batchSize>0),'invalid resource plan')
  return {
    status,reasons,warnings,
    job:{width,height,frames,completed,remaining,points,worlds,poses,samples},
    plan:{workers,batchSize,batches,waves,lastBatchFrames:tail,inFlight,
      next:workers ? {start:completed,endExclusive:completed+inFlight} : null},
    memory:{ramMiB:ram,availableMiB:available,reserveMiB:reserve,usableBytes:usable,
      minimumBytes:perWorker,deficitBytes:remaining?Math.max(0,perWorker-usable):0,
      modelBytes:model,poseScratchBytes:scratch,accumulatorBytes:accumulator,
      workerBaseBytes:workerBase,peakBytes:peak,deviceBytesPerWorker:device,
      devicePeakBytes:workers*device,unified:!gpu,dedicatedBudgetBytes:gpu},
    cache:{frameBytes:frame,ramFrames:cached,ramBytes:cached*frame,diskFrames,
      diskBytes:diskFrames*frame,rawTotalBytes:frames*frame,rawRemainingBytes:remaining*frame},
    time:{...time,maxBatchMs,batchMs:workers?time.batchOverheadMs+time.frameMs*batchSize:inactive,
      idealSeconds:workers?seconds(longest,waves):inactive,
      serialSeconds:workers?seconds(remaining,batches):inactive}
  }
}
