import { isProxy } from 'node:util/types'

function check(ok, message) {
  if (!ok) throw new RangeError('solid: ' + message)
}

function field(object, key) {
  const d = Object.getOwnPropertyDescriptor(object, key)
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) throw new TypeError('solid: expected JSON field ' + key)
  return d.value
}

function list(a, min, max, name) {
  check(!isProxy(a) && Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype &&
    a.length >= min && a.length <= max && Reflect.ownKeys(a).length === a.length + 1,
    `${name} requires a dense JSON array of length ${min === max ? min : min + '..' + max}`)
  for (let i = 0; i < a.length; i++) field(a, i)
  return a
}

function vectors(rows, count, name, valid) {
  list(rows, count, count, name).forEach((row, i) => {
    check(list(row, 3, 3, name).every(valid), `invalid ${name}[${i}] XYZ`)
  })
}

const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a]
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]

function tetra(nodes, ids, index) {
  const origin = nodes[ids[0]]
  const edges = ids.slice(1).map(id => nodes[id].map((x, i) => x - origin[i]))
  const length = Math.max(...edges.flat().map(Math.abs))
  check(length > 0 && Number.isFinite(length), `invalid size of cells[${index}]`)
  // Dimensionless gradients avoid cubing absolute lengths. Keep the signed
  // determinant for the inverse Jacobian, and its magnitude for integration.
  const [a,b,c] = edges.map(e => e.map(x => x / length))
  const det = dot(a, cross(b,c))
  check(Math.abs(det) > 1e-12, `degenerate tetrahedron at cells[${index}]`)
  const g = [cross(b,c), cross(c,a), cross(a,b)].map(v => v.map(x => x / det))
  g.unshift(g[0].map((x,i) => -x - g[1][i] - g[2][i]))
  return { ids, g, length, weight: length * Math.abs(det) / 6 }
}

// Diagonally scaled Cholesky on the unconstrained DOFs. A mechanism must
// fail even for zero loads. No artificial springs or diagonal regularization.
function solve(K, fixed, f) {
  const free = fixed.flatMap((locked, i) => locked ? [] : [i])
  const scale = free.map(i => Math.sqrt(K[i][i]))
  const L = free.map((_, i) => new Float64Array(i + 1))
  const y = new Float64Array(free.length)
  for (let i = 0; i < free.length; i++) {
    let rhs = f[free[i]] / scale[i]
    for (let j = 0; j <= i; j++) {
      let x = K[free[i]][free[j]] / scale[i] / scale[j]
      for (let k = 0; k < j; k++) x -= L[i][k] * L[j][k]
      if (i === j) {
        check(x > 1e-12 && Number.isFinite(x), 'singular or ill-conditioned stiffness, check fixed DOFs and mesh')
        L[i][i] = Math.sqrt(x)
        y[i] = rhs / L[i][i]
      } else {
        L[i][j] = x / L[j][j]
        rhs -= L[i][j] * y[j]
      }
    }
  }
  const u = new Float64Array(f.length)
  for (let i = free.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < free.length; j++) y[i] -= L[j][i] * y[j]
    y[i] /= L[i][i]
    u[free[i]] = y[i] / scale[i]
  }
  check(u.every(Number.isFinite), 'displacement outside numeric range (m)')
  return u
}

function stressAt({ ids, g, length }, u, lambda, mu) {
  const d = Array.from({ length: 3 }, () => [0,0,0])
  for (let a = 1; a < 4; a++) for (let i = 0; i < 3; i++) {
    const du = (u[3*ids[a]+i] - u[3*ids[0]+i]) / length
    for (let j = 0; j < 3; j++) d[i][j] += du * g[a][j]
  }
  const common = lambda * (d[0][0] + d[1][1] + d[2][2])
  const [xx,yy,zz] = d.map((row,i) => common + 2 * mu * row[i])
  const xy = mu * (d[0][1] + d[1][0])
  const yz = mu * (d[1][2] + d[2][1])
  const xz = mu * (d[0][2] + d[2][0])
  const vonMises = Math.hypot((xx-yy)/Math.SQRT2, (yy-zz)/Math.SQRT2, (zz-xx)/Math.SQRT2,
    Math.sqrt(3)*xy, Math.sqrt(3)*yz, Math.sqrt(3)*xz)
  check(Number.isFinite(vonMises), 'stress outside numeric range (Pa)')
  return { xx, yy, zz, xy, yz, xz, vonMises }
}

/**
 * Static, small-strain isotropic elasticity. One uniform material, E > 0 Pa,
 * -1 < nu < 0.5. Linear 4-node tetrahedra, constant stress (Pa) per cell.
 * World XYZ (+Y up), positions/displacements in m, forces/support reactions
 * in N. fixed[i][j] = true prescribes zero displacement. Zero-based indices.
 * Dense CPU solve: 4..128 nodes, 1..1024 cells. Requires a conforming mesh.
 * No contact, self-weight, plasticity or mesh intersection checks. Linear
 * tetrahedra may lock near incompressibility and over-stiffen bending.
 */
export function solid(config) {
  const keys = ['nodes', 'cells', 'young', 'poisson', 'fixed', 'forces']
  check(config && typeof config === 'object' && !isProxy(config) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(config)) &&
    Reflect.ownKeys(config).every(k => keys.includes(k)), 'expected JSON object with ' + keys.join(', '))
  const [nodes, cells, E, nu, fixed, forces] = keys.map(k => field(config, k))
  check(Number.isFinite(E) && E > 0, 'young must be positive and finite (Pa)')
  check(Number.isFinite(nu) && nu > -1 && nu < 0.5, 'poisson must be between -1 and 0.5, endpoints excluded')
  const mu = E / (2 * (1 + nu)), lambda = 2 * mu * nu / (1 - 2*nu)
  check(mu > 0 && Number.isFinite(mu) && Number.isFinite(lambda), 'elastic constants outside numeric range')
  const n = list(nodes, 4, 128, 'nodes').length
  vectors(nodes, n, 'nodes', Number.isFinite)
  vectors(forces, n, 'forces', Number.isFinite)
  vectors(fixed, n, 'fixed', x => typeof x === 'boolean')
  const seen = new Set(), used = new Set()
  const elements = list(cells, 1, 1024, 'cells').map((cell, index) => {
    const ids = list(cell, 4, 4, 'cell').slice()
    check(ids.every(i => Number.isInteger(i) && i >= 0 && i < n) && new Set(ids).size === 4,
      `cells[${index}] requires four distinct node indices in 0..${n-1}`)
    ids.sort((a,b) => a-b)
    const key = ids.join(',')
    check(!seen.has(key), `duplicate cells[${index}]`)
    seen.add(key)
    ids.forEach(i => used.add(i))
    return tetra(nodes, ids, index)
  })
  check(used.size === n, 'unused node in mesh')

  const K = Array.from({ length: 3*n }, () => new Float64Array(3*n))
  for (const { ids, g, weight } of elements) {
    // Each 3x3 block is the exact integral of B_a^T D B_b in N/m.
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const diagonal = mu * dot(g[a], g[b])
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        K[3*ids[a]+i][3*ids[b]+j] += weight * ((i === j ? diagonal : 0) +
          lambda * g[a][i] * g[b][j] + mu * g[a][j] * g[b][i])
      }
    }
  }
  const locked = fixed.flat(), f = forces.flat()
  const u = solve(K, locked, f)
  const reactions = K.map((row,i) => {
    let r = -f[i], scale = Math.abs(f[i])
    for (let j = 0; j < u.length; j++) {
      const term = row[j] * u[j]
      r += term
      scale += Math.abs(term)
    }
    check(Number.isFinite(r) && Number.isFinite(scale), 'reaction outside numeric range (N)')
    check(locked[i] || Math.abs(r) <= 1e-8 * scale, 'unbalanced free DOF, check mesh conditioning')
    return locked[i] && r !== 0 ? r : 0
  })
  const xyz = values => nodes.map((_, i) => [values[3*i], values[3*i+1], values[3*i+2]])
  return { displacements: xyz(u), reactions: xyz(reactions), stress: elements.map(e => stressAt(e, u, lambda, mu)) }
}
