// Optional policy for a busy 8 GiB machine. run() remains the only cost model.
// All measurements are provided by the caller. Never start, resize or cancel work.
import {run} from '../budget.js'

const MiB = 1048576
const block = bytes => Math.ceil(bytes/4096)*4096

// Keep the full aspect ratio to within one pixel (two for film). Skip a
// smaller preset when either dimension would fall below the renderer minimum.
function preview(job, edge, pixels, samples) {
  const scale = Math.min(1,edge/Math.max(job.width,job.height),Math.sqrt(pixels/(job.width*job.height)))
  const unit = job.op==='film' ? 2 : 1
  const width = Math.floor(job.width*scale/unit)*unit
  const height = Math.floor(job.height*scale/unit)*unit
  if (width<16 || height<16) return null
  return {width,height,samples:Math.min(job.samples,samples),temporal:1}
}

function assess(input) {
  let estimate = run(input)
  const {job,cache,space} = estimate
  const output = block(space.outputBytes)
  const checkpoint = block(cache.frameBytes)
  // Fit whole file blocks as well as the renderer's whole-MiB quota. A
  // verified checkpoint is already on disk and must remain within the quota.
  if (job.op==='film' && space.freeBytes!==null) {
    const slots = job.reused + Math.floor(Math.max(0,space.freeBytes-output)/checkpoint)
    if (slots<cache.capacity) {
      const keep = Math.ceil(cache.existingBytes/MiB)
      const cap = Math.ceil((slots+1)*cache.frameBytes/MiB)-1
      input.cacheMiB = Math.max(keep,Math.min(input.cacheMiB,cap))
      estimate = run(input)
    }
  }
  const {memory:m,time:t} = estimate
  const additional = output + estimate.cache.newFrames*checkpoint
  const missing = []
  if (!Object.hasOwn(input,'availableMiB')) missing.push('availableMiB')
  if (space.freeBytes===null) missing.push('diskMiB')
  const reasons = [...estimate.reasons]
  if (space.freeBytes!==null && additional>space.freeBytes && !reasons.includes('insufficient-disk'))
    reasons.push('insufficient-allocated-space')
  const blocked = reasons.some(reason=>reason!=='calibration-required')
  const action = blocked ? 'wait' : missing.length ? 'check-resources' :
    t.estimatedSeconds===null ? 'measure' : 'ready'
  return {
    action,missing,reasons,input,estimate,
    resources:{
      minimumAvailableMiB:Math.ceil(m.minimumBytes/MiB)+m.reserveMiB,
      ramHeadroomBytes:m.usableBytes-m.minimumBytes,
      deviceHeadroomBytes:m.dedicatedBudgetBytes ? m.dedicatedBudgetBytes-m.deviceBytesPerWorker : null,
      outputAllocatedBytes:output,checkpointAllocatedBytes:checkpoint,
      additionalAllocatedBytes:additional,
      diskHeadroomBytes:space.freeBytes===null ? null : space.freeBytes-additional
    },
    duration:{
      startupSeconds:t.startupMs/1000,
      renderSeconds:!job.remaining ? 0 : t.frameMs===null ? null : t.frameMs*job.remaining/1000,
      encodeSeconds:job.reused && !t.encodeFrameMs ? null : t.encodeFrameMs*job.framesToEncode/1000,
      totalSeconds:t.estimatedSeconds
    }
  }
}

export function recommendSolid(input) {
  const {job,cache,memory} = run(input)
  if (job.mode!=='solid_studio') throw new TypeError('budget: expected mode solid_studio')
  const base = structuredClone(input)
  // Preserve larger user reserves and smaller limits. diskMiB is already net
  // of the caller's free-space reserve, as specified by solidPlan().
  base.reserveMiB = Math.max(memory.reserveMiB,512)
  base.maxBatchMs = Math.min(input.maxBatchMs ?? 2000,1000)
  if (job.backend==='gpu') base.deviceExtraMiB = Math.max(input.deviceExtraMiB ?? 0,64)
  if (job.op==='film') base.cacheMiB = Math.max(Math.ceil(cache.existingBytes/MiB),Math.min(32,cache.quotaBytes/MiB))

  const original = {width:job.width,height:job.height,samples:job.samples,temporal:job.temporal}
  const choices = job.reused ? [original] : [
    preview(job,640,640*360,4),preview(job,320,320*180,2)
  ].filter(Boolean)
  if (!choices.length) choices.push(original)
  let result
  for (const settings of choices) {
    const changed = Object.keys(original).some(key=>original[key]!==settings[key])
    const proposal = {...base,...settings}
    if (changed) {
      // A timing or file-size observation belongs to the original settings.
      // Only a sample-count calibration is transferable to the new preview.
      delete proposal.observedFrameMs
      delete proposal.recentFrameMs
      delete proposal.outputBytes
      delete proposal.encodeFrameMs
    }
    const candidate = assess(proposal)
    result = {...candidate,previewOnly:changed}
    if (candidate.action!=='wait') break
  }
  return result
}
