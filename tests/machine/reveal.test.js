import test from 'node:test'
import assert from 'node:assert/strict'
import {compileReveal} from '../../engine/machine/reveal.js'

function cloud(points) {
  return Float32Array.from(points.flatMap(([x,y,z],i) =>
    [x,y,z,.75,0,1,0,.2,.3,.4,.5,i%7]))
}
const xyz = (a,i) => a.slice(12*i,12*i+3)
const model = cloud([[-2,-1,-0],[0,0,0],[1,1,3],[2,2,1]])

test('dispersed start, immutable RVP identities and bit-exact final frame', () => {
  const input = model.slice()
  const sample = compileReveal(input)
  const start = sample(0)
  assert.ok(start instanceof Float32Array)
  assert.equal(start.length, model.length)
  assert.deepEqual(input, model)
  input.fill(0)
  for (let i = 0; i < 4; i++) assert.notDeepEqual(xyz(start,i), xyz(model,i))
  for (const t of [0,.3,.5,.75,1]) {
    const pose = sample(t)
    for (let i = 0; i < model.length; i += 12)
      assert.deepEqual(pose.slice(i+3,i+12), model.slice(i+3,i+12))
  }
  assert.deepEqual(new Uint32Array(sample(1).buffer), new Uint32Array(model.buffer))
})

test('same seed and progress survive arbitrary seeks and changes to returned buffers', () => {
  const opts = {seed: 0, axis: [1,2,-3], dispersion: 2, thickness: 4}
  const sample = compileReveal(model, opts)
  const pose = sample(.43), saved = pose.slice()
  sample(.9); sample(0); sample(.43).fill(0)
  assert.deepEqual(pose, saved)
  assert.deepEqual(sample(.43), saved)
  assert.deepEqual(compileReveal(model, opts)(.43), saved)
  assert.notDeepEqual(compileReveal(model, {...opts, seed: 1})(.43), saved)
  assert.deepEqual(compileReveal(model, {...opts, axis: [2,4,-6]})(.43), saved)
})

test('arbitrary axis and reverse direction settle opposite ends first', () => {
  const line = cloud([[-1,-2,2],[0,0,0],[1,2,-2]])
  for (const sign of [1,-1]) {
    const sample = compileReveal(line, {axis: [sign,2*sign,-2*sign], thickness: 1})
    const first = sign === 1 ? 0 : 2
    assert.deepEqual(xyz(sample(.5),first), xyz(line,first))
    assert.deepEqual(xyz(sample(.5),2-first), xyz(sample(0),2-first))
    const [x,y,z] = xyz(sample(.5),1)
    assert.ok(Math.abs(x+2*y-2*z) < 1e-6)
  }
})

test('two distinct rings travel on the sweep plane, including for a flat cloud', () => {
  const flat = cloud(Array.from({length: 64}, () => [0,0,0]))
  const sample = compileReveal(flat, {axis: [0,0,1], thickness: 10, dispersion: 10})
  for (const t of [.45,.5,.55]) {
    const pose = sample(t), radii = new Set()
    for (let i = 0; i < 64; i++) {
      const [x,y,z] = xyz(pose,i)
      assert.ok(Math.abs(z-(t-.5)*10) < 1e-6)
      radii.add(Math.hypot(x,y).toFixed(2))
    }
    assert.equal(radii.size, 2)
  }
})

test('continuous capture, ring travel and release at all boundaries', () => {
  const sample = compileReveal(cloud([[0,-1,0],[0,0,0],[0,1,0]]), {thickness: 2, dispersion: 2})
  for (const t of [0,.25,.45,.55,.75,1]) {
    const a = sample(Math.max(0,t-1e-6)), b = sample(Math.min(1,t+1e-6))
    for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i]-b[i]) < 1e-4)
  }
})

test('bounded finite coordinates at RVP limits, singleton and zero initial scatter', () => {
  const extreme = cloud([[-900,900,900],[900,-900,-900]])
  const sample = compileReveal(extreme, {axis: [1e308,1e308,0], thickness: 3600, dispersion: 3600, seed: 0xffffffff})
  for (let i = 0; i <= 20; i++) assert.ok(sample(i/20).every(v => Math.abs(v) <= 900))
  const one = cloud([[1,2,3]])
  assert.deepEqual(compileReveal(one, {dispersion: 0})(0), one)
  assert.deepEqual(compileReveal(one)(1), one)
})

test('reject malformed cloud, options, accessors and progress', () => {
  for (const bad of [[], new Float32Array(), new Float32Array(11), cloud([[901,0,0]]), model.slice().fill(NaN,8,9)])
    assert.throws(() => compileReveal(bad), /compileReveal/)
  for (const opts of [null, [], {extra: 1}, {axis: [0,0,0]}, {axis: [1,,2]}, {axis: [1,2,3,4]},
    {axis: [1,2,Infinity]}, {axis: 'y'}, {thickness: 0}, {dispersion: -1}, {seed: -1}, {seed: 1.1},
    {seed: 2**32}, {dispersion: '2'}, {seed: undefined}, {get seed() { throw Error('unreachable') }}])
    assert.throws(() => compileReveal(model, opts), /compileReveal/)
  const sample = compileReveal(model)
  for (const p of [-.01,1.01,NaN,null,'0',Infinity]) assert.throws(() => sample(p), /progress/)
})
