// Display-referred grading for straight-alpha, sRGB RGBA8 images.
// The neutral grade is byte-exact. No scene, shared seed or file state.
const controls = {
  exposure: [0, -5, 5],
  temperature: [0, -1, 1],
  tint: [0, -1, 1],
  contrast: [0, -1, 1],
  shadows: [0, -1, 1],
  highlights: [0, -1, 1],
  saturation: [1, 0, 2],
  vignette: [0, 0, 1],
  halation: [0, 0, 1],
  grain: [0, 0, 1],
  rolloff: [0, 0, 1],
  seed: [1, 0, 0xffffffff]
}

export function validatePhoto(options = {}) {
  if (!options || typeof options !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(options))) {
    throw new TypeError('photo must be a plain object')
  }
  const result = {}
  for (const key of Reflect.ownKeys(options)) {
    if (!Object.hasOwn(controls, key)) throw new TypeError('Unknown photo option: ' + String(key))
    const value = Object.getOwnPropertyDescriptor(options, key).value
    const [, min, max] = controls[key]
    if (!Number.isFinite(value) || (key === 'seed' && !Number.isInteger(value))) {
      throw new TypeError('Invalid photo.' + key)
    }
    if (value < min || value > max) throw new RangeError('photo.' + key + ' outside ' + min + '..' + max)
    result[key] = value
  }
  for (const key of Object.keys(controls)) if (!Object.hasOwn(result, key)) result[key] = controls[key][0]
  return result
}

const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
})
const srgb = Float32Array.from({ length: 65536 }, (_, i) => {
  const v = i / 65535
  return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
})
const encode = v => srgb[Math.round(Math.max(0, Math.min(1, v)) * 65535)]
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const clipped = x => x === 0 || x === 255 ? 1 : 0

// Each luminance transfer has positive slope across the supported range.
// Scale RGB together around a pivot of 18% grey to preserve hue.
function gain(y, o) {
  const shadow = 0.18 / (y + 0.18)
  let g = 1 + o.shadows * 0.85 * shadow * shadow
  y *= g
  const high = 1 + o.highlights * 0.85 * y / (y + 0.65)
  g *= high
  y *= high
  return g * (1 + o.contrast * 0.85 * (y - 0.18) / (y + 0.18)) * 2 ** o.exposure
}

// Keep the tone curve independent of image size. Only [0,1] is sampled
// since the white balance gains are normalized for a unit white.
function toneCurve(o) {
  const lut = Float32Array.from({ length: 4097 }, (_, i) => gain(i / 4096, o))
  return y => {
    const x = y * 4096, i = Math.min(4095, x | 0)
    return lut[i] + (lut[i + 1] - lut[i]) * (x - i)
  }
}

function bright(y) {
  const v = Math.max(0, Math.min(1, (y - 0.45) / 0.55))
  return v * v * (3 - 2 * v)
}

// Map pixel centres symmetrically, including odd image dimensions. The
// separable totals normalize the emitter weights even along the borders.
function haloAxis(length, cells) {
  const position = new Float64Array(length), mass = new Float64Array(cells)
  for (let x = 0; x < length; x++) {
    const u = Math.max(0, Math.min(cells - 1, (x + 0.5) * cells / length - 0.5))
    const i = u | 0, a = u - i
    position[x] = u
    mass[i] += 1 - a
    if (a) mass[i + 1] += a
  }
  return {position, mass}
}

// Blur a scalar emission map with a separable Gaussian. At most two
// 512 x 512 float planes, no full-frame float RGB or per-pixel objects.
function halo(data, width, height, red, green, blue, curve) {
  const step = Math.ceil(Math.max(width, height) / 512)
  const w = Math.ceil(width / step), h = Math.ceil(height / step)
  const map = new Float32Array(w * h), tmp = new Float32Array(w * h)
  const xs = haloAxis(width, w), ys = haloAxis(height, h)
  // Splat continuously into neighbouring cells before blurring. Assigning
  // an emitter to a single cell would lock its halo there until it jumps.
  for (let y = 0, k = 0; y < height; y++) {
    const v = ys.position[y], j = v | 0, b = v - j
    for (let x = 0; x < width; x++, k += 4) {
      const l = luma(red[data[k]], green[data[k + 1]], blue[data[k + 2]])
      const light = bright(l * curve(l)) * data[k + 3] / 255
      if (!light) continue
      const u = xs.position[x], i = u | 0, a = u - i, p = j * w + i
      map[p] += light * (1 - a) * (1 - b)
      if (a) map[p + 1] += light * a * (1 - b)
      if (b) {
        map[p + w] += light * (1 - a) * b
        if (a) map[p + w + 1] += light * a * b
      }
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    map[j * w + i] /= xs.mass[i] * ys.mass[j]
  }
  const sigma = Math.max(0.85, Math.min(w, h) * 0.009)
  const radius = Math.ceil(3 * sigma)
  const kernel = Float64Array.from({ length: radius * 2 + 1 }, (_, i) =>
    Math.exp(-0.5 * ((i - radius) / sigma) ** 2))
  const weight = kernel.reduce((s, k) => s + k, 0)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let sum = 0
    for (let d = -radius; d <= radius; d++) {
      sum += kernel[d + radius] * map[j * w + Math.max(0, Math.min(w - 1, i + d))]
    }
    tmp[j * w + i] = sum / weight
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let sum = 0
    for (let d = -radius; d <= radius; d++) {
      sum += kernel[d + radius] * tmp[Math.max(0, Math.min(h - 1, j + d)) * w + i]
    }
    map[j * w + i] = sum / weight
  }
  return (x, y) => {
    const u = xs.position[x], v = ys.position[y]
    const i = u | 0, j = v | 0, a = u - i, b = v - j
    const row = j * w, next = Math.min(h - 1, j + 1) * w, right = Math.min(w - 1, i + 1)
    return (1 - b) * ((1 - a) * map[row + i] + a * map[row + right]) +
      b * ((1 - a) * map[next + i] + a * map[next + right])
  }
}

// Triangular monochromatic grain at stable raster coordinates.
function noise(index, seed) {
  let h = Math.imul(index ^ Math.imul(seed, 0x85157af5), 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h ^= h >>> 13
  return ((h >>> 16) - (h & 65535)) / 65535
}

export function processPhoto(data, width, height, options = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width > 4096 || height > 4096) {
    throw new RangeError('photo dimensions must be integers in 1..4096')
  }
  if (!(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
      data.length !== width * height * 4) throw new TypeError('Expected width × height RGBA8 pixels')
  const o = validatePhoto(options)
  const output = new Uint8ClampedArray(data)
  const neutral = Object.keys(controls).every(key => key === 'seed' || o[key] === controls[key][0])
  if (!neutral) {
    const wr = 2 ** (0.65 * o.temperature + 0.2 * o.tint)
    const wg = 2 ** (-0.45 * o.tint)
    const wb = 2 ** (-0.65 * o.temperature + 0.2 * o.tint)
    const white = luma(wr, wg, wb)
    const red = linear.map(v => v * wr / white), green = linear.map(v => v * wg / white)
    const blue = linear.map(v => v * wb / white)
    const curve = toneCurve(o)
    const scatter = o.halation && halo(data, width, height, red, green, blue, curve)
    for (let y = 0, k = 0; y < height; y++) {
      const dy = (2 * y + 1) / height - 1
      for (let x = 0; x < width; x++, k += 4) {
        if (!data[k + 3]) continue
        let r = red[data[k]], g = green[data[k + 1]], b = blue[data[k + 2]]
        const l = luma(r, g, b), scale = curve(l)
        const span = l - Math.min(r, g, b)
        const sat = span > 0 ? Math.min(o.saturation, l / span) : o.saturation
        r = (l + (r - l) * sat) * scale
        g = (l + (g - l) * sat) * scale
        b = (l + (b - l) * sat) * scale
        if (scatter) {
          const bleed = 0.32 * o.halation * Math.max(0, scatter(x, y) - bright(l * scale))
          r += bleed
          g += bleed * 0.32
          b += bleed * 0.12
        }
        const dx = (2 * x + 1) / width - 1
        let factor = 1 - 0.2 * o.vignette * (dx * dx + dy * dy) ** 2
        const peak = Math.max(r, g, b) * factor
        const head = 0.5 * o.rolloff, knee = 1 - head
        if (head && peak > knee) {
          // Soft shoulder applied uniformly, avoiding per-channel hue shifts.
          factor *= (knee + head * (peak - knee) / (head + peak - knee)) / peak
        }
        r = encode(r * factor)
        g = encode(g * factor)
        b = encode(b * factor)
        const level = luma(r, g, b) / 255
        const grain = o.grain && 64 * o.grain * level * (1 - level) * noise(k >>> 2, o.seed)
        output[k] = r + grain
        output[k + 1] = g + grain
        output[k + 2] = b + grain
      }
    }
  }
  const metrics = {
    visible: 0, meanLuma: 0, blackPixels: 0, whitePixels: 0,
    clippedPixels: 0, clippedChannels: 0, inputClippedPixels: 0
  }
  for (let k = 0; k < data.length; k += 4) {
    if (!data[k + 3]) continue
    const r = output[k], g = output[k + 1], b = output[k + 2]
    metrics.visible++
    metrics.meanLuma += luma(linear[r], linear[g], linear[b])
    if (r + g + b === 0) metrics.blackPixels++
    if (r + g + b === 765) metrics.whitePixels++
    const channels = clipped(r) + clipped(g) + clipped(b)
    if (channels) metrics.clippedPixels++
    metrics.clippedChannels += channels
    if (clipped(data[k]) || clipped(data[k + 1]) || clipped(data[k + 2])) metrics.inputClippedPixels++
  }
  if (metrics.visible) metrics.meanLuma /= metrics.visible
  return { data: output, width, height, metrics }
}
