// First 60 Hz timestamp at or after a boundary, expressed in table ticks.
// Snap only rounding noise near integer ticks. Both neighbouring frames
// use the identical boundary and the upper index stays exclusive.
function firstTick(x){
  const k=Math.round(x)
  return Math.abs(x-k)<=4*Number.EPSILON*Math.abs(x)?k:Math.ceil(x)
}

// For peak bins only. A value belongs to the timestamp at its left edge.
// Recompute the range from the frame number on every seek.
export function peakForFrame(table,start,frame,fps,duration){
  const values=table?.values
  if(table?.fps!==60||!(Array.isArray(values)||ArrayBuffer.isView(values)&&Number.isSafeInteger(values.length)))
    throw Error('peakForFrame: expected a 60 Hz table')
  if(!Number.isFinite(start)||start<0||!Number.isSafeInteger(frame)||frame<0||
     !Number.isFinite(fps)||fps<=0||!Number.isFinite(duration)||duration<0)
    throw Error('peakForFrame: invalid window or frame')
  if(frame/fps>=duration||!values.length)return 0
  const origin=start*60
  const lo=firstTick(origin+frame*60/fps)
  const hi=Math.min(values.length,firstTick(origin+Math.min(duration*60,(frame+1)*60/fps)))
  let peak=0
  for(let i=lo;i<hi;i++){
    const v=values[i]
    if(!Number.isFinite(v)||v<0)throw Error('peakForFrame: invalid sample '+i)
    if(v>peak)peak=v
  }
  return peak
}

// Inverse of the half-open window above. Compare absolute sample indices
// with the same boundary function even after a large, fractional edit.
export function peakFrameForTick(tick,start,fps){
  const origin=start*60
  const n=Math.floor((tick-origin)*fps/60)
  if(tick<firstTick(origin+n*60/fps))return n-1
  if(tick>=firstTick(origin+(n+1)*60/fps))return n+1
  return n
}
