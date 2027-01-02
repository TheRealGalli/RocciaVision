// Quasistatic axial springs in right-handed XYZ (+Y up). Nodes and prescribed
// displacement increments in m, area in m², young/strength in Pa, toughness
// in J/m². All energies in J. No inertia, bending, contact or load redistribution.
const fields = new Set(['nodes', 'bonds', 'frames', 'area', 'young', 'strength', 'toughness'])

function finite(x, label) {
  if (!Number.isFinite(x)) throw new RangeError(label + ' must be finite')
  return x
}

function positive(x, label) {
  if (finite(x, label) <= 0) throw new RangeError(label + ' must be positive')
  return x
}

function data(obj, key, label) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) throw new TypeError(label + ' expected JSON data')
  return d.value
}

function list(a, label, min, max = min) {
  if (!Array.isArray(a) || a.length < min || a.length > max || Reflect.ownKeys(a).length !== a.length + 1) {
    throw new TypeError(label + ' expected a dense array of length ' + min + '..' + max)
  }
  return Array.from({ length: a.length }, (_, i) => data(a, i, label))
}

function xyz(a, label) {
  return list(a, label, 3).map(x => finite(x, label))
}

// Rationalize the extension for small increments: subtracting two almost
// equal lengths can otherwise lose the entire tensile strain.
function axialStrain(rest, length, u, v) {
  const x = v[0] - u[0], y = v[1] - u[1], z = v[2] - u[2]
  const current = Math.hypot(rest[0] + x, rest[1] + y, rest[2] + z)
  if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > length * 0.1) {
    return (current - length) / length
  }
  const a = x / length, b = y / length, c = z / length
  return (a * (2 * (rest[0] / length) + a) + b * (2 * (rest[1] / length) + b) +
    c * (2 * (rest[2] / length) + c)) / (1 + current / length)
}

// Union by size. Traverse nodes in index order for stable groups, including singletons.
function islands(count, bonds) {
  const parent = new Int32Array(count).fill(-1)
  function root(i) {
    while (parent[i] >= 0) i = parent[i]
    return i
  }
  for (const bond of bonds) {
    if (bond.broken) continue
    let a = root(bond.a), b = root(bond.b)
    if (a === b) continue
    if (parent[a] > parent[b]) [a, b] = [b, a]
    parent[a] += parent[b]
    parent[b] = a
  }
  const groups = new Map()
  for (let i = 0; i < count; i++) {
    const key = root(i)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(i)
  }
  return [...groups.values()]
}

export function fracture(config) {
  if (!config || typeof config !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(config))) {
    throw new TypeError('fracture expects a JSON object')
  }
  const input = Object.create(null)
  for (const key of Reflect.ownKeys(config)) {
    if (!fields.has(key)) throw new TypeError('fracture unknown field ' + String(key))
    input[key] = data(config, key, 'fracture.' + key)
  }
  const area = positive(input.area, 'area (m²)')
  const young = positive(input.young, 'young (Pa)')
  const strength = positive(input.strength, 'strength (Pa)')
  const surface = positive(positive(input.toughness, 'toughness (J/m²)') * area, 'surface energy')
  const nodes = list(input.nodes, 'nodes', 1, 4096).map((v, i) => xyz(v, 'nodes[' + i + ']'))
  const n = nodes.length
  const increments = list(input.frames, 'frames', 0, 4096)
  const pairs = list(input.bonds, 'bonds', 0, 16384)
  if ((n + pairs.length) * increments.length > 1000000) {
    throw new RangeError('fracture exceeds 1000000 node and bond samples')
  }

  const seen = new Set()
  const bonds = pairs.map((pair, i) => {
    const label = 'bonds[' + i + ']'
    const [a, b] = list(pair, label, 2)
    if (a === b || ![a, b].every(id => Number.isInteger(id) && id >= 0 && id < n)) {
      throw new RangeError(label + ' needs two distinct node indices in range')
    }
    const key = Math.min(a, b) * n + Math.max(a, b)
    if (seen.has(key)) throw new RangeError(label + ' duplicate bond')
    seen.add(key)
    const rest = nodes[b].map((x, k) => x - nodes[a][k])
    const length = positive(Math.hypot(...rest), label + ' rest length')
    // U = E A L strain² / 2. Both tensile stress and surface energy must suffice.
    const scale = positive(0.5 * young * area * length, label + ' energy scale')
    const limit = positive(Math.max(strength / young, Math.sqrt(surface / scale)), label + ' fracture strain')
    const loss = positive(Math.max(surface, scale * (strength / young) ** 2), label + ' rupture energy')
    return { a, b, rest, length, scale, limit, loss, broken: false }
  })

  let dissipated = 0
  const displacement = nodes.map(() => [0, 0, 0])
  const broken = []
  const frames = increments.map((step, index) => {
    const label = 'frames[' + index + ']'
    const positions = list(step, label, n).map((v, i) => xyz(v, label + '[' + i + ']').map((x, k) => {
      const u = displacement[i]
      u[k] = finite(u[k] + x, label + ' displacement')
      return finite(nodes[i][k] + u[k], label + ' position')
    }))
    let elastic = 0
    const newlyBroken = []
    for (let i = 0; i < bonds.length; i++) {
      const bond = bonds[i]
      if (bond.broken) continue
      const { a, b, rest, length, scale, limit, loss } = bond
      const strain = finite(axialStrain(rest, length, displacement[a], displacement[b]), label + ' strain')
      if (strain >= limit * (1 - 4 * Number.EPSILON)) {
        // Stop storing work at first crossing, not at the overshot endpoint.
        bond.broken = true
        broken.push(i)
        newlyBroken.push(i)
        dissipated = finite(dissipated + loss, label + ' dissipation')
      } else {
        elastic = finite(elastic + scale * strain ** 2, label + ' elastic energy')
      }
    }
    // Cumulative prescribed work, including energy returned on unloading.
    const work = finite(elastic + dissipated, label + ' work')
    return { nodes: positions, newlyBroken, broken: broken.slice(), elastic, dissipated, work,
      groups: islands(n, bonds) }
  })
  return { frames, groups: frames.at(-1)?.groups ?? islands(n, bonds), broken, dissipated }
}
