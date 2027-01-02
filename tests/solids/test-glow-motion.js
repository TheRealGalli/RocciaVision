import assert from 'node:assert/strict'
import {processPhoto} from '../../engine/solids/photo.js'

// Remove the bright source itself when measuring the scattered red light.
// The halo centroid should track each step even below the blur grid pitch.
function point(w, h, x, y) {
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let k = 3; k < rgba.length; k += 4) rgba[k] = 255
  const source = 4 * (w * y + x)
  rgba.fill(255, source, source + 4)
  const {data} = processPhoto(rgba, w, h, {halation: 1})
  assert.equal(data[source], 255)
  let total = 0, dx = 0, dy = 0
  for (let k = 0; k < data.length; k += 4) {
    if (k === source || !data[k]) continue
    const index = k / 4
    total += data[k]
    dx += data[k] * (index % w - x)
    dy += data[k] * (Math.floor(index / w) - y)
  }
  assert.ok(total > 0)
  return {x: x + dx / total, y: y + dy / total, total, data}
}

const samples = []
for (let x = 278; x <= 281; x++) {
  const glow = point(560, 640, x, 320)
  assert.ok(Math.abs(glow.x - x) < 0.05)
  assert.ok(Math.abs(glow.y - 320) < 0.05)
  samples.push(glow.data[4 * (320 * 560 + 273)])
}
// The old box average produced 4,4,2,2 at this fixed sensor pixel.
assert.ok(samples[0] > samples.at(-1))
for (let i = 1; i < samples.length; i++) {
  const drop = samples[i - 1] - samples[i]
  assert.ok(drop >= 0 && drop <= 1, 'Temporal jump: ' + samples)
}

for (const [w, h] of [[520, 34], [34, 520], [1026, 35], [35, 1026], [513, 35]]) {
  const horizontal = w > h
  const cx = Math.floor(w / 2), cy = Math.floor(h / 2)
  const totals = []
  for (let d = -2; d <= 2; d++) {
    const x = horizontal ? cx + d : cx, y = horizontal ? cy : cy + d
    const glow = point(w, h, x, y)
    assert.ok(Math.abs(glow.x - x) < 0.1)
    assert.ok(Math.abs(glow.y - y) < 0.1)
    totals.push(glow.total)
  }
  assert.ok(Math.max(...totals) / Math.min(...totals) < 1.05)
}

// A shortened final cell must not amplify a highlight at the right edge.
const left = point(513, 35, 0, 17)
const right = point(513, 35, 512, 17)
assert.equal(left.total, right.total)
assert.ok(Math.abs(left.x + right.x - 512) < 1e-6)
console.log('Moving glow, symmetry and per-pixel changes OK', samples)
