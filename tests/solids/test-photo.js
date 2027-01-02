import assert from 'node:assert/strict'
import {processPhoto, validatePhoto} from '../../engine/solids/photo.js'

const image = (w, h, color) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let k = 0; k < data.length; k += 4) data.set(color, k)
  return data
}
const pixel = (v, o) => Array.from(processPhoto(Uint8Array.from(v), 1, 1, o).data)
const gray = v => [v, v, v, 255]
const strip = new Uint8ClampedArray(Array.from({ length: 256 }, (_, i) => gray(i)).flat())

// Exact identity, correct subarray boundaries and no writes to the input.
const input = Buffer.concat([Buffer.of(1), Buffer.from(strip), Buffer.of(2)]).subarray(1, 1025)
const neutral = processPhoto(input, 256, 1, Object.freeze({seed: 77}))
assert.deepEqual(neutral.data, strip)
assert.equal(neutral.width, 256)
assert.equal(neutral.height, 1)
assert.equal(neutral.metrics.visible, 256)
assert.equal(neutral.metrics.blackPixels, 1)
assert.equal(neutral.metrics.whitePixels, 1)
assert.equal(neutral.metrics.clippedChannels, 6)
assert.equal(neutral.metrics.clippedPixels, 2)
assert.equal(neutral.metrics.inputClippedPixels, 2)
assert.ok(Math.abs(neutral.metrics.meanLuma - 0.31101349) < 1e-6)
neutral.data[1] = 4
assert.equal(input[1], 0)
const mixed = Uint8ClampedArray.of(0, 40, 100, 255, 255, 255, 255, 0, 90, 60, 100, 42)
const stats = processPhoto(mixed, 3, 1).metrics
assert.equal(stats.visible, 2)
assert.equal(stats.clippedPixels, 1)
assert.equal(stats.clippedChannels, 1)
assert.equal(stats.whitePixels, 0)
assert.equal(processPhoto(image(2, 1, [1, 0, 255, 0]), 2, 1).metrics.meanLuma, 0)

// Numbers are strict and bounded. No inherited values or evaluation.
const limits = {
  exposure: [-5, 5], temperature: [-1, 1], tint: [-1, 1], contrast: [-1, 1],
  saturation: [0, 2], shadows: [-1, 1], highlights: [-1, 1], vignette: [0, 1],
  halation: [0, 1], grain: [0, 1], rolloff: [0, 1], seed: [0, 0xffffffff]
}
for (const [key, [min, max]] of Object.entries(limits)) {
  for (const bad of [false, null, '', '0', NaN, Infinity, undefined, min - 1, max + 1]) {
    assert.throws(() => validatePhoto({[key]: bad}), /photo/)
  }
  for (const value of [min, max]) assert.equal(validatePhoto({[key]: value})[key], value)
}
const options = Object.freeze({temperature: -0.5, exposure: 1, grain: 0.15, seed: 0})
assert.deepEqual(validatePhoto(validatePhoto(options)), validatePhoto(options))
assert.equal(validatePhoto(Object.create(null)).saturation, 1)
assert.equal(validatePhoto().seed, 1)
for (const bad of [[], null, 'x', {seed: 2.5}, {unknown: true}, {constructor: 2},
  JSON.parse('{"__proto__":{}}'), Object.create({exposure: 1})]) {
  assert.throws(() => validatePhoto(bad), /photo/)
}
assert.throws(() => validatePhoto({get tint() { throw new Error('getter called') }}), /photo.tint/)
for (const dims of [[0, 1], [1, 0], [1.5, 1], [1, 4097], [4097, 1], ['1', 1], [1, NaN]]) {
  assert.throws(() => processPhoto(strip, ...dims), /dimensions/)
}
for (const bad of [[], null, Uint8Array.of(1, 2, 3), new Uint16Array(4), strip]) {
  assert.throws(() => processPhoto(bad, 1, 1), /RGBA8/)
}

// One stop in linear light and independent warm/cool and tint axes.
assert.deepEqual(pixel(gray(128), {exposure: 1}), gray(176))
assert.deepEqual(pixel(gray(128), {exposure: -1}), gray(92))
const warm = pixel(gray(125), {temperature: 1}), cool = pixel(gray(125), {temperature: -1})
assert.ok(warm[0] > warm[1] && warm[1] > warm[2])
assert.ok(cool[0] < cool[1] && cool[1] < cool[2])
assert.ok(pixel(gray(125), {tint: 1})[1] < 125)
assert.ok(pixel(gray(125), {tint: -1})[1] > 125)
assert.deepEqual(pixel([255, 0, 0, 83], {saturation: 0}), [127, 127, 127, 83])
assert.ok(pixel([180, 90, 40, 240], {saturation: 1.3})[0] > 180)
assert.ok(pixel(gray(60), {contrast: 0.7})[0] < 60)
assert.ok(pixel(gray(180), {contrast: 0.7})[0] > 180)
assert.ok(pixel(gray(50), {shadows: 1})[0] > 50)
assert.ok(pixel(gray(210), {highlights: -1})[0] < 210)

// Monotonic luminance under all extreme combinations of the tonal controls.
for (const contrast of [-1, 1]) for (const shadows of [-1, 1]) for (const highlights of [-1, 1]) {
  const {data} = processPhoto(strip, 256, 1, {contrast, shadows, highlights, rolloff: 0.8})
  for (let k = 4; k < data.length; k += 4) {
    assert.ok(data[k] >= data[k - 4])
    assert.equal(data[k], data[k + 1])
    assert.equal(data[k], data[k + 2])
  }
}
const hard = processPhoto(strip, 256, 1, {exposure: 2})
const soft = processPhoto(strip, 256, 1, {exposure: 2, rolloff: 0.9})
assert.ok(soft.metrics.whitePixels < hard.metrics.whitePixels)
assert.ok(soft.metrics.clippedPixels < hard.metrics.clippedPixels)
assert.deepEqual(pixel(gray(75), {rolloff: 1}), gray(75))

const base = image(17, 17, gray(128)), original = base.slice()
const corners = processPhoto(base, 17, 17, {vignette: 0.75}).data
assert.equal(corners[4 * (8 * 17 + 8)], 128)
assert.ok(corners[0] < corners[4 * 8])
assert.equal(corners[0], corners.at(-4))
const noisy = processPhoto(base, 17, 17, {grain: 1, seed: 52}).data
assert.deepEqual(noisy, processPhoto(base, 17, 17, {grain: 1, seed: 52}).data)
assert.notDeepEqual(noisy, processPhoto(base, 17, 17, {grain: 1, seed: 53}).data)
assert.notDeepEqual(noisy, base)
for (let k = 0; k < noisy.length; k += 4) {
  assert.equal(noisy[k], noisy[k + 1])
  assert.equal(noisy[k], noisy[k + 2])
  assert.equal(noisy[k + 3], 255)
}
assert.deepEqual(base, original)

// Highlight scatter stays local, symmetric, warm and alpha-aware.
const center = 4 * (8 * 17 + 8)
const dark = image(17, 17, gray(0))
dark.set(gray(255), center)
const glow = processPhoto(dark, 17, 17, {halation: 1}).data
assert.ok(glow[center + 4] > glow[center + 5] && glow[center + 5] > glow[center + 6])
assert.equal(glow[center + 4], glow[center - 4])
assert.equal(glow[center + 4], glow[center + 17 * 4])
assert.equal(glow[0], 0)
assert.equal(glow[center], 255)
dark[center + 3] = 0
assert.deepEqual(processPhoto(dark, 17, 17, {halation: 1}).data, dark)
for (const [width, height] of [[1, 1], [1, 513], [516, 1], [513, 15], [2, 4096]]) {
  const even = image(width, height, gray(217))
  assert.deepEqual(processPhoto(even, width, height, {halation: 1}).data, even)
}
const full = Object.fromEntries(Object.entries(limits).map(([k, [, max]]) => [k, max]))
const graded = processPhoto(mixed, 3, 1, full)
assert.equal(graded.data[11], 42)
assert.deepEqual(graded.data.slice(4, 8), mixed.slice(4, 8))
assert.deepEqual(JSON.parse(JSON.stringify(graded.metrics)), graded.metrics)
console.log('Photo grading, exposure, halo, clipping, grain, limits and transparency OK')
