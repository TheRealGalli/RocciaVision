import test from 'node:test'
import assert from 'node:assert/strict'
import { solid } from '../../engine/machine/solid.js'

const zero = [0,0,0]
const sample = () => ({
  nodes: [[0,0,0], [1,0,0], [0,1,0], [0,0,1]],
  cells: [[0,1,2,3]], young: 1e6, poisson: 0.25,
  fixed: [[true,true,true], [false,true,true], [false,false,true], [false,false,false]],
  forces: [[0,0,0], [0,0,0], [0,0,0], [0,0,10]]
})
function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
}
function vector(actual, expected, tolerance) {
  assert.equal(actual.length, 3)
  expected.forEach((value,i) => near(actual[i], value, tolerance))
}

test('trazione monoassiale e contrazione di Poisson su tetraedro unitario', () => {
  const input = sample()
  const original = structuredClone(input)
  const { displacements, reactions, stress } = solid(input)
  // V=1/6 m³, grad N3 = [0,0,1] / m, F3z=10 N implies sigma_zz=60 Pa.
  const expected = [zero, [-15e-6,0,0], [0,-15e-6,0], [0,0,60e-6]]
  expected.forEach((v,i) => vector(displacements[i], v, 1e-16))
  reactions.forEach((v,i) => vector(v, i === 0 ? [0,0,-10] : zero))
  near(stress[0].zz, 60)
  near(stress[0].vonMises, 60)
  for (const key of ['xx','yy','xy','xz','yz']) near(stress[0][key], 0)
  assert.deepEqual(input, original)
})

test('ordine inverso della cella e determinismo a parità di dati', () => {
  const input = sample()
  const result = solid(input)
  assert.deepEqual(solid(input), result)
  input.cells = [[3,1,2,0]]
  assert.deepEqual(solid(input), result)
  // Negative Jacobian even in canonical node order.
  input.nodes[3][2] = -1
  const reflected = solid(input)
  near(reflected.stress[0].zz, -60)
  near(reflected.stress[0].vonMises, 60)
  vector(reflected.displacements[3], [0,0,60e-6], 1e-16)
})

test('taglio puro, modulo di taglio e reazioni che bilanciano il momento', () => {
  const input = sample()
  input.forces[3] = [10,0,0]
  const { displacements, reactions, stress } = solid(input)
  vector(displacements[3], [60/400000,0,0], 1e-16)
  near(stress[0].xz, 60)
  near(stress[0].vonMises, 60 * Math.sqrt(3))
  vector(reactions[0], [-10,0,-10])
  vector(reactions[1], [0,0,10])
})

test('compressione idrostatica con von Mises nullo', () => {
  const input = sample()
  input.forces = [zero, [-10,0,0], [0,-10,0], [0,0,-10]]
  const { stress: [s], displacements } = solid(input)
  for (const key of ['xx','yy','zz']) near(s[key], -60)
  near(s.vonMises, 0)
  near(displacements[1][0], -30e-6, 1e-16)
})

test('campo affine su cubo traslato di lato 2 m, sei celle assemblate', () => {
  const corners = Array.from({ length: 8 }, (_,i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1])
  const input = {
    ...sample(),
    nodes: corners.map(row => row.map(x => 2*x + 7)),
    cells: [[0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7]],
    fixed: corners.map(row => row.map(x => x === 0)),
    // Uniform traction 15 Pa on two triangles of area 2 m² each.
    forces: [0,20,0,10,0,10,0,20].map(f => [f,0,0])
  }
  const { stress, displacements, reactions } = solid(input)
  assert.equal(stress.length, 6)
  for (const s of stress) {
    near(s.xx, 15)
    near(s.vonMises, 15)
    for (const key of ['yy','zz','xy','xz','yz']) near(s[key], 0)
  }
  corners.forEach(([x,y,z],i) => {
    vector(displacements[i], [30e-6*x, -7.5e-6*y, -7.5e-6*z], 1e-16)
    vector(reactions[i], [[-20,0,-10,0,-10,0,-20,0][i],0,0])
  })
})

test('forze applicate ai vincoli con tutti i gradi di libertà bloccati', () => {
  const input = sample()
  input.fixed = input.nodes.map(() => [true,true,true])
  const result = solid(input)
  assert.deepEqual(result.displacements, [zero,zero,zero,zero])
  assert.deepEqual(result.reactions, [zero,zero,zero,[0,0,-10]])
  assert.equal(result.stress[0].vonMises, 0)
})

test('rifiuta modi rigidi, nodi isolati, celle duplicate, degeneri e indici errati', () => {
  const input = sample()
  assert.throws(() => solid({ ...input, fixed: input.nodes.map(() => [false,false,false]) }), /singular/)
  for (const cells of [[], [[0,1,2,2]], [[0,1,2,4]], [[0,1,2,'3']], [[0,1,2,3],[1,0,2,3]]]) {
    assert.throws(() => solid({ ...input, cells }), /cell/)
  }
  input.nodes.push([2,2,0])
  input.fixed.push([true,true,true])
  input.forces.push(zero)
  assert.throws(() => solid(input), /unused/)
  input.cells.push([0,1,2,4])
  assert.throws(() => solid(input), /degenerate/)
})

test('schema JSON chiuso, proprietà finite, intervalli fisici e limite CPU', () => {
  for (const patch of [{ unknown: true }, { young: 0 }, { young: '100' }, { poisson: -1 },
    { poisson: 0.5 }, { poisson: NaN }, { nodes: Array(129).fill(zero) },
    { cells: Array(1025).fill([0,1,2,3]) }, { forces: Array(4).fill([0,Infinity,0]) },
    { forces: [zero,zero,zero,[0,,0]] }, { fixed: Array(4).fill([0,1,1]) }]) {
    assert.throws(() => solid({ ...sample(), ...patch }), /solid/)
  }
  const invalid = { ...sample(), get young() { assert.fail('getter called') } }
  assert.throws(() => solid(invalid), /JSON field young/)
  const hidden = sample()
  hidden.cells[0][0] = { valueOf() { assert.fail('coercion') } }
  assert.throws(() => solid(hidden), /indices/)
})
