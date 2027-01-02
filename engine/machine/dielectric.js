// Cell-centred, static linear isotropic dielectrics. SI units.
// Vacuum permittivity from https://physics.nist.gov/cuu/Constants/Table/allascii.txt
const EPS0 = 8.8541878188e-12
const MAX_CELLS = 16384

function check(ok, message) {
  if (!ok) throw new RangeError('dielectric: ' + message)
}

function data(obj, key) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  check(d?.enumerable && Object.hasOwn(d, 'value'), 'expected own JSON data at ' + key)
  return d.value
}

function list(a, min, max, label) {
  check(Array.isArray(a) && a.length >= min && a.length <= max &&
    Reflect.ownKeys(a).length === a.length + 1, label + ' must be a dense array of length ' + min + '..' + max)
  return Array.from({length: a.length}, (_, i) => data(a, i))
}

function magnitude(x, limit, unit) {
  check(Number.isFinite(x) && Math.abs(x) <= limit && (x === 0 || Math.abs(x) >= 1e-80),
    'expected a finite magnitude within 1e-80..' + limit + ' ' + unit + ' or zero')
  return x
}

// A face joins two half-cell capacitors in series. Missing neighbours
// are insulating (zero outward displacement flux). Store each face once.
function grid(shape, dx, epsilon) {
  const n = epsilon.length
  const left = new Uint16Array(3*n), right = new Uint16Array(3*n)
  const axis = new Uint8Array(3*n), cap = new Float64Array(3*n)
  const diag = new Float64Array(n)
  let count = 0, stride = 1
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < n; i++) {
      if (Math.floor(i / stride) % shape[k] === shape[k] - 1) continue
      const j = i + stride
      const c = 2 * EPS0 * dx / (1 / epsilon[i] + 1 / epsilon[j])
      left[count] = i
      right[count] = j
      axis[count] = k
      cap[count++] = c
      diag[i] += c
      diag[j] += c
    }
    stride *= shape[k]
  }
  function apply(v, out) {
    out.fill(0)
    for (let e = 0; e < count; e++) {
      const i = left[e], j = right[e]
      const q = cap[e] * (v[i] - v[j])
      out[i] += q
      out[j] -= q
    }
  }
  return {left, right, cap, count, axis, diag, apply}
}

// Jacobi-preconditioned conjugate gradients on the free subspace. At
// least one fixed potential removes the constant null mode. Check the
// true residual from face fluxes before accepting a recursive residual.
function solve(v, charge, free, {diag, apply}) {
  const n = v.length
  const r = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n)
  function residual() {
    apply(v, Ap)
    let peak = 0
    for (const i of free) {
      r[i] = charge[i] - Ap[i]
      peak = Math.max(peak, Math.abs(r[i]))
    }
    return peak
  }
  const initial = residual()
  const tolerance = initial * 1e-10
  const maxSteps = Math.min(2048, Math.floor(12000000 / n))
  let iterations = 0, peak = initial, previous = 0
  while (peak > tolerance && iterations < maxSteps) {
    let rho = 0
    for (const i of free) rho += r[i] * r[i] / diag[i]
    check(rho > 0 && Number.isFinite(rho), 'unstable residual, check units and material contrast')
    const beta = previous ? rho / previous : 0
    for (const i of free) p[i] = r[i] / diag[i] + beta * p[i]
    apply(p, Ap)
    let dot = 0
    for (const i of free) dot += p[i] * Ap[i]
    check(dot > 0 && Number.isFinite(dot), 'linear system lost positive definiteness')
    const alpha = rho / dot
    peak = 0
    for (const i of free) {
      v[i] += alpha * p[i]
      r[i] -= alpha * Ap[i]
      peak = Math.max(peak, Math.abs(r[i]))
    }
    iterations++
    previous = rho
    if (peak <= tolerance) {
      peak = residual()
      previous = 0
    }
  }
  check(peak <= tolerance, 'convergence not reached, reduce grid size or material contrast')
  return {iterations, initial}
}

/**
 * shape:[nx,ny,nz], x fastest i=x+nx*(y+ny*z), each side 1..256.
 * dx cell side in metres (1e-12..1e8), epsilonR per cell (1e-6..1e6).
 * charge in C per cell, fixed:[[cellIndex,volts],...] at cell centres.
 * An electrode supplies the difference between net and imposed charge.
 * E in V/m averages available face fields extrapolated into this material.
 * Energy in J uses face voltage drops, not the averaged field. Residual is
 * max free-cell charge mismatch in C, relative to the starting mismatch.
 * This closed voxel box does not approximate an open radiation boundary.
 */
export function dielectric(config) {
  const keys = ['shape', 'dx', 'epsilonR', 'fixed', 'charge']
  check(config && typeof config === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(config)) &&
    Reflect.ownKeys(config).every(k => keys.includes(k)), 'expected {shape,dx,epsilonR,fixed,charge}')
  const shape = list(data(config,'shape'), 3, 3, 'shape')
  check(shape.every(d => Number.isInteger(d) && d >= 1 && d <= 256), 'axis length must be 1..256')
  const n = shape[0] * shape[1] * shape[2]
  check(n <= MAX_CELLS, 'at most ' + MAX_CELLS + ' cells')
  const dx = data(config,'dx')
  check(Number.isFinite(dx) && dx >= 1e-12 && dx <= 1e8, 'dx must be in 1e-12..1e8 m')
  const epsilon = list(data(config,'epsilonR'), n, n, 'epsilonR')
  check(epsilon.every(x => Number.isFinite(x) && x >= 1e-6 && x <= 1e6), 'epsilonR must be in 1e-6..1e6')
  const charge = list(data(config,'charge'), n, n, 'charge')
  for (const q of charge) magnitude(q, 1e5, 'C')
  const pinned = new Uint8Array(n), v = new Float64Array(n), volts = Array(n)
  const fixed = list(data(config,'fixed'), 1, n, 'fixed').map(pair => {
    const [i, value] = list(pair, 2, 2, 'fixed entry')
    check(Number.isInteger(i) && i >= 0 && i < n && !pinned[i], 'invalid or duplicate fixed cell')
    pinned[i] = 1
    volts[i] = magnitude(value, 1e12, 'V')
    return i
  })

  const free = []
  for (let i = 0; i < n; i++) if (!pinned[i]) free.push(i)
  // Work relative to the first electrode to reduce loss from common offsets.
  const reference = volts[fixed[0]]
  for (const i of fixed) v[i] = volts[i] - reference
  const graph = grid(shape, dx, epsilon)
  const {iterations, initial} = solve(v, charge, free, graph)
  for (const i of free) volts[i] = v[i] + reference
  const net = new Float64Array(n)
  graph.apply(volts, net)
  let residual = 0
  for (const i of free) residual = Math.max(residual, Math.abs(net[i] - charge[i]))
  check(residual <= initial * 1e-9, 'voltage offset loses precision, shift the reference potential')
  const electrodes = fixed.map(i => [i, net[i] - charge[i]])
  let chargeBalance = 0
  for (const i of free) chargeBalance += charge[i]
  for (const i of fixed) chargeBalance += net[i]

  const E = Array.from({length:n}, () => [0,0,0])
  const neighbours = new Uint8Array(3*n)
  const {left, right, cap, count, axis} = graph
  let energy = 0
  for (let e = 0; e < count; e++) {
    const i = left[e], j = right[e], k = axis[e]
    const drop = volts[i] - volts[j]
    const flux = cap[e] * drop
    energy += 0.5 * flux * drop
    const displacement = flux / (dx * dx)
    E[i][k] += displacement / (EPS0 * epsilon[i])
    E[j][k] += displacement / (EPS0 * epsilon[j])
    neighbours[3*i+k]++
    neighbours[3*j+k]++
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) if (neighbours[3*i+k] === 2) E[i][k] *= 0.5
  check(Number.isFinite(energy), 'energy outside numeric range')
  return {volts, E, energy, electrodes, iterations, residual,
    relativeResidual: initial ? residual / initial : 0, chargeBalance}
}
