// Fixed-depth schema. Read only data descriptors, so getters never run.
// Aggregate limits apply to both snapshots, including repeated references.
function check(ok, path, message) {
  if (!ok) throw new TypeError('revision ' + path + ' ' + message)
}

function data(obj, key, path) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  check(d?.enumerable && Object.hasOwn(d, 'value') && d.value !== undefined, path, 'expected JSON data')
  return d.value
}

export function record(obj, fields, path) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(obj)), path, 'expected object')
  const out = Object.create(null)
  const keys = Reflect.ownKeys(obj)
  check(keys.length <= fields.length, path, 'too many fields')
  for (const key of keys) {
    check(fields.includes(key), path, 'unknown field ' + String(key).slice(0, 64))
    out[key] = data(obj, key, path + '.' + key)
  }
  return out
}

export function list(a, path, max, length) {
  check(Array.isArray(a) && a.length <= max && (length === undefined || a.length === length) &&
    Reflect.ownKeys(a).length === a.length + 1, path, 'expected dense array, length ' + (length ?? '0..' + max))
  return Array.from({length: a.length}, (_, i) => data(a, i, path + '[' + i + ']'))
}

function id(s, path) {
  check(typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(s), path, 'invalid ID')
  return s
}

function text(s, path) {
  check(typeof s === 'string' && s.length <= 160 && s.trim() && !/[\x00-\x1f\x7f]/.test(s), path, 'expected text, 1..160 characters')
  return s
}

function version(v, path) {
  return typeof v === 'string' ? text(v, path) : number(v, path, 0, Number.MAX_SAFE_INTEGER, true)
}

function number(x, path, min, max, integer = false) {
  check(Number.isFinite(x) && x >= min && x <= max && (!integer || Number.isSafeInteger(x)),
    path, 'expected ' + (integer ? 'integer' : 'number') + ' in ' + min + '..' + max)
  return x === 0 ? 0 : x
}

function vector(v, path, positive = false) {
  return list(v, path, 3, 3).map(x => number(x, path, positive ? 1e-9 : -1e9, 1e9))
}

function camera(value, path) {
  const c = record(value, ['eye','target','up','fov'], path)
  const eye = vector(c.eye, path + '.eye'), target = vector(c.target, path + '.target')
  const up = vector(c.up, path + '.up')
  const [x,y,z] = target.map((n,i) => n - eye[i]), [a,b,d] = up
  const area = Math.hypot(y*d-z*b, z*a-x*d, x*b-y*a)
  check(area > 1e-10 * Math.hypot(x,y,z) * Math.hypot(...up), path, 'degenerate camera')
  return {eye, target, up, fov: number(c.fov, path + '.fov', 0.01, 179.99)}
}

function light(value, path) {
  const l = record(value, ['position','color','power','radius'], path)
  check(typeof l.color === 'string' && /^#[0-9a-f]{6}$/i.test(l.color), path, 'expected #rrggbb')
  return {position: vector(l.position, path + '.position'), color: l.color.toLowerCase(),
    power: number(l.power, path + '.power', 0, 1e12), radius: number(l.radius, path + '.radius', 0, 1e9)}
}

const byId = (a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
function entities(values, path, fields, read) {
  const seen = new Set()
  const records = values.map((value, i) => {
    const p = path + '[' + i + ']'
    const row = record(value, ['id','label',...fields], p)
    const key = id(row.id, p + '.id')
    check(!seen.has(key), p, 'duplicate ID ' + key)
    seen.add(key)
    const label = row.label === undefined ? null : text(row.label, p + '.label')
    return {id: key, label, ...read(row, p)}
  })
  return new Map(records.sort(byId).map(row => [row.id, row]))
}

function order(deps, path) {
  const stack = [], done = new Set()
  function visit(key) {
    if (done.has(key)) return
    const at = stack.indexOf(key)
    if (at >= 0) throw new TypeError(path + ' cycle ' + [...stack.slice(at), key].join(' -> '))
    stack.push(key)
    for (const ref of deps.get(key).dependsOn) visit(ref)
    stack.pop()
    done.add(key)
  }
  for (const key of deps.keys()) visit(key)
  return [...done]
}

export function parse(input) {
  const pair = record(input, ['before','after','seconds','temporal','shutter','archive'], 'input')
  const solid = raw => raw && typeof raw === 'object' && (Object.hasOwn(raw,'schema') || Object.hasOwn(raw,'scene'))
  if (solid(pair.before) || solid(pair.after)) {
    const source = (raw,path) => {
      check(solid(raw), path, 'expected a roccia.solids/1 scene on both sides')
      let scene = raw, revision = null
      if (Object.hasOwn(raw,'scene')) {
        const row = record(raw,['revision','scene'],path)
        revision = number(row.revision, path + '.revision', 1, 999999, true)
        scene = row.scene
      }
      check(scene && typeof scene === 'object' && data(scene,'schema',path + '.schema') === 'roccia.solids/1',
        path, 'expected roccia.solids/1')
      return {scene,revision}
    }
    return {solids:true, archive:pair.archive,
      requested:Object.fromEntries(['seconds','temporal','shutter'].filter(k => k in pair).map(k => [k,pair[k]])),
      before:source(pair.before,'before'), after:source(pair.after,'after'),
      seconds:number('seconds' in pair ? pair.seconds : 0, 'seconds', 0, 300),
      temporal:number('temporal' in pair ? pair.temporal : 1, 'temporal', 1, 8, true),
      shutter:number('shutter' in pair ? pair.shutter : 0.5, 'shutter', 0, 1)}
  }
  check(!('archive' in pair), 'archive', 'requires native solids scenes')
  check(!('seconds' in pair || 'temporal' in pair || 'shutter' in pair), 'input', 'sampling options require solids')
  let remaining = 32768
  function refs(values, path, max) {
    const items = list(values, path, max).map(x => id(x, path))
    remaining -= items.length
    check(remaining >= 0, path, 'too many references (32768)')
    check(new Set(items).size === items.length, path, 'duplicate reference')
    return items.sort()
  }
  function resolve(items, table, path) {
    for (const key of items) check(table.has(key), path, 'unknown ID ' + key)
    return items
  }
  function snapshot(value, path) {
    const s = record(value, ['id','revision','dependencies','objects','shots','camera','lights','fps','duration','size'], path)
    check(['dependencies','objects','shots'].some(k => k in s), path, 'expected dependencies, objects or shots')
    const project = 'id' in s ? id(s.id, path + '.id') : null
    const revision = 'revision' in s ? version(s.revision, path + '.revision') : null
    const fps = number('fps' in s ? s.fps : 30, path + '.fps', 1, 240)
    const size = 'size' in s ? list(s.size, path + '.size', 2, 2).map(n => number(n, path + '.size', 1, 32768, true)) : null
    const view = 'camera' in s ? camera(s.camera, path + '.camera') : null
    const lights = list(s.lights === undefined ? [] : s.lights, path + '.lights', 32)
      .map((l,i) => light(l, path + '.lights[' + i + ']'))
    const rows = (key, max) => list(key in s ? s[key] : [], path + '.' + key, max)
    const deps = (r,p) => refs('dependsOn' in r ? r.dependsOn : [], p + '.dependsOn', 256)
    const dependencies = entities(rows('dependencies', 256), path + '.dependencies',
      ['version','digest','dependsOn'], (r,p) => {
        check('version' in r || 'digest' in r, p, 'expected version or digest')
        return {version: 'version' in r ? version(r.version, p + '.version') : null,
          digest: 'digest' in r ? text(r.digest, p + '.digest') : null, dependsOn: deps(r,p)}
      })
    for (const r of dependencies.values()) resolve(r.dependsOn, dependencies, path + '.dependencies.' + r.id)
    const dependencyOrder = order(dependencies, path)
    const objects = entities(rows('objects', 512), path + '.objects',
      ['shape','size','center','rotation','material','dependsOn'], (r,p) => {
        const dependsOn = resolve(deps(r,p), dependencies, p + '.dependsOn')
        if ('shape' in r) check(['box','sphere','cylinder','capsule','torus'].includes(r.shape), p, 'unknown shape')
        else check(dependsOn.length, p, 'expected shape or dependency')
        return {shape: r.shape ?? null, size: 'size' in r ? vector(r.size, p + '.size', true) : null,
          center: vector('center' in r ? r.center : [0,0,0], p + '.center'),
          rotation: vector('rotation' in r ? r.rotation : [0,0,0], p + '.rotation'),
          material: 'material' in r ? text(r.material, p + '.material') : null, dependsOn}
      })
    const shots = entities(rows('shots', 256), path + '.shots',
      ['start','end','from','objects','dependsOn','camera','layer','poses'], (r,p) => {
        const cut = 'from' in r
        check(!cut || !('start' in r || 'end' in r), p, 'from conflicts with start/end')
        const start = cut ? number(r.from, p + '.from', 0, 86400) : number(r.start, p + '.start', 0, 86400)
        const end = cut ? null : number(r.end, p + '.end', 0, 86400)
        check(cut || start < end, p, 'expected start < end')
        const members = resolve(refs('objects' in r ? r.objects : [...objects.keys()], p + '.objects', 512), objects, p)
        const poses = entities(list('poses' in r ? r.poses : [], p + '.poses', 512), p + '.poses',
          ['center','rotation'], (pose,q) => {
            check(members.includes(pose.id), q, 'pose references absent object')
            check(!('label' in pose) && ('center' in pose || 'rotation' in pose), q, 'expected center or rotation')
            return {center: 'center' in pose ? vector(pose.center,q) : null,
              rotation: 'rotation' in pose ? vector(pose.rotation,q) : null}
          })
        return {start, end, objects: members, dependsOn: resolve(deps(r,p), dependencies, p + '.dependsOn'),
          camera: 'camera' in r ? camera(r.camera, p + '.camera') : view,
          layer: number('layer' in r ? r.layer : 0, p + '.layer', -1024, 1024, true), poses: [...poses.values()]}
      })
    // A Vision-style cut list derives each end from the next chronological
    // start, never from array position. Explicit intervals can also overlap.
    const cuts = [...shots.values()].filter(r => r.end === null).sort((a,b) => a.start-b.start)
    if (cuts.length) {
      check(cuts.length === shots.size && cuts[0].start === 0, path, 'use only from cuts starting at zero')
      const stop = number(s.duration, path + '.duration', 0, 86400)
      cuts.forEach((cut,i) => {
        cut.end = cuts[i+1]?.start ?? stop
        check(cut.start < cut.end, path + '.shots.' + cut.id, 'duplicate or out-of-range cut')
      })
    }
    const last = Math.max(0, ...[...shots.values()].map(s => s.end))
    const duration = number('duration' in s ? s.duration : last, path + '.duration', last, 86400)
    return {project, revision, dependencies, dependencyOrder, objects, shots, fps, size, camera:view, lights, duration}
  }
  const before = snapshot(pair.before, 'before'), after = snapshot(pair.after, 'after')
  check(before.project === after.project, 'id', 'project mismatch')
  return {before, after}
}
