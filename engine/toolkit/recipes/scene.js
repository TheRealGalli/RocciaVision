import { check, fields, name, record } from './data.js'

const shapes = ['box', 'sphere', 'cylinder', 'capsule', 'torus']
const scalar = v => Number.isFinite(v) && Math.abs(v) <= 1e9
const positive = v => scalar(v) && v > 0
const nonnegative = v => scalar(v) && v >= 0
const count = v => Number.isInteger(v) && v >= 1 && v <= 64
const color = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

// References only replace scalar leaves. Check the entire declared domain,
// not just the value used by the current variant.
export function expand({ scene, params }, values) {
  function read(raw, path, valid, type = 'number') {
    if (record(raw)) {
      fields(raw, path, ['$param'], type === 'number' ? ['scale','offset'] : [])
      const key = name(raw.$param, path + '.$param')
      check(Object.hasOwn(params, key), path, 'unknown parameter ' + key)
      const def = params[key]
      check(def.type === type || (type === 'number' && def.type === 'integer'), path, 'wrong type for ' + key)
      const domain = type === 'enum' ? def.choices : type === 'boolean' ? [false,true] : [def.min, def.max]
      // Only a finite affine transform of one scalar is allowed. Checking
      // both endpoints also covers negative slopes over a closed interval.
      if (type === 'number') {
        const { scale = 1, offset = 0 } = raw
        check(scalar(scale) && scalar(offset), path, 'expected finite scale and offset')
        const transform = v => v * scale + offset
        check(domain.every(v => valid(transform(v))), path, 'incompatible domain for ' + key)
        return transform(values[key]) || 0
      }
      check(domain.every(valid), path, 'incompatible domain for ' + key)
      return values[key]
    }
    check(valid(raw), path, 'invalid ' + type)
    return raw
  }
  function vector(raw, path, valid = scalar) {
    check(Array.isArray(raw) && raw.length === 3, path, 'expected XYZ')
    return raw.map((v, i) => read(v, path + '.' + i, valid))
  }
  function camera(raw) {
    fields(raw, 'camera', ['eye','target','up','fov'])
    const eye = vector(raw.eye, 'camera.eye'), target = vector(raw.target, 'camera.target')
    const up = vector(raw.up, 'camera.up')
    const fov = read(raw.fov, 'camera.fov', v => positive(v) && v < 180)
    const [x,y,z] = target.map((v,i) => v - eye[i]), [a,b,c] = up
    const cross = Math.hypot(y*c-z*b, z*a-x*c, x*b-y*a)
    check(cross > 1e-10 * Math.hypot(x,y,z) * Math.hypot(a,b,c), 'camera', 'degenerate view or up vector')
    return { eye, target, up, fov }
  }
  function light(raw, index) {
    const path = 'lights.' + index
    fields(raw, path, ['position','color','power','radius'])
    return {
      position: vector(raw.position, path + '.position'),
      color: read(raw.color, path + '.color', color, 'enum'),
      power: read(raw.power, path + '.power', nonnegative),
      radius: read(raw.radius, path + '.radius', nonnegative)
    }
  }

  check(Array.isArray(scene.objects) && scene.objects.length >= 1 && scene.objects.length <= 64,
    'scene.objects', 'expected 1..64 templates')
  const objects = [], reserved = new Set()
  for (const [index, raw] of scene.objects.entries()) {
    const path = 'objects.' + index
    fields(raw, path, ['id','shape','center','size'], ['rotation','material','enabled','repeat'])
    const id = name(raw.id, path + '.id')
    const shape = read(raw.shape, path + '.shape', v => shapes.includes(v), 'enum')
    const center = vector(raw.center, path + '.center')
    const size = vector(raw.size, path + '.size', positive)
    const rotation = raw.rotation === undefined ? [0,0,0] : vector(raw.rotation, path + '.rotation')
    const material = raw.material === undefined ? 'default' :
      read(raw.material, path + '.material', v => Boolean(name(v, path + '.material')), 'enum')
    const enabled = raw.enabled === undefined ||
      read(raw.enabled, path + '.enabled', v => typeof v === 'boolean', 'boolean')
    let copies = 1, maximum = 1, step = [0,0,0]
    if (raw.repeat !== undefined) {
      fields(raw.repeat, path + '.repeat', ['count','step'])
      copies = read(raw.repeat.count, path + '.repeat.count', count, 'integer')
      maximum = record(raw.repeat.count) ? params[raw.repeat.count.$param].max : copies
      step = vector(raw.repeat.step, path + '.repeat.step')
    }
    // Reserve all possible IDs, including disabled groups and unused copies.
    check(reserved.size + maximum <= 256, path, 'expansion limit of 256 objects')
    for (let i = 0; i < maximum; i++) {
      const key = i ? id + '-' + (i + 1) : id
      check(!reserved.has(key), path, 'duplicate output id ' + key)
      reserved.add(key)
      // The count can also drive the center or step. A reserved ID beyond
      // this count has no position in the selected configuration.
      if (i >= copies) continue
      const position = center.map((v,k) => v + i * step[k])
      check(position.every(scalar), path, 'translated center outside ±1e9')
      if (enabled) {
        objects.push({ id: key, shape, center: position, size: [...size], rotation: [...rotation], material })
      }
    }
  }
  check(objects.length > 0, 'scene.objects', 'no enabled objects')
  const out = { objects }
  if (scene.camera !== undefined) out.camera = camera(scene.camera)
  if (scene.lights !== undefined) {
    check(Array.isArray(scene.lights) && scene.lights.length <= 16, 'scene.lights', 'expected at most 16 lights')
    out.lights = scene.lights.map(light)
  }
  return out
}
