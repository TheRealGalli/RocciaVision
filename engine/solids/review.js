// Streaming bridge from opaque RGBA8 to the existing continuity detector.
// Always preserve temporal cadence. Only keep small, fixed RGB grids.
import {run} from '../toolkit/continuity.js'

const SIDE = 24, STEP = 32, FLASH_SECONDS = 0.16, FREEZE_SECONDS = 0.5
const PERIODS = [4, 8, 16, 32], THRESHOLD = 0.04, LINES = 32
const round = v => Math.round(v * 100000) / 100000

function events() { return {count: 0, first: []} }
function mark(events, index) {
  if (++events.count <= 4) events.first.push(index)
}

// Average up to four fixed subcell centres. Ignore alpha as in the
// opaque film encoder. Reuse offsets, never retain a render buffer.
function sampler(width, height, w, h) {
  const nx = width === w ? 1 : 2, ny = height === h ? 1 : 2, taps = nx * ny
  const offsets = new Uint32Array(w * h * taps)
  let k = 0
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
      const x = Math.floor((i + (a + 0.5) / nx) * width / w)
      const y = Math.floor((j + (b + 0.5) / ny) * height / h)
      offsets[k++] = (y * width + x) * 4
    }
  }
  return {taps, sample(data) {
    const rgb = new Array(w * h * 3)
    for (let i = 0, p = 0; i < offsets.length;) {
      let r = 0, g = 0, b = 0
      for (let j = 0; j < taps; j++) {
        const n = offsets[i++]
        r += data[n]; g += data[n + 1]; b += data[n + 2]
      }
      rgb[p++] = Math.round(r / taps)
      rgb[p++] = Math.round(g / taps)
      rgb[p++] = Math.round(b / taps)
    }
    return rgb
  }}
}

// Peak regional mean of the encoded RGB8 signal. Partition the existing
// sampling grid by cell centre, allowing fewer regions for narrow images.
function regionMeter(w, h, fps) {
  const cols = Math.min(3, w), rows = Math.min(3, h), count = cols * rows
  const zones = new Uint8Array(w * h), sizes = new Uint16Array(count)
  const sums = new Float64Array(count), peaks = new Float64Array(count)
  const indices = new Uint16Array(count)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const zone = Math.floor((y + 0.5) * rows / h) * cols + Math.floor((x + 0.5) * cols / w)
    zones[y * w + x] = zone
    sizes[zone]++
  }
  return {
    add(index, rgb) {
      sums.fill(0)
      for (let i = 0, p = 0; i < zones.length; i++, p += 3)
        sums[zones[i]] += 2126 * rgb[p] + 7152 * rgb[p + 1] + 722 * rgb[p + 2]
      // The population of each zone is fixed. Compare integer sums before
      // rounding, retaining the first frame when several peaks are equal.
      for (let i = 0; i < count; i++) if (sums[i] > peaks[i]) {
        peaks[i] = sums[i]
        indices[i] = index
      }
    },
    summary() {
      return {grid: [cols, rows], metric: 'mean-luma-RGB8',
        peaks: Array.from(indices, (frame, i) => ({
          value: round(peaks[i] / (2550000 * sizes[i])), frame, seconds: round(frame / fps)
        }))}
    }
  }
}

// A large-scale feature can align with the sample grid by chance. Independently
// compare adjacent source pixels across real block boundaries and interiors.
// The same scratch line serves both axes and every frame.
function pixelProbe(width, height) {
  const delta = new Float64Array(4096)
  const periods = PERIODS.filter(p => Math.max(width, height) > 2 * p)
  const found = events(), gridOnly = events()
  let peak = 0
  function axis(data, length, across, step, pitch) {
    if (length <= 2 * PERIODS[0]) return false
    const lines = Math.min(across, LINES)
    delta.fill(0, 0, length)
    for (let j = 0; j < lines; j++) {
      let k = pitch * Math.floor((j + 0.5) * across / lines)
      let prev = 2126 * data[k] + 7152 * data[k + 1] + 722 * data[k + 2]
      for (let i = 1; i < length; i++) {
        k += step
        const code = 2126 * data[k] + 7152 * data[k + 1] + 722 * data[k + 2]
        delta[i] += Math.abs(code - prev)
        prev = code
      }
    }
    let total = 0, detected = false
    for (let i = 1; i < length; i++) total += delta[i]
    for (const period of periods) {
      if (length <= 2 * period) break
      const borders = Math.floor((length - 1) / period)
      let sum = 0
      for (let i = period; i < length; i += period) sum += delta[i]
      const baseline = (total - sum) / (length - 1 - borders)
      const excess = (sum / borders - baseline) / (2550000 * lines)
      peak = Math.max(peak, excess)
      if (excess < THRESHOLD) continue
      let support = 0
      for (let i = period; i < length; i += period) {
        if (delta[i] - baseline >= THRESHOLD * 2550000 * lines) support++
      }
      if (support >= 2) detected = true
    }
    return detected
  }
  return {
    check(index, data) {
      const vertical = axis(data, width, height, 4, 4 * width)
      const horizontal = axis(data, height, width, 4 * width, 4)
      if (vertical || horizontal) mark(found, index)
      return vertical || horizontal
    },
    gridOnly,
    summary() {
      return {measurable: !!periods.length, periods, maxLines: LINES, threshold: THRESHOLD,
        peak: round(peak), ...found, gridOnly}
    }
  }
}

export function createReview(width, height, fps, frames) {
  if (![width, height].every(x => Number.isInteger(x) && x >= 1 && x <= 4096))
    throw new RangeError('review: expected dimensions in 1..4096')
  if (!Number.isFinite(fps) || fps < 1 || fps > 60)
    throw new RangeError('review: expected fps in 1..60')
  if (!Number.isInteger(frames) || frames < 1 || frames > 18000)
    throw new RangeError('review: expected frame count in 1..18000')
  const scale = Math.min(1, SIDE / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale))
  const {taps, sample} = sampler(width, height, w, h)
  const regions = regionMeter(w, h, fps)
  const pixels = pixelProbe(width, height), pixelFlags = []
  const ahead = Math.floor(FLASH_SECONDS * fps + 1e-10)
  const buffer = [], cuts = events(), exposureJumps = events(), flashes = events()
  const freezes = events(), seams = events(), shifts = events()
  let next = 0, start = 0, freezeStart = 0, longestFreeze = 0, duplicates = 0
  let min = 1, max = 0, sum = 0, maxBlack = 0, maxWhite = 0
  let comparable = 0, activity = 0, peak = 0, ambiguous = 0, result

  function exposure(mean, black, white) {
    min = Math.min(min, mean)
    max = Math.max(max, mean)
    sum += mean
    maxBlack = Math.max(maxBlack, black)
    maxWhite = Math.max(maxWhite, white)
  }
  function closeFreeze(end) {
    const duration = (end - freezeStart) / fps
    if (end - freezeStart >= 2 && duration + 1e-12 >= FREEZE_SECONDS) {
      mark(freezes, freezeStart)
      longestFreeze = Math.max(longestFreeze, end - freezeStart)
    }
    freezeStart = end
  }

  function inspect(last) {
    const measured = run({width: w, height: h, channels: 3, frames: buffer, fps,
      thresholds: {flashSeconds: FLASH_SECONDS, freezeSeconds: FREEZE_SECONDS}, detail: 'full'})
    // Keep an anchor and a full pulse horizon across windows. If a flash
    // straddles the boundary, commit through its return edge exactly once.
    let through = last ? buffer.length - 1 : STEP
    for (const pulse of measured.flashes) {
      if (pulse.start > through) break
      mark(flashes, start + pulse.start)
      through = Math.max(through, pulse.endExclusive)
    }
    const first = start === 0 ? 0 : 1
    for (let i = first; i <= through; i++) {
      const e = measured.frames[i]
      exposure(e.mean, e.black, e.white)
    }
    for (const i of measured.blocking.indices) {
      if (i < first || i > through) continue
      mark(seams, start + i)
      if (!pixelFlags[i]) mark(pixels.gridOnly, start + i)
    }
    for (let i = 1; i <= through; i++) {
      const p = measured.transitions[i - 1], index = start + i
      if (p.mae === 0) duplicates++
      else closeFreeze(index)
      if (p.kind === 'cut') mark(cuts, index)
      else if (p.kind === 'exposure') mark(exposureJumps, index)
      else if (p.kind === 'translation' || p.kind === 'ambiguous') {
        mark(shifts, index)
        if (p.kind === 'ambiguous') ambiguous++
      }
      if (p.kind !== 'cut' && p.kind !== 'flash') {
        const amount = Math.max(p.structure, p.chroma)
        activity += amount
        peak = Math.max(peak, amount)
        comparable++
      }
    }
    start += through
    buffer.splice(0, through)
    pixelFlags.splice(0, through)
  }

  function add(index, data) {
    if (result || next >= frames || index !== next)
      throw new RangeError('review: expected sequential frame indices from zero')
    if (!(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
        data.length !== width * height * 4) throw new TypeError('review: expected RGBA8')
    const rgb = sample(data)
    regions.add(index, rgb)
    buffer.push(rgb)
    pixelFlags.push(pixels.check(index, data))
    next++
    if (buffer.length === STEP + 1 + ahead) inspect(false)
  }

  function finish() {
    if (result) return result
    if (next !== frames) throw new Error('review: incomplete sequence')
    if (frames === 1) {
      // The continuity detector needs two real samples. Do not invent a pair.
      const rgb = buffer[0], n = w * h
      for (let i = 0; i < rgb.length; i += 3) {
        const code = 2126 * rgb[i] + 7152 * rgb[i + 1] + 722 * rgb[i + 2]
        sum += code
        if (code === 0) maxBlack++
        if (code === 2550000) maxWhite++
      }
      min = max = sum = sum / (2550000 * n)
      maxBlack /= n
      maxWhite /= n
    } else if (buffer.length > 1) inspect(true)
    closeFreeze(frames)
    buffer.length = 0
    pixelFlags.length = 0
    result = {
      frames, fps, duration: round(frames / fps),
      sampling: {source: [width, height], grid: [w, h], taps, frameStep: 1, channels: 'RGB8'},
      limits: ['before-codec', 'alpha-ignored', 'first-four-zero-based-indices',
        ...(scale < 1 ? ['sparse-grid-may-miss-detail'] : []),
        ...(frames === 1 ? ['no-temporal-comparison'] : []),
        ...(ahead === 0 || frames < 3 ? ['flash-unmeasurable'] : [])],
      cuts, exposureJumps, flashes, freezes: {...freezes, longestFrames: longestFreeze},
      duplicates, static: frames === 1 ? null : duplicates === frames - 1,
      exposure: {min: round(min), max: round(max), mean: round(sum / frames),
        maxBlack: round(maxBlack), maxWhite: round(maxWhite)},
      regions: regions.summary(),
      motion: {comparable, meanActivity: comparable ? round(activity / comparable) : null,
        peakActivity: comparable ? round(peak) : null, shifts: {...shifts, ambiguous}},
      gridSeams: {measurable: frames > 1 && Math.max(w, h) > 16, ...seams},
      pixelSeams: pixels.summary()
    }
    return result
  }
  return {add, finish}
}
