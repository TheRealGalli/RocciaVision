import { validateJSON } from './assembly/json.js'
import { parameters } from './assembly/params.js'
import { primitive } from './assembly/primitive.js'
import { pattern } from './assembly/pattern.js'
import { apply, multiply, degrees, axisAngle, alignY, euler } from './assembly/rotation.js'
import { pipe } from './assembly/pipe.js'
import { lathe } from './assembly/lathe.js'
import { sleeve } from './assembly/sleeve.js'
import { bounds } from './assembly/bounds.js'
import { verify } from './assembly/checks.js'
import { joint } from './assembly/joint.js'
import { asSolids, bridgeSize } from './assembly/bridge.js'

export const info = {
  description: 'Compone solidi parametrici, giunti, istanze, profili torniti e tubi. Verifica ingombri, distanze e assi. Scena solids facoltativa.',
  example: {
    unit: 'mm', params: { wheel: 20 },
    modules: { roller: [
      { id: 'rim', shape: 'cylinder', size: ['$wheel', 6, '$wheel'] },
      { id: 'pin', shape: 'cylinder', size: [4, 12, 4], material: 'steel' }
    ] },
    objects: [{ id: 'pair', use: 'roller', rotation: [90, 0, 0], material: 'rubber',
      repeat: { count: 2, step: [30, 0, 0] } }],
    checks: [{ kind: 'coaxial', a: 'pair[0]/rim', b: 'pair[0]/pin' }]
  }
}

const zero = [0, 0, 0]
const identity = euler(zero)
const add = (a, b) => a.map((n, k) => n + b[k])
const sub = (a, b) => a.map((n, k) => n - b[k])
const local = ['id','center','rotation','axis','angle','pivot','repeat','material','joint']
const shapes = {
  lathe: ['profile','slices'], pipe: ['path','radius','ends'],
  sleeve: ['innerRadius','outerRadius','height','segments']
}
const cap = 2048

function requireValue(ok, message) {
  if (!ok) throw new RangeError('assembly: ' + message)
}

function fields(data, keys, where) {
  requireValue(data && typeof data === 'object' && !Array.isArray(data), where + ' richiede un oggetto')
  if (keys) for (const key of Object.keys(data))
    requireValue(keys.includes(key), where + '.' + key + ' non ammesso')
}

function name(value, where) {
  requireValue(typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(value),
    where + ' richiede un nome di 1–48 caratteri con lettera iniziale')
  return value
}

function bounded(n, where) {
  requireValue(Math.abs(n) <= 1e6, where + ' supera ±1000000')
  return n || 0
}

// Compile the acyclic module graph once. Counts include nested repetitions,
// so even a short recipe expanding exponentially fails before flattening.
export function run(input) {
  validateJSON(input)
  fields(input, ['unit','params','modules','objects','checks','solids'], 'input')
  const { unit = 'm', modules = {}, checks = [], solids = false } = input
  requireValue(typeof solids === 'boolean', 'solids richiede true o false')
  requireValue(['mm','cm','m'].includes(unit), 'unit deve essere mm, cm o m')
  fields(modules, null, 'modules')
  requireValue(Object.keys(modules).length <= 64, 'massimo 64 moduli')
  const value = parameters(input.params)
  const vec = (v, label, n = 3) => {
    requireValue(Array.isArray(v) && v.length === n, label + ' richiede ' + n + ' numeri')
    return v.map(t => bounded(value(t, label), label))
  }
  const lookup = new Map(), pending = new Set()
  function resolve(key) {
    name(key, 'use')
    requireValue(Object.hasOwn(modules, key), 'modulo sconosciuto ' + key)
    requireValue(!pending.has(key), 'ciclo nel modulo ' + key)
    if (!lookup.has(key)) {
      pending.add(key)
      lookup.set(key, compile(modules[key], 'modules.' + key))
      pending.delete(key)
    }
    return lookup.get(key)
  }
  function compile(nodes, label) {
    requireValue(Array.isArray(nodes) && nodes.length && nodes.length <= cap, label + ' richiede 1..2048 nodi')
    const seen = new Set()
    let count = 0, depth = 0
    const list = nodes.map((node, i) => {
      const where = label + '[' + i + ']'
      fields(node, null, where)
      const id = name(node.id, where + '.id')
      requireValue(!seen.has(id), 'id duplicato ' + id + ' in ' + label)
      seen.add(id)
      const { shape, material, repeat, angle, axis } = node
      if (material !== undefined) requireValue(typeof material === 'string' && material.trim() &&
        material.length <= 64 && !/[\x00-\x1f]/.test(material), where + '.material richiede un nome breve')
      const at = vec(node.center === undefined ? zero : node.center, where + '.center')
      const pivot = vec(node.pivot === undefined ? zero : node.pivot, where + '.pivot')
      let matrix = identity
      if (axis !== undefined || angle !== undefined) {
        requireValue(node.rotation === undefined && axis !== undefined, where + ' richiede axis senza rotation')
        const v = vec(axis, where + '.axis')
        matrix = angle === undefined ? alignY(v) : axisAngle(v, bounded(value(angle), 'angle'))
      } else if (node.rotation !== undefined) matrix = euler(vec(node.rotation, where + '.rotation'))
      const origin = add(at, sub(pivot, apply(matrix, pivot)))
      const drive = node.joint === undefined ? null : joint(node.joint, where, value, vec)
      let copies
      if (repeat !== undefined) {
        fields(repeat, ['count','step','axis','angle'], where + '.repeat')
        const spec = { ...repeat, count: value(repeat.count, 'repeat.count') }
        for (const k of ['axis','step']) if (k in spec) spec[k] = vec(spec[k], 'repeat.' + k)
        if ('angle' in spec) spec.angle = value(spec.angle, 'repeat.angle')
        copies = pattern(spec)
      } else copies = pattern()
      let children, parts, innerRadius, deviation = 0
      if (node.use !== undefined) {
        fields(node, [...local,'use'], where)
        children = resolve(node.use)
      } else if (node.children !== undefined) {
        fields(node, [...local,'children'], where)
        children = compile(node.children, where + '.children')
      } else {
        requireValue(typeof shape === 'string', where + ' richiede shape, children o use')
        const extra = Object.hasOwn(shapes, shape) ? shapes[shape] : ['size']
        fields(node, [...local,'shape',...extra], where)
        if (shape === 'lathe') {
          requireValue(Array.isArray(node.profile) && node.profile.length <= 65, where + '.profile non valido')
          const profile = node.profile.map(p => vec(p, 'profile', 2))
          const slices = node.slices === undefined ? 4 : value(node.slices, 'slices')
          parts = lathe(profile, slices)
          for (let j = 1; j < profile.length; j++)
            deviation = Math.max(deviation, Math.abs(profile[j][1] - profile[j-1][1]) / (2 * slices))
        } else if (shape === 'pipe') {
          requireValue(Array.isArray(node.path) && node.path.length <= 129, where + '.path non valido')
          parts = pipe(node.path.map(p => vec(p, 'path')), value(node.radius, 'radius'), node.ends)
        } else if (shape === 'sleeve') {
          innerRadius = value(node.innerRadius,'innerRadius')
          const ring = sleeve(innerRadius, value(node.outerRadius,'outerRadius'),
            value(node.height,'height'), node.segments === undefined ? 24 : value(node.segments,'segments'))
          parts = ring.parts
          deviation = ring.deviation
        } else parts = [{ shape, size: vec(node.size, where + '.size'), center: zero }]
        for (const part of parts) {
          part.volume = primitive(part.shape, part.size)
          part.matrix ??= part.axis ? alignY(part.axis) : identity
        }
      }
      count += copies.length * (children ? children.count : parts.length)
      depth = Math.max(depth, 1 + (children?.depth ?? 0))
      requireValue(count <= cap && depth <= 16, label + ' supera 2048 solidi o 16 livelli')
      return { id, origin, matrix, copies, indexed: repeat !== undefined, children, parts, material, shape, deviation, innerRadius, drive }
    })
    return { list, count, depth }
  }

  for (const key of Object.keys(modules)) resolve(key)
  const root = compile(input.objects, 'objects')
  requireValue(!solids || root.count <= 512, 'solids richiede al massimo 512 oggetti espansi')
  const objects = [], warnings = new Set(), sleeves = new Map()
  const joints = []
  const min = [Infinity, Infinity, Infinity], max = min.map(() => -Infinity)
  let volumeSum = 0, maxRadialError = 0
  function emit(group, parent, offset, prefix, inherited) {
    for (const node of group.list) for (const [i, copy] of node.copies.entries()) {
      const id = prefix + node.id + (node.indexed ? '[' + i + ']' : '')
      const material = node.material ?? inherited
      const basis = copy.angle ? multiply(parent, axisAngle(copy.axis, copy.angle)) : parent
      let M = multiply(basis, node.matrix)
      let pos = add(offset, add(apply(parent, copy.offset), apply(basis, node.origin)))
      if (node.drive) {
        requireValue(joints.length < 512, 'massimo 512 giunti espansi')
        const { kind, axis, pivot, value, limits, shift, matrix } = node.drive
        joints.push({ id, kind, value, unit:kind === 'revolute' ? 'deg' : unit,
          axis:apply(M,axis).map(n => n || 0), pivot:add(pos,apply(M,pivot)),
          limits:limits ? [...limits] : null })
        pos = add(pos,apply(M,shift))
        M = multiply(M,matrix)
      }
      if (node.children) {
        emit(node.children, M, pos, id + '/', material)
        continue
      }
      if (node.shape === 'lathe' && node.deviation) warnings.add('lathe: tratti conici approssimati da fasce cilindriche')
      if (node.shape === 'sleeve') {
        warnings.add('sleeve: anello poligonale con settori sovrapposti')
        sleeves.set(id, {center:pos, radius:node.innerRadius, height:node.parts[0].size[1],
          axis:apply(M,[0,1,0]), normals:node.parts.map(p => apply(M,apply(p.matrix,[1,0,0])))})
      }
      if (node.shape === 'pipe') warnings.add('pipe: solidi pieni, raccordi sferici sovrapposti dove presenti')
      maxRadialError = Math.max(maxRadialError, node.deviation)
      for (const [j, part] of node.parts.entries()) {
        const key = id + (Object.hasOwn(shapes, node.shape) ? '/' + j : '')
        requireValue(key.length <= 192, 'id esteso oltre 192 caratteri')
        if (solids && bridgeSize(part,unit,key,node.innerRadius)) {
          part.volume = primitive(part.shape,part.size)
          warnings.add('solids: arrotondamento numerico alla soglia di 0.1 mm')
        }
        const center = add(pos, apply(M, part.center)).map(n => bounded(n, key + '.center'))
        const world = multiply(M, part.matrix)
        const box = bounds(part.shape, center, part.size, world)
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], box.min[k])
          max[k] = Math.max(max[k], box.max[k])
        }
        volumeSum += part.volume
        objects.push({ id: key, shape: part.shape, center, size: [...part.size], rotation: degrees(world), material })
      }
    }
  }
  emit(root, identity, zero, '', 'default')
  requireValue(Array.isArray(checks) && checks.length <= 128, 'checks richiede fino a 128 controlli')
  const results = verify(checks.map(q => {
    fields(q, null, 'check')
    const c = { ...q }
    for (const key of ['target','tolerance']) if (key in c) c[key] = value(c[key], 'checks.' + key)
    return c
  }), objects, sleeves)
  const result = { unit, objects, count: objects.length, bounds: { min, max, size: sub(max,min) },
    volumeSum, maxRadialError, checks: results, pass: results.every(c => c.pass), warnings: [...warnings] }
  if (joints.length) result.joints = joints
  if (solids) result.solids = asSolids(result)
  return result
}
