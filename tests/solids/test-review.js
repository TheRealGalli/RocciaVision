import assert from 'node:assert/strict'
import {run} from '../../engine/toolkit/continuity.js'
import {createReview} from '../../engine/solids/review.js'

const round = v => v == null ? null : Math.round(v * 100000) / 100000
const events = (items, key = 'index') => ({count: items.length, first: items.slice(0, 4).map(e => e[key])})
const rgb = (w, h, fn) => Array.from({length: w * h}, (_, i) => fn(i % w, Math.floor(i / w))).flat()
const rgba = frame => {
  const data = new Uint8ClampedArray(frame.length * 4 / 3)
  for (let k = 0, j = 0; k < frame.length; k += 3, j += 4) {
    data[j] = frame[k]; data[j + 1] = frame[k + 1]; data[j + 2] = frame[k + 2]; data[j + 3] = 255
  }
  return data
}
const grey = k => [k, k, k]

// For grids without spatial reduction the streaming result must agree
// with one invocation over the entire input, even near a window boundary.
function compare(frames, fps = 30, width = 1, height = 1) {
  const full = run({width, height, frames, fps, channels: 3})
  const review = createReview(width, height, fps, frames.length)
  frames.forEach((frame, i) => review.add(i, rgba(frame)))
  const short = review.finish()
  assert.deepEqual(short.cuts, events(full.cuts))
  assert.deepEqual(short.flashes, events(full.flashes, 'start'))
  assert.deepEqual(short.exposureJumps, events(full.exposureJumps))
  assert.deepEqual(short.freezes, {...events(full.freezes, 'start'),
    longestFrames: Math.max(0, ...full.freezes.map(f => f.endExclusive - f.start))})
  assert.equal(short.duplicates, full.duplicates)
  assert.equal(short.static, full.static)
  assert.equal(short.motion.comparable, full.motion.comparable)
  assert.equal(short.motion.meanActivity, round(full.motion.meanActivity))
  assert.equal(short.motion.peakActivity, round(full.motion.peakActivity))
  assert.deepEqual(short.motion.shifts, {...events(full.motion.shifts),
    ambiguous: full.motion.shifts.filter(f => f.ambiguous).length})
  assert.deepEqual(short.gridSeams, {measurable: full.blocking.measurable,
    count: full.blocking.indices.length, first: full.blocking.indices.slice(0, 4)})
  for (const [k, v] of Object.entries(full.exposure)) assert.equal(short.exposure[k], round(v))
  assert.equal(short.duration, round(full.duration))
  assert.ok(Buffer.byteLength(JSON.stringify(short)) < 2000)
  return short
}

for (const fps of [1, 6, 6.25, 23.976, 30, 60]) {
  const horizon = Math.floor(fps * 0.16 + 1e-10)
  for (const count of [2, 32, 33 + horizon, 34 + horizon, 65 + horizon, 132]) {
    compare(Array.from({length: count}, (_, i) => grey(
      i >= 32 && i < 32 + horizon ? 239 : i >= 65 && i < 67 ? 10 : 120)), fps)
  }
  compare(Array.from({length: 180}, (_, i) => grey(i % 2 ? 0 : 255)), fps)
}
const flash = compare(Array.from({length: 101}, (_, i) => grey(i >= 32 && i < 41 ? 255 : 0)), 60)
assert.deepEqual(flash.flashes, {count: 1, first: [32]})
assert.deepEqual(flash.freezes, {count: 2, first: [0, 41], longestFrames: 60})
assert.equal(flash.exposureJumps.count, 0)
const fixed = compare(Array.from({length: 154}, () => grey(113)))
assert.equal(fixed.static, true)
assert.equal(fixed.freezes.longestFrames, 154)
assert.equal(fixed.freezes.count, 1)
assert.equal(compare([grey(5), grey(235)], 5).limits.includes('flash-unmeasurable'), true)

const stripes = rgb(24, 4, x => grey(x >= 8 && x < 16 ? 222 : 22))
const inverse = stripes.map(x => 255 - x)
const cut = compare(Array.from({length: 86}, (_, i) => i < 32 ? stripes : inverse), 25, 24, 4)
assert.deepEqual(cut.cuts.first, [32])
assert.equal(cut.gridSeams.count, 86)
assert.equal(cut.pixelSeams.count, 86)
assert.equal(cut.pixelSeams.gridOnly.count, 0)
assert.equal(cut.pixelSeams.peak, round(200 / 255))

// Two gradual ramps align with the eighth and sixteenth cell boundaries
// on the 24-wide preview grid. Neither ramp is an abrupt block seam.
const ramp = x => Math.round(30 + 190 * Math.max(0, Math.min(1, (x - 73) / 12, (166 - x) / 12)))
const smooth = rgba(rgb(240, 32, x => grey(ramp(x))))
const real = rgba(rgb(240, 32, x => grey(Math.floor(x / 8) % 2 ? 240 : 10)))
const mixedReview = createReview(240, 32, 60, 87)
for (let i = 0; i < 87; i++) mixedReview.add(i, i === 32 || i === 64 ? real : smooth)
const mixedReport = mixedReview.finish()
assert.equal(mixedReport.gridSeams.count, 87)
assert.deepEqual(mixedReport.pixelSeams.gridOnly, {count: 85, first: [0, 1, 2, 3]})
assert.deepEqual(mixedReport.pixelSeams.first, [32, 64])
assert.equal(mixedReport.pixelSeams.count, 2)
assert.equal(mixedReport.pixelSeams.peak, round(230 / 255))
assert.ok(Buffer.byteLength(JSON.stringify(mixedReport)) < 2000)

// Detect repeated source seams even if the reduced grid aliases them.
for (const period of [4, 8, 16, 32]) {
  const horizontal = createReview(17, 256, 24, 1)
  horizontal.add(0, rgba(rgb(17, 256, (_, y) => grey(255 * (Math.floor(y / period) % 2)))))
  const probe = horizontal.finish().pixelSeams
  assert.equal(probe.measurable, true)
  assert.equal(probe.count, 1)
  assert.equal(probe.peak, 1)
}
const edge = createReview(4096, 1, 24, 1)
edge.add(0, rgba(rgb(4096, 1, x => grey(x < 2048 ? 0 : 255))))
assert.equal(edge.finish().pixelSeams.count, 0)
const lone = createReview(24, 1, 24, 1)
lone.add(0, rgba(rgb(24, 1, x => grey(x < 8 ? 0 : 255))))
assert.equal(lone.finish().pixelSeams.count, 0)
assert.ok(lone.finish().pixelSeams.peak > 0.04)
const shifts = compare(Array.from({length: 71}, (_, i) =>
  rgb(12, 12, (x, y) => grey(((x + i) * 157 + y * y * 123) % 256))), 30, 12, 12)
assert.equal(shifts.motion.shifts.count, 70)

// A caller may reuse a Buffer immediately after add(). The first sample
// and each alpha value must not be re-read after that call.
const input = Buffer.alloc(640 * 360 * 4)
const review = createReview(640, 360, 24, 3)
review.add(0, input)
input.fill(255)
review.add(1, input)
input.fill(0)
review.add(2, input)
const sample = review.finish()
assert.equal(sample.sampling.frameStep, 1)
assert.deepEqual(sample.sampling.grid, [24, 14])
assert.equal(sample.sampling.taps, 4)
assert.ok(sample.limits.includes('sparse-grid-may-miss-detail'))
assert.equal(sample.flashes.count, 1)
assert.equal(sample.exposure.mean, 0.33333)
assert.equal(sample.exposure.maxBlack, 1)
assert.equal(sample.exposure.maxWhite, 1)
assert.deepEqual(review.finish(), sample)
assert.throws(() => review.add(3, input), /review/)
const one = createReview(3, 1, 30, 1)
one.add(0, rgba([0, 0, 0, 255, 255, 255, 255, 0, 0]))
const single = one.finish()
assert.equal(single.static, null)
assert.equal(single.motion.meanActivity, null)
assert.equal(single.exposure.maxWhite, 0.33333)
assert.equal(single.exposure.maxBlack, 0.33333)
assert.equal(single.exposure.mean, 0.4042)
assert.equal(single.pixelSeams.measurable, false)
assert.ok(single.limits.includes('no-temporal-comparison'))

// Five minutes at 60 fps. Every transition is sampled and only four
// indices per kind survive. Reuse two pixels, no movie on disk.
const long = createReview(1, 1, 60, 18000)
const pair = [rgba(grey(0)), rgba(grey(255))]
for (let i = 0; i < 18000; i++) long.add(i, pair[i % 2])
const report = long.finish()
assert.equal(report.flashes.count, 8999)
assert.deepEqual(report.flashes.first, [1, 3, 5, 7])
assert.equal(report.exposureJumps.count, 1)
assert.ok(Buffer.byteLength(JSON.stringify(report)) < 2000)
assert.deepEqual(JSON.parse(JSON.stringify(report)), report)

for (const args of [[0, 1, 1, 1], [1, 4097, 1, 1], [2.4, 1, 1, 1], [1, 1, NaN, 1],
  [1, 1, 0, 1], [1, 1, 61, 1], [1, 1, 2, 18001], [1, 1, 2, 0], [1, 1, 2, 2.4]])
  assert.throws(() => createReview(...args), /review/)
const bad = createReview(1, 1, 24, 2)
for (const invalid of [null, [], new Uint16Array(4), new Uint8Array(3), new Uint8Array(5)])
  assert.throws(() => bad.add(0, invalid), /RGBA8/)
assert.throws(() => bad.add(1, pair[0]), /sequential/)
bad.add(0, pair[0])
assert.throws(() => bad.add(0, pair[1]), /sequential/)
assert.throws(() => bad.finish(), /incomplete/)
bad.add(1, pair[0])
assert.equal(bad.finish().static, true)
console.log('Streaming review, toolkit equivalence, boundary events and bounded summaries OK')
