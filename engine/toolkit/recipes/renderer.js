import { normalizeScene } from '../../solids/schema.js'
import { checkCamera, checkObject, value } from '../../solids/schema-values.js'
import { check, fields, name, record } from './data.js'

// Only scene data may cross this boundary. In particular a palette cannot
// inject tracks, replace objects or point to a loader.
function options(raw) {
  fields(raw, 'renderer', ['mode'], ['materials'])
  const { mode, materials = {} } = raw
  check(mode === 'check' || mode === 'strict', 'renderer.mode', 'expected check or strict')
  check(record(materials) && Object.keys(materials).length <= 64,
    'renderer.materials', 'expected at most 64 named materials')
  for (const [id, entry] of Object.entries(materials)) {
    const path = 'renderer.materials.' + name(id, 'renderer.materials')
    fields(entry, path, [], ['color','roughness','metalness','emission'])
    for (const [key, v] of Object.entries(entry)) {
      check(key === 'color' ? typeof v === 'string' && /^#[a-fA-F0-9]{6}$/.test(v) : Number.isFinite(v),
        path + '.' + key, key === 'color' ? 'expected #rrggbb' : 'expected a finite number')
    }
  }
  return mode
}

// normalizeScene is authoritative and fails fast. Only on failure, collect
// additional field diagnostics with the same native validators. Keep every
// affected object ID, even when the detailed examples have reached the cap.
function explain(scene, failure, report) {
  const { materials = {}, camera, lights = [], objects } = scene
  const invalidMaterials = new Set()
  let count = 0
  function issue(path, message, id) {
    count++
    if (count <= 64) report.issues.push(id === undefined ? { path, message } : { path, message, id })
  }
  function inspect(fn, path, id) {
    try { fn() }
    catch (error) {
      if (!(error instanceof TypeError || error instanceof RangeError)) throw error
      const match = /^([^:]+): (.*)$/.exec(error.message)
      issue(match?.[1] ?? path, match?.[2] ?? error.message, id)
    }
  }
  function validateFields(entry, prefix, id) {
    for (const [key, v] of Object.entries(entry)) {
      const path = prefix + '.' + key
      inspect(() => value(key, v, path), path, id)
    }
  }

  if (camera) {
    validateFields(camera, 'camera')
    inspect(() => checkCamera(camera), 'camera')
  }
  lights.forEach((light, i) => validateFields(light, 'lights[' + i + ']'))
  for (const [key, entry] of Object.entries(materials)) {
    const start = count
    validateFields(entry, 'materials.' + key)
    if (count > start) invalidMaterials.add(key)
  }
  objects.forEach((object, i) => {
    const start = count, prefix = 'objects[' + i + ']'
    const { id, center, size, rotation, material } = object
    validateFields({ id, center, size, rotation }, prefix, id)
    inspect(() => checkObject(object, prefix), prefix, id)
    if (material !== 'default' && !Object.hasOwn(materials, material)) {
      issue(prefix + '.material', 'unknown material ' + material, id)
    } else if (invalidMaterials.has(material)) {
      issue(prefix + '.material', 'invalid material ' + material, id)
    }
    if (count > start) report.incompatibleIds.push(id)
  })
  if (!count) issue('scene', failure.message)
  report.omitted = count - report.issues.length
}

export function forRenderer(output, raw) {
  const mode = options(raw)
  const scene = raw.materials === undefined ? output.scene : { ...output.scene, materials: raw.materials }
  const renderer = { mode, compatible: true, incompatibleIds: [], issues: [], omitted: 0 }
  let normalized
  try { normalized = normalizeScene(scene) }
  catch (error) {
    if (!(error instanceof TypeError || error instanceof RangeError)) throw error
    renderer.compatible = false
    explain(scene, error, renderer)
    if (mode === 'strict') {
      const ids = renderer.incompatibleIds
      const hint = ids.length ? ' (objects: ' + ids.slice(0,8).join(', ') + (ids.length > 8 ? ', …)' : ')') : ''
      const failure = new TypeError('recipes: renderer: ' + error.message + hint)
      failure.renderer = renderer
      throw failure
    }
  }
  return { ...output, scene: mode === 'strict' ? normalized : scene, renderer }
}
