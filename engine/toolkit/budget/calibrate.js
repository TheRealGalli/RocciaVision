// Fixed synthetic CPU probes. No rendering, workers, files or machine identifiers.
// Kept separate from run(): its result depends on the clock and current load.
const N = 8192, REPEATS = 8

function median(values) {
  const sorted = [...values].sort((a,b) => a-b)
  return sorted[Math.floor(values.length/2)]
}

function measure(probe) {
  let checksum = 0
  for (let i=0; i<4; i++) checksum += probe()
  const samples = []
  for (let i=0; i<7; i++) {
    const start = performance.now()
    for (let j=0; j<REPEATS; j++) checksum += probe()
    const ns = (performance.now()-start) * 1e6 / (N * REPEATS)
    if (!(ns > 0 && Number.isFinite(ns))) throw Error('budget: clock resolution insufficient')
    samples.push(ns)
  }
  const medianNs = median(samples)
  const madNs = median(samples.map(x => Math.abs(x-medianNs)))
  const outliers = samples.filter(x => Math.abs(x-medianNs) > 3*madNs).length
  return {medianNs,madNs,outliers,samples,checksum}
}

export function calibrate() {
  const rows = new Float32Array(N*12)
  const pixels = new Float32Array(N*4)
  const colors = new Uint8ClampedArray(N*4)
  for (let i=0; i<rows.length; i++) rows[i] = ((i*397)%1009)/1009
  for (let i=0; i<pixels.length; i++) pixels[i] = ((i*113)%1013)/1013
  const point = measure(() => {
    let total = 0
    for (let i=0; i<rows.length; i+=12) {
      const x = rows[i]*.8 + rows[i+2]*.6
      const z = rows[i+2]*.8 - rows[i]*.6
      total += (x+rows[i+1]) * rows[i+8] / (z+2)
    }
    return total
  })
  const pixel = measure(() => {
    let total = 0
    for (let i=0; i<pixels.length; i+=4) {
      const gain = 255/(1+pixels[i+3])
      colors[i] = pixels[i]*gain
      colors[i+1] = pixels[i+1]*gain
      colors[i+2] = pixels[i+2]*gain
      colors[i+3] = 255
      total += colors[i]+colors[i+1]+colors[i+2]
    }
    return total
  })
  return {items:N,repeats:REPEATS,point,pixel,
    calibration:{pointNs:point.medianNs, pixelNs:pixel.medianNs}}
}
