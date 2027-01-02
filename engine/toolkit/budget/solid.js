// Cost model for a single solid_studio photo/film. No device discovery or I/O.
// Render/encode order follows engine/solids/render.js. A batch is a planning
// interval, not a simultaneous allocation of all its frames.
const MiB = 1048576
const keys = [
  'mode','op','backend','width','height','frames','samples','temporal','shutter',
  'ramMiB','availableMiB','reserveMiB','extraMiB','gpuMiB','deviceExtraMiB',
  'diskMiB','cacheMiB','outputBytes','reused','maxBatchMs','batchFrames',
  'calibration','observedFrameMs','recentFrameMs','encodeFrameMs','startupMs'
]
const has = (obj,key) => Object.hasOwn(obj,key)
const median = a => {
  a.sort((x,y)=>x-y)
  const i = Math.floor(a.length/2)
  return a.length%2 ? a[i] : (a[i-1]+a[i])/2
}

function dimensions(input, {number}, pilot=false) {
  const width = number(input,'width',16,4096,undefined,true)
  const height = number(input,'height',16,4096,undefined,true)
  const samples = number(input,'samples',1,256,pilot ? undefined : 4,true)
  const temporal = number(input,'temporal',1,8,pilot ? undefined : 1,true)
  const shutter = number(input,'shutter',0,1,.5)
  const effectiveTemporal = shutter===0 ? 1 : temporal
  const samplesPerFrame = width*height*samples*effectiveTemporal
  return {width,height,samples,temporal,shutter,effectiveTemporal,samplesPerFrame}
}

// Pairwise median slopes limit the influence of a slow probe. A single size
// cannot identify a fixed per-frame cost, so use a flagged proportional model.
function fit(probes, backend, target, helpers, warnings) {
  const {check,number,record} = helpers
  check(Array.isArray(probes) && Object.getPrototypeOf(probes)===Array.prototype &&
    probes.length>=1 && probes.length<=16 && Reflect.ownKeys(probes).length===probes.length+1,
    'calibration requires 1..16 dense probes')
  const rows = [], slopes = []
  for (let i=0;i<probes.length;i++) {
    const d = Object.getOwnPropertyDescriptor(probes,i)
    check(d?.enumerable && Object.hasOwn(d,'value'),'invalid calibration entry')
    const p = d.value
    record(p,['width','height','samples','temporal','shutter','frames','elapsedMs','backend'],'probe')
    check(p.backend===backend,'probe backend must match the requested backend')
    const x = dimensions(p,helpers,true).samplesPerFrame
    const frames = number(p,'frames',1,18000,1,true)
    const y = number(p,'elapsedMs',.001,86400000) / frames
    for (const other of rows) if (other.x!==x) slopes.push((y-other.y)/(x-other.x))
    rows.push({x,y})
  }
  let slope = slopes.length ? median(slopes) : 0
  let fixedMs = median(rows.map(r=>r.y-slope*r.x))
  if (slope<=0 || fixedMs<0) {
    slope = median(rows.map(r=>r.y/r.x))
    fixedMs = 0
    warnings.push('proportional-calibration')
  }
  const sizes = rows.map(r=>r.x)
  const minSamples = Math.min(...sizes), maxSamples = Math.max(...sizes)
  if (target<minSamples || target>maxSamples) warnings.push('extrapolated-samples')
  const estimateMs = fixedMs + slope*target
  return {probes:rows.length,minSamples,maxSamples,fixedMs,nsPerSample:slope*1e6,estimateMs}
}

export function solidPlan(input, helpers) {
  const {record,number,check,observedWindow} = helpers
  record(input,keys,'solid_studio')
  const int = (key,min,max,value) => number(input,key,min,max,value,true)
  const {backend,op} = input
  check(op==='photo' || op==='film','op must be photo or film')
  check(backend==='cpu' || backend==='gpu','choose the actual backend cpu or gpu')
  const film = op==='film', gpu = backend==='gpu'
  const dims = dimensions(input,helpers)
  const {width,height,effectiveTemporal,samplesPerFrame} = dims
  check(!film || !(width%2 || height%2),'film requires even dimensions')
  const frames = int('frames',1,film?18000:1,film?undefined:1)
  const reused = int('reused',0,film?frames:0,0), remaining = frames-reused
  const pixels = width*height, frame = pixels*4
  const reasons = [], warnings = []
  const observed = has(input,'observedFrameMs')
  const recent = has(input,'recentFrameMs') ? observedWindow(input.recentFrameMs) : null
  check(!(observed && recent),'choose observedFrameMs or recentFrameMs')
  const calibration = has(input,'calibration')
    ? fit(input.calibration,backend,samplesPerFrame,helpers,warnings) : null
  const source = recent ? 'observed-p90' : observed ? 'observed' : calibration ? 'probes' : 'unknown'
  const frameMs = observed ? number(input,'observedFrameMs',.001,86400000)
    : recent?.p90Ms ?? calibration?.estimateMs ?? null
  if (source==='unknown' && remaining) reasons.push('calibration-required')
  if (recent?.count<10) warnings.push('few-observations')
  const encodeFrameMs = number(input,'encodeFrameMs',0,film?3600000:0,0)
  const startupMs = number(input,'startupMs',0,86400000,0)
  const maxBatchMs = number(input,'maxBatchMs',1,86400000,2000)
  const batchCap = int('batchFrames',1,256,8)
  const cost = (remaining ? frameMs : 0) + encodeFrameMs
  if (cost>maxBatchMs) reasons.push('frame-exceeds-batch-time')
  if (reused && !encodeFrameMs) warnings.push('reuse-and-encoding-time-unknown')
  const estimatedSeconds = (remaining && frameMs===null) || (reused && !encodeFrameMs) ? null
    : (startupMs + remaining*frameMs + frames*encodeFrameMs)/1000

  const ram = int('ramMiB',512,4194304,8192)
  const available = int('availableMiB',0,ram,Math.floor(ram/8))
  const reserve = int('reserveMiB',0,ram,256)
  if (!has(input,'availableMiB')) warnings.push('assumed-available-memory')
  const usable = Math.min(Math.floor(ram*MiB/(ram<=8192?4:2)),Math.max(0,available-reserve)*MiB)
  const dedicated = int('gpuMiB',0,gpu?1048576:0,0)*MiB
  const deviceExtra = int('deviceExtraMiB',0,gpu?1048576:0,0)*MiB
  // Tile maximum: float4 accumulation + RGBA8 colour and readback. The GPU
  // may select smaller tiles depending on geometry and lights.
  const tile = gpu && remaining ? Math.min(262144,pixels)*24 : 0
  const device = tile + deviceExtra
  const temporalBytes = effectiveTemporal>1 && remaining ? pixels*12 : 0
  const output = int('outputBytes',1,1e15,frame*frames)
  // During PNG export the graded image, canvas and encoded buffer coexist.
  // Keep one raw frame as a staging estimate unless the supplied PNG is larger.
  const imageBytes = film ? frame*(remaining ? 3 : 2) : 2*frame + Math.max(frame,output)
  const stride = Math.ceil(Math.max(width,height)/512)
  const gradeBytes = remaining ? 8*Math.ceil(width/stride)*Math.ceil(height/stride) : 0
  // Twelve YUV420p frames for the configured x264 lookahead, no padding.
  const encoderBytes = film ? 12*pixels*3/2 : 0
  const host = (192 + int('extraMiB',0,4194304,0))*MiB + imageBytes + temporalBytes + gradeBytes + encoderBytes
  if (gpu && !deviceExtra) warnings.push('device-scene-and-driver-unbudgeted')
  const required = host + (dedicated ? 0 : device)
  if (required>usable) reasons.push('insufficient-ram')
  if (dedicated && device>dedicated) reasons.push('insufficient-dedicated-gpu')

  // Only free disk space is supplied. Existing verified checkpoints already
  // occupy their bytes. Reserve the complete new output before optional writes.
  const quota = int('cacheMiB',0,film?1024:0,film?256:0)*MiB
  const capacity = Math.min(frames,Math.floor(quota/frame))
  check(reused<=capacity,'reused frames exceed checkpoint capacity')
  const free = has(input,'diskMiB') ? int('diskMiB',0,1e9)*MiB : null
  if (!has(input,'outputBytes')) warnings.push('raw-output-space-proxy')
  if (free===null) warnings.push('disk-space-unverified')
  if (free!==null && free<output) reasons.push('insufficient-disk')
  // The actual API takes a whole number of MiB. Round the recommended quota
  // down before deriving the number of frames it can hold.
  const allowedBytes = free===null ? quota : Math.max(0,free-output) + reused*frame
  const keepMiB = Math.ceil(reused*frame/MiB)
  const suggestedMiB = Math.max(keepMiB,Math.min(quota/MiB,Math.floor(allowedBytes/MiB)))
  const possible = Math.min(frames,Math.floor(suggestedMiB*MiB/frame))
  // A minimum whole MiB can force extra writes for very small images.
  const conflict = possible*frame>allowedBytes
  const newFrames = conflict ? 0 : possible-reused
  if (newFrames+reused<capacity) warnings.push('reduce-checkpoint-quota')
  if (conflict) reasons.push('checkpoint-quota-granularity')
  const status = reasons.length ? 'paused' : 'ready'
  const ready = status==='ready'
  const batchSize = ready ? Math.min(frames,batchCap,cost ? Math.floor(maxBatchMs/cost) : 1) : 0
  check(Number.isSafeInteger(samplesPerFrame*frames) && (!ready || batchSize>=1),'unsafe solid_studio plan')
  return {
    status,reasons,warnings,
    job:{mode:'solid_studio',op,backend,...dims,frames,reused,remaining,
      samplesToRender:samplesPerFrame*remaining,framesToEncode:film?frames:0},
    plan:{workers:ready?1:0,batchSize,batches:ready?Math.ceil(frames/batchSize):0,
      inFlight:ready?1:0,next:ready?{start:0,endExclusive:batchSize}:null},
    time:{source,calibration,recent,frameMs,encodeFrameMs,startupMs,maxBatchMs,
      estimatedSeconds,batchMs:ready && cost ? batchSize*cost : null},
    memory:{ramMiB:ram,availableMiB:available,reserveMiB:reserve,usableBytes:usable,
      minimumBytes:required,peakBytes:ready?required:0,deficitBytes:Math.max(0,required-usable),
      hostBytes:host,imageBytes,temporalBytes,gradeBytes,encoderBytes,unified:gpu && !dedicated,
      gpuTileBytes:tile,deviceBytesPerWorker:device,dedicatedBudgetBytes:dedicated,
      devicePeakBytes:ready?device:0},
    cache:{frameBytes:frame,rawTotalBytes:frame*frames,quotaBytes:quota,capacity,suggestedMiB,
      existingBytes:reused*frame,newFrames,newBytes:newFrames*frame},
    space:{freeBytes:free,outputBytes:output,additionalBytes:output+newFrames*frame,
      deficitBytes:free===null?null:Math.max(0,output-free)}
  }
}
