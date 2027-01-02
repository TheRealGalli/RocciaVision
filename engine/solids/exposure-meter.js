// Display-referred endpoints of opaque, graded RGB8 before compression.
// A saturated design colour, black backdrop or specular glint can legitimately
// reach an endpoint. This reports where to look, never a quality verdict.
export function exposureMeter(width, height, fps) {
  if (![width,height].every(x => Number.isInteger(x) && x >= 1 && x <= 4096))
    throw new RangeError('exposure: expected dimensions in 1..4096')
  if (!Number.isFinite(fps) || fps < 1 || fps > 60)
    throw new RangeError('exposure: expected fps in 1..60')

  const pixelsPerFrame = width * height
  const maxima = new Uint32Array(10), indices = new Uint16Array(10)
  let frames = 0, result
  function record(slot, count) {
    if (count > maxima[slot]) {
      maxima[slot] = count
      indices[slot] = frames
    }
  }

  function add(index, data) {
    if (result || index !== frames || frames >= 18000)
      throw new RangeError('exposure: expected sequential frames from zero, at most 18000')
    if (!(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
        data.length !== pixelsPerFrame * 4)
      throw new TypeError('exposure: expected one RGBA8 frame')

    let black=0, white=0, clipped=0, r0=0, g0=0, b0=0, r1=0, g1=0, b1=0
    for (let k=0; k<data.length; k+=4) {
      if (data[k+3] !== 255) throw new RangeError('exposure: expected opaque RGBA8')
      const r=data[k], g=data[k+1], b=data[k+2]
      // Only RGB endpoints have at least one negative distance to [1,254].
      // Skip interior pixels without branching on six individual conditions.
      if (((r-1)|(254-r)|(g-1)|(254-g)|(b-1)|(254-b)) >= 0) continue
      const lr=+(r===0), lg=+(g===0), lb=+(b===0)
      const hr=+(r===255), hg=+(g===255), hb=+(b===255)
      black += lr & lg & lb
      white += hr & hg & hb
      clipped++
      r0+=lr; g0+=lg; b0+=lb
      r1+=hr; g1+=hg; b1+=hb
    }
    // Count simultaneous channel endpoints, not the sum of independent peaks.
    record(0,black); record(1,white); record(2,clipped)
    record(3,r0+g0+b0+r1+g1+b1)
    record(4,r0); record(5,g0); record(6,b0)
    record(7,r1); record(8,g1); record(9,b1)
    frames++
  }

  function peak(slot, total=pixelsPerFrame) {
    const count=maxima[slot], frame=indices[slot]
    return count ? {frame, seconds:frame/fps, count, fraction:count/total} : null
  }
  function finish() {
    if (!frames) throw new Error('exposure: no frames')
    return result ??= {
      frames, pixelsPerFrame,
      blackPixels:peak(0), whitePixels:peak(1), clippedPixels:peak(2),
      clippedChannels:peak(3,3*pixelsPerFrame),
      low:{r:peak(4),g:peak(5),b:peak(6)},
      high:{r:peak(7),g:peak(8),b:peak(9)}
    }
  }
  return {add,finish}
}
