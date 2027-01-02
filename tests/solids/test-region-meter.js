import assert from 'node:assert/strict'
import {createReview} from '../../engine/solids/review.js'

const round = v => Math.round(v * 100000) / 100000
const peak = (value, frame = 0, fps = 30) => ({value, frame, seconds: round(frame / fps)})
const black = peak(0)
const checkSize = report => assert.ok(Buffer.byteLength(JSON.stringify(report)) < 2000)

// One moving light crosses both window boundaries. Ties keep the earlier
// observation, independently of fps, index and reuse of the source buffer.
const fps = 23.976, frames = 92
const review = createReview(6, 6, fps, frames)
const rgba = Buffer.alloc(6 * 6 * 4)
const indices = [0, 1, 25, 32, 33, 36, 64, 65, 90]
for (let frame = 0; frame < frames; frame++) {
  rgba.fill(0)
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
    const zone = Math.floor(y / 2) * 3 + Math.floor(x / 2)
    if (frame === indices[zone] || frame === 91) {
      const p = (6 * y + x) * 4
      rgba.fill((zone + 1) * 25, p, p + 3)
    }
  }
  review.add(frame, rgba)
}
rgba.fill(255)
const report = review.finish()
assert.deepEqual(report.regions, {grid:[3,3], metric:'mean-luma-RGB8',
  peaks:indices.map((frame, i) => peak(round((i + 1) * 25 / 255), frame, fps))})
checkSize(report)
assert.equal(review.finish(), report)

// Uneven zones, one still. Red, green and blue have different coded luma.
// The central zone covers two of the four columns. Alpha is ignored.
const still = createReview(4, 1, 30, 1)
still.add(0, Uint8Array.of(255,0,0,0, 0,255,0,255, 0,0,0,0, 0,0,255,127))
assert.deepEqual(still.finish().regions, {grid:[3,1], metric:'mean-luma-RGB8',
  peaks:[peak(.2126), peak(.7152 / 2), peak(.0722)]})

// Four taps per cell rounded first. One bright tap amongst 4*8*8 in the
// north-west zone raises the mean only by (round(255/4)/255)/64.
const sparse = createReview(48, 48, 30, 2)
const dots = new Uint8ClampedArray(48 * 48 * 4)
sparse.add(0, dots)
dots.fill(255, 0, 3)
sparse.add(1, dots)
assert.deepEqual(sparse.finish().regions.peaks, [peak(round(64 / (255 * 64)), 1), ...Array(8).fill(black)])

// An extreme crop reduces 1x4096 to 1x24 cells. No empty regions.
const strip = createReview(1, 4096, 30, 1)
strip.add(0, new Uint8Array(4096 * 4))
assert.deepEqual(strip.finish().regions, {grid:[1,3], metric:'mean-luma-RGB8',peaks:Array(3).fill(black)})
checkSize(strip.finish())
console.log('Regional RGB8 exposure peaks, ties, grid edges and bounded summaries OK')
