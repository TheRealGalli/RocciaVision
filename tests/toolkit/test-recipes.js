import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { normalizeScene } from '../../engine/solids/schema.js'
import { info, run } from '../../engine/toolkit/recipes.js'

const base = () => ({ schema: 'vision.recipe/2', id: 'bench', scene: { objects: [
  { id: 'body', shape: 'box', center: [0,0,0], size: [1,1,1] }
] } })
const camera = { eye: [3.5,2,-7], target: [-1,2,0], up: [0,1,0], fov: 45 }
const light = { position: [-2,3.5,0], color: '#12abef', power: 1, radius: 1 }
const expand = (recipe, extra) => run({ recipe, ...extra })
const compare = (before,after) => run({ op: 'diff', before, after })
const numeric = (min = 0, max = 10) => ({ type: 'number', min, max, default: 5 })
const finish = () => ({ type: 'enum', choices: ['gold','iron'], default: 'iron' })

test('toolkit example, metadata and JSON round trip', () => {
  const request = structuredClone(info.example)
  const result = run(request)
  assert.equal(result.scene.objects.length, 6)
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)))
  assert.deepEqual(request, info.example)
  const report = run({ op: 'validate', recipe: request.recipe })
  assert.equal(report.defaultObjects, 3)
  assert.deepEqual(report.variants, ['long'])
})

test('JSON snapshot rejects accessors, cycles, proxies, sparse arrays and non-finite numbers', () => {
  let reads = 0
  const accessor = base()
  Object.defineProperty(accessor.scene.objects[0], 'id', { enumerable: true, get() { reads++; return 'box' } })
  const cyclic = base()
  cyclic.scene.objects[0].center = cyclic.scene.objects
  for (const recipe of [accessor, cyclic, new Proxy({}, { ownKeys() { reads++; return [] } })]) {
    assert.throws(() => expand(recipe))
  }
  assert.equal(reads, 0)
  for (const bad of [[0, Infinity, 0], [0,,0], [0,NaN,0], [0,1n,0], [0,undefined,0]]) {
    const recipe = base()
    recipe.scene.objects[0].center = bad
    assert.throws(() => expand(recipe))
  }
})

test('v1 migration is pure, complete, idempotent and rejects mixed or future layouts', () => {
  const legacy = { schema: 'vision.recipe/1', id: 'block', ...base().scene, camera, lights: [light] }
  const original = structuredClone(legacy)
  const migrate = recipe => run({ op: 'migrate', recipe }).recipe
  const recipe = migrate(legacy)
  assert.equal(recipe.schema, 'vision.recipe/2')
  for (const k of ['objects','camera','lights']) {
    assert.ok(!Object.hasOwn(recipe,k))
    assert.deepEqual(recipe.scene[k], original[k])
  }
  assert.deepEqual(migrate(recipe), recipe)
  assert.deepEqual(expand(recipe), expand(legacy))
  recipe.scene.objects[0].size[0] = 77
  assert.deepEqual(legacy, original)
  for (const patch of [{ schema: 'vision.recipe/3' }, { scene: base().scene }, { schema: 1 }]) {
    assert.throws(() => migrate({ ...legacy, ...patch }))
  }
})

test('directional numeric compatibility, defaults and type changes', () => {
  const recipe = (a,b) => ({ ...base(), params: { n: numeric(a,b) } })
  const prior = recipe(0,10)
  for (const wider of [recipe(-1,10), recipe(0,11), recipe(-1,11)]) {
    assert.equal(compare(prior, wider).compatible, true)
    assert.equal(compare(wider, prior).compatible, false)
  }
  assert.equal(compare(prior,recipe(-1,9)).compatible, false)
  const changed = { ...base(), params: { n: { type: 'boolean', default: false } } }
  assert.equal(compare(prior, changed).compatible, false)
  assert.equal(compare(changed, prior).compatible, false)
  const next = recipe(0,10)
  next.params.n.default = 6
  assert.deepEqual(compare(prior,next).changes, [{ path: 'params.n.default', kind: 'changed', breaking: false }])
})

test('defaults, variant, explicit override, no state carried over', () => {
  const recipe = { ...base(), params: { n: numeric() }, variants: { small: { n: 2 } } }
  assert.equal(expand(recipe).values.n, 5)
  assert.equal(expand(recipe, { variant: 'small' }).values.n, 2)
  assert.equal(expand(recipe, { variant: 'small', values: { n: 0 } }).values.n, 0)
  assert.equal(expand(recipe).values.n, 5)
  for (const patch of [{ variant: 'absent' }, { variant: null }, { values: { x: 1 } }, { values: { n: 11 } }]) {
    assert.throws(() => expand(recipe, patch))
  }
  recipe.variants.oversized = { n: 11 }
  assert.throws(() => expand(recipe, { variant: 'small' }), /oversized/)
})

test('valid camera, angular limits, zero or parallel view basis', () => {
  const recipe = base()
  recipe.scene.camera = camera
  assert.deepEqual(expand(recipe).scene.camera, camera)
  for (const patch of [{ eye: camera.target }, { up: [0,0,0] }, { eye: [-1,-4,0] }, { eye: [-1,4,0] },
    { target: [0,1,2,3] }, { fov: 0 }, { fov: 180 }, { fov: '45' }, { up: [0,true,0] }]) {
    recipe.scene.camera = { ...camera, ...patch }
    assert.throws(() => expand(recipe), /camera/)
  }
})

test('light vectors, colors and bounds', () => {
  const recipe = base()
  recipe.scene.lights = [light]
  assert.deepEqual(expand(recipe).scene.lights, [light])
  for (const patch of [{ position: [1,2] }, { position: [1,2,'3'] }, { color: '#ff00zz' },
    { color: 'ffffff' }, { power: -1 }, { radius: -0.1 }, { radius: true }]) {
    recipe.scene.lights = [{ ...light, ...patch }]
    assert.throws(() => expand(recipe))
  }
  recipe.scene.lights = Array(17).fill(light)
  assert.throws(() => expand(recipe))
})

test('translated copies have independent vectors, stable names and input isolation', () => {
  const recipe = base()
  recipe.scene.objects[0].repeat = { count: 3, step: [1,0,-1] }
  const original = structuredClone(recipe)
  const { objects } = expand(recipe).scene
  assert.deepEqual(objects.map(o => o.center), [[0,0,0],[1,0,-1],[2,0,-2]])
  assert.deepEqual(objects.map(o => o.id), ['body','body-2','body-3'])
  for (const key of ['center','size','rotation']) assert.equal(new Set(objects.map(o => o[key])).size, 3)
  objects[0].size[0] = 100
  assert.equal(objects[1].size[0], 1)
  assert.deepEqual(recipe, original)
  assert.deepEqual(expand(recipe), expand(original))
})

test('256 objects accepted, one more refused even behind an inactive flag', () => {
  const recipe = base(), seed = recipe.scene.objects[0]
  recipe.scene.objects = Array.from({ length: 4 }, (_,i) =>
    ({ ...seed, id: 'group' + i, repeat: { count: 64, step: [1,0,0] } }))
  const out = expand(recipe).scene.objects
  assert.equal(out.length, 256)
  assert.equal(new Set(out.map(o => o.id)).size, 256)
  recipe.scene.objects.push({ ...seed, id: 'extra', enabled: false })
  assert.throws(() => expand(recipe), /256/)
})

test('reserved keys and unsafe map identifiers cannot become recipe parameters', () => {
  for (const key of ['__proto__','prototype','constructor','a.b','n[0]','a/b','',' n','n ','toString']) {
    const recipe = { ...base(), params: { [key]: numeric() } }
    assert.throws(() => expand(recipe))
  }
  const params = JSON.parse('{"__proto__":{"recipesPollutionProbe":true}}')
  assert.throws(() => expand({ ...base(), params }))
  assert.equal(Object.hasOwn(Object.prototype, 'recipesPollutionProbe'), false)
})

test('closed request, scene and object schemas reject instructions and file/URL references', () => {
  for (const key of ['dispatch','tool','import','module','file','url','fetch','eval','script','expression','op']) {
    for (const locate of [r => r, r => r.scene, r => r.scene.objects[0]]) {
      const recipe = base()
      locate(recipe)[key] = 'render'
      assert.throws(() => expand(recipe))
    }
    assert.throws(() => expand(base(), { [key]: 'render' }))
  }
  for (const value of ['../asset','file:///a','https://example.invalid','node:fs','javascript:void(0)',{ script: 'x' }]) {
    const recipe = base()
    recipe.scene.objects[0].material = value
    assert.throws(() => expand(recipe))
  }
})

test('enum substitution and references are strictly typed and bounded', () => {
  const recipe = { ...base(), params: { finish: finish() } }
  const item = recipe.scene.objects[0]
  item.material = { $param: 'finish' }
  assert.equal(expand(recipe).scene.objects[0].material, 'iron')
  assert.equal(expand(recipe,{ values: { finish: 'gold' } }).scene.objects[0].material, 'gold')
  for (const bad of ['silver','Gold','',0,null,['gold'],{ $param: 'finish' }]) {
    assert.throws(() => expand(recipe, { values: { finish: bad } }))
  }
  for (const ref of [{ $param: 'unknown' }, { $param: 'finish', path: 'a' }]) {
    item.material = ref
    assert.throws(() => expand(recipe))
  }
  item.material = 'iron'
  item.size[0] = { $param: 'finish' }
  assert.throws(() => expand(recipe))
})

test('enum and variant additions are directional', () => {
  const prior = { ...base(), params: { finish: finish() }, variants: { polished: { finish: 'gold' } } }
  const moreChoices = structuredClone(prior), moreVariants = structuredClone(prior)
  moreChoices.params.finish.choices.push('copper')
  moreVariants.variants.brushed = { finish: 'iron' }
  for (const next of [moreChoices, moreVariants]) {
    assert.ok(compare(prior,next).compatible)
    assert.ok(compare(prior,next).changes.length)
    assert.equal(compare(next,prior).compatible, false)
  }
})

test('diff is invariant to schema migration, key order and enum order', () => {
  const current = { ...base(), params: { finish: finish() } }
  const legacy = { id: current.id, schema: 'vision.recipe/1', ...current.scene,
    params: { finish: { default: 'iron', choices: ['iron','gold'], type: 'enum' } } }
  const before = structuredClone(legacy)
  for (const [a,b] of [[legacy,current],[current,legacy]]) {
    assert.deepEqual(compare(a,b), { compatible: true, changes: [] })
  }
  assert.deepEqual(legacy,before)
})

test('shape whitelist, positive lengths and finite Euler angles', () => {
  const recipe = base(), item = recipe.scene.objects[0]
  item.rotation = [-90,0,360]
  for (const shape of ['box','sphere','cylinder','capsule','torus']) {
    item.shape = shape
    assert.equal(expand(recipe).scene.objects[0].shape, shape)
    assert.deepEqual(expand(recipe).scene.objects[0].rotation, item.rotation)
  }
  for (const patch of [{ shape: 'mesh' }, { size: [0,1,1] }, { size: [-1,1,1] },
    { rotation: [0,0] }, { rotation: [0,'0',0] }, { rotation: [0,null,0] }]) {
    const invalid = base()
    Object.assign(invalid.scene.objects[0], patch)
    assert.throws(() => expand(invalid))
  }
})

test('32 deterministic count/position combinations', () => {
  const recipe = { ...base(), params: { n: { type: 'integer', min: 1, max: 32, default: 1 } } }
  const item = recipe.scene.objects[0]
  item.repeat = { count: { $param: 'n' }, step: [0,1,0] }
  for (let n = 1; n <= 32; n++) {
    const start = [n-16, 8-n, n%5-2]
    item.center = [...start]
    const input = { recipe, values: { n } }
    const before = JSON.stringify(input)
    const result = run(input)
    assert.deepEqual(run(input), result)
    assert.equal(JSON.stringify(input), before)
    assert.deepEqual(result.scene.objects.map(o => o.center),
      Array.from({ length: n }, (_,i) => [start[0], start[1]+i, start[2]]))
  }
})

test('height drives beam position through a bounded affine reference', () => {
  const recipe = { ...base(), params: { height: { type: 'number', min: 1, max: 6, default: 3 } } }
  const beam = recipe.scene.objects[0]
  beam.center[1] = { $param: 'height', scale: 0.5, offset: 0.1 }
  assert.equal(expand(recipe).scene.objects[0].center[1], 1.6)
  assert.equal(expand(recipe, { values: { height: 6 } }).scene.objects[0].center[1], 3.1)
  beam.size[0] = { $param: 'height', scale: -1, offset: 7 }
  assert.equal(expand(recipe).scene.objects[0].size[0], 4)
  beam.size[0].offset = 6
  assert.throws(() => expand(recipe), /domain/)
  for (const patch of [{ scale: '2' }, { offset: false }, { scale: 1e9 }, { call: 'fn' }]) {
    beam.size[0] = { $param: 'height', ...patch }
    assert.throws(() => expand(recipe))
  }
})

test('diff replays actual choices and flags lost targets without leaking the two scenes', () => {
  const before = structuredClone(info.example.recipe)
  const after = structuredClone(before)
  after.variants.long.count = 2
  assert.ok(compare(before, after).compatible)
  const result = run({ op: 'diff', before, after, cases: [{}, { variant: 'long' }, { variant: 'long', values: { count: 8 } }] })
  assert.equal(result.compatible, false)
  assert.equal(result.cases[0].identical, true)
  assert.equal(result.cases[1].compatible, false)
  assert.deepEqual(result.cases[1].removed, { count: 4, ids: ['post-3','post-4','post-5','post-6'] })
  assert.equal(result.cases[2].identical, true)
  assert.ok(!Object.hasOwn(result.cases[1], 'scene'))
  after.params.count.max = 5
  const restricted = run({ op: 'diff', before, after, cases: [{ values: { count: 6 } }] })
  assert.match(restricted.cases[0].error, /count/)
  for (const cases of [[], Array(9).fill({}), [{ values: { count: 0 } }], [{ op: 'render' }]]) {
    assert.throws(() => run({ op: 'diff', before, after, cases }))
  }
})

test('disabled groups, maximum repetition IDs and invalid unselected camera pose', () => {
  const recipe = structuredClone(info.example.recipe)
  recipe.params.on = { type: 'boolean', default: false }
  recipe.scene.objects.push({ ...base().scene.objects[0], id: 'post-8', enabled: { $param: 'on' } })
  assert.throws(() => expand(recipe), /duplicate/)
  recipe.scene.objects[1].id = 'beam'
  assert.equal(expand(recipe).scene.objects.length, 3)
  assert.equal(expand(recipe, { values: { on: true } }).scene.objects.length, 4)
  recipe.params.distance = { type: 'number', min: 0, max: 8, default: 4 }
  recipe.scene.camera = { ...camera, eye: [0,5,{ $param: 'distance' }], target: [0,0,0] }
  recipe.variants.pole = { distance: 0 }
  assert.throws(() => expand(recipe, { variant: 'long' }), /pole.*camera/)
})

test('bounded repeated reference graphs, map sizes and aggregate stress run', () => {
  let deep = 1
  for (let i = 0; i < 17; i++) deep = [deep]
  assert.throws(() => run({ recipe: deep }), /depth/)
  const shared = Array(200).fill(1)
  assert.throws(() => run({ recipe: Array(101).fill(shared) }), /node/)
  for (const [k, n] of [['params',33], ['variants',17]]) {
    const data = Object.fromEntries(Array.from({ length: n }, (_,i) => ['k' + i, k === 'params' ? numeric() : {}]))
    assert.throws(() => expand({ ...base(), [k]: data }), /map/)
  }
  const recipe = structuredClone(info.example.recipe)
  recipe.params.count.max = 64
  recipe.variants = Object.fromEntries(Array.from({ length: 16 }, (_,i) => ['v' + i, { count: 4 * (i+1) }]))
  const seed = recipe.scene.objects[0]
  recipe.scene.objects = Array.from({ length: 4 }, (_,i) => ({ ...seed, id: 'row' + i, center: [0,0,i] }))
  const cases = Array.from({ length: 8 }, (_,i) => ({ variant: 'v' + (15-i) }))
  const after = structuredClone(recipe)
  after.variants.v15.count = 1
  const result = run({ op: 'diff', before: recipe, after, cases })
  assert.equal(result.cases[0].removed.count, 252)
  assert.equal(result.cases[0].removed.ids.length, 16)
  assert.ok(result.cases.slice(1).every(c => c.identical))
  assert.ok(JSON.stringify(result).length < 8000)
})

test('diff distinguishes object reordering, material, shape, camera and light edits', () => {
  const before = base()
  before.scene.camera = camera
  before.scene.lights = [light]
  before.scene.objects.push({ ...before.scene.objects[0], id: 'brace' })
  const after = structuredClone(before)
  after.scene.objects.reverse()
  after.scene.objects[0].material = 'glass'
  after.scene.objects[1].shape = 'torus'
  delete after.scene.camera
  after.scene.lights = []
  const result = run({ op: 'diff', before, after, cases: [{}] })
  assert.equal(result.compatible, false)
  assert.ok(result.changes.some(c => c.kind === 'reordered' && !c.breaking))
  assert.ok(result.changes.some(c => c.path === 'scene.objects.brace.material' && !c.breaking))
  assert.deepEqual(result.cases[0].reshaped.ids, ['body'])
  assert.ok(result.cases[0].cameraChanged && result.cases[0].lightsChanged)
})

test('targeted invalid JSON limits, flags and transformed counts', () => {
  for (const bad of [null, [], { recipe: base(), op: 'migrate', variant: 'x' },
    { recipe: base(), op: 'validate', values: {} }, { recipe: base(), op: 'x'.repeat(129) }]) {
    assert.throws(() => run(bad))
  }
  const recipe = structuredClone(info.example.recipe)
  const item = recipe.scene.objects[0]
  item.repeat.count.scale = 2
  assert.throws(() => expand(recipe), /scale/)
  item.repeat.count = 2
  item.center[0] = 1e9
  assert.throws(() => expand(recipe), /translated/)
  item.center[0] = 0
  item.enabled = false
  assert.throws(() => expand(recipe), /enabled/)
  item.enabled = 1
  assert.throws(() => expand(recipe), /boolean/)
})

// Renderer interoperability, CPU only. The native normalizer is the reference.

const inspect = (recipe, extra = {}) => expand(recipe, { ...extra, renderer: { mode: 'check' } })
const strict = (recipe, extra = {}) => expand(recipe, { ...extra, renderer: { mode: 'strict' } })
const palette = {
  iron: { color: '#A0ADCC', metalness: 0.9, roughness: 0.28 },
  glass: { color: '#dceefa', emission: 4 }
}

test('renderer is opt-in and normalizes without changing the existing envelope', () => {
  const ordinary = run(info.example)
  assert.deepEqual(Object.keys(ordinary), ['schema','id','variant','values','scene'])
  const checked = run({ ...info.example, renderer: { mode: 'check' } })
  assert.deepEqual(checked.scene, ordinary.scene)
  assert.deepEqual(checked.renderer, { mode: 'check', compatible: true, incompatibleIds: [], issues: [], omitted: 0 })
  const ready = run({ ...info.example, renderer: { mode: 'strict' } })
  assert.deepEqual(ready.scene, normalizeScene(ordinary.scene))
  assert.equal(ready.scene.schema, 'roccia.solids/1')
  assert.equal(ready.schema, 'vision.scene/1')
  assert.deepEqual(ready.values, ordinary.values)
  assert.equal(ready.variant, ordinary.variant)
  assert.deepEqual(JSON.parse(JSON.stringify(ready)), ready)
})

test('renderer options cannot load files, dispatch commands or read hidden properties', () => {
  let reads = 0
  const materials = {}
  Object.defineProperty(materials, '__proto__', { enumerable: true, get() { reads++; return {} } })
  for (const renderer of [true, null, {}, { mode: 'render' }, { mode: 'check', materials },
    { mode: 'check', dispatch: 'render' }, { mode: 'strict', objects: [] },
    { mode: 'strict', materials: { iron: { file: '/tmp/test' } } },
    { mode: 'check', materials: { iron: { color: 'https://example.invalid' } } },
    { mode: 'check', materials: { iron: { metalness: { $param: 'm' } } } },
    { mode: 'strict', materials: Object.fromEntries(Array.from({ length: 65 }, (_,i) => ['m'+i, {}])) }]) {
    assert.throws(() => expand(base(), { renderer }))
  }
  assert.equal(reads, 0)
  for (const op of ['migrate','validate']) {
    assert.throws(() => run({ op, recipe: base(), renderer: { mode: 'check' } }))
  }
})

test('legacy workshop lamp migrates with identical normalized scene for three poses', () => {
  const legacy = {
    schema: 'vision.recipe/1', id: 'lamp',
    params: { span: { type: 'number', min: 1, max: 3, default: 1.8 } },
    variants: { high: { span: 2.5 } },
    camera, lights: [light, { ...light, position: [1,2,-1], power: 12 }],
    objects: [
      { id: 'foot', shape: 'cylinder', size: [0.6,0.08,0.6], center: [0,0.04,0], material: 'iron' },
      { id: 'stem', shape: 'capsule', size: [0.05,{ $param: 'span' },0.05],
        center: [0,{ $param: 'span', scale: 0.5, offset: 0.08 },0], material: 'iron' },
      { id: 'ring', shape: 'torus', size: [0.54,0.04,0.54], center: [0,{ $param: 'span', offset: 0.08 },0] },
      { id: 'bulb', shape: 'sphere', size: [0.22,0.22,0.22],
        center: [0,{ $param: 'span', offset: 0.08 },0], material: 'glass' }
    ]
  }
  const original = structuredClone(legacy)
  const next = run({ op: 'migrate', recipe: legacy }).recipe
  const renderer = { mode: 'strict', materials: palette }
  for (const args of [{}, { variant: 'high' }, { variant: 'high', values: { span: 1.25 } }]) {
    const a = expand(legacy, { ...args, renderer }), b = expand(next, { ...args, renderer })
    assert.deepEqual(a, b)
    assert.deepEqual(a.scene, normalizeScene({ ...expand(legacy, args).scene, materials: palette }))
    assert.deepEqual(a.scene.objects.map(o => o.id), ['foot','stem','ring','bulb'])
    assert.equal(a.scene.materials.iron.color, '#a0adcc')
    assert.equal(a.scene.objects[3].center[1], a.values.span + 0.08)
    assert.equal(JSON.stringify(a.scene), JSON.stringify(normalizeScene(a.scene)))
  }
  assert.deepEqual(legacy, original)
  assert.equal(palette.iron.color, '#A0ADCC')
  assert.equal(Object.isFrozen(palette.iron), false)
})

test('native limits apply to realized values only, including exact endpoints', () => {
  const recipe = { ...base(), params: { width: { type: 'number', min: 1e-5, max: 1e9, default: 1 } } }
  recipe.scene.objects[0].size[0] = { $param: 'width' }
  for (const width of [1e-5, 1e-4, 1e6, 1e9]) {
    const args = { values: { width } }
    const checked = inspect(recipe, args)
    assert.equal(expand(recipe, args).scene.objects[0].size[0], width)
    if (width >= 1e-4 && width <= 1e6) {
      assert.deepEqual(strict(recipe, args).scene, normalizeScene(checked.scene))
    } else {
      assert.deepEqual(checked.renderer.incompatibleIds, ['body'])
      assert.equal(checked.renderer.issues[0].path, 'objects[0].size[0]')
      assert.throws(() => strict(recipe, args), /size.*body/)
    }
  }
})

test('torus variant on the tube boundary is repaired by an explicit override', () => {
  const recipe = { ...base(), params: { tube: { type: 'number', min: 1, max: 3, default: 2 } },
    variants: { thick: { tube: 3 } } }
  Object.assign(recipe.scene.objects[0], { shape: 'torus', size: [6,{ $param: 'tube' },6] })
  assert.ok(strict(recipe).renderer.compatible)
  assert.deepEqual(inspect(recipe, { variant: 'thick' }).renderer.incompatibleIds, ['body'])
  assert.ok(strict(recipe, { variant: 'thick', values: { tube: 2.5 } }).renderer.compatible)
})

test('report camera and light problems together without blaming any object', () => {
  const recipe = base()
  recipe.scene.camera = { ...camera, eye: [0,0,0], target: [5e-7,1,0], fov: 176 }
  recipe.scene.lights = [{ ...light, power: 1e8+1, radius: 1e6+1, position: [0,1e6+1,1] }]
  const { renderer } = inspect(recipe)
  assert.equal(renderer.compatible, false)
  assert.deepEqual(renderer.incompatibleIds, [])
  assert.deepEqual(renderer.issues.map(i => i.path),
    ['camera.fov','camera.up','lights[0].position[1]','lights[0].power','lights[0].radius'])
  recipe.scene.camera = { ...camera, fov: 175 }
  recipe.scene.lights = [{ ...light, power: 1e8, radius: 1e6 }]
  assert.ok(strict(recipe).renderer.compatible)
})

test('only the final generated ID is outside the native position limit', () => {
  const recipe = base(), id = 'a'.repeat(48)
  Object.assign(recipe.scene.objects[0], { id, center: [999999,0,0], repeat: { count: 3, step: [1,0,0] } })
  const result = inspect(recipe)
  assert.deepEqual(result.renderer.incompatibleIds, [id + '-3'])
  assert.equal(result.renderer.issues[0].id, id + '-3')
  assert.equal(result.scene.objects[2].center[0], 1000001)
  assert.throws(() => strict(recipe), error => {
    assert.deepEqual(error.renderer.incompatibleIds, [id + '-3'])
    return true
  })
})

test('renderer report limits examples without truncating the affected ID list', () => {
  const recipe = base(), seed = recipe.scene.objects[0]
  recipe.scene.objects = Array.from({ length: 4 }, (_,i) => ({
    ...seed, id: 'bank' + i, shape: 'torus', material: 'missing', rotation: [0,1e7,0],
    repeat: { count: 64, step: [0,0,1] }
  }))
  const { renderer, scene } = inspect(recipe)
  assert.equal(renderer.compatible, false)
  assert.equal(renderer.issues.length, 64)
  assert.equal(renderer.omitted, 256 * 3 - 64)
  assert.deepEqual(renderer.incompatibleIds, scene.objects.map(o => o.id))
  assert.equal(new Set(renderer.incompatibleIds).size, 256)
})

test('material enum resolves only supplied names and tracks every invalid user of a material', () => {
  const recipe = { ...base(), params: { finish: finish() } }
  recipe.scene.objects[0].material = { $param: 'finish' }
  recipe.scene.objects[0].repeat = { count: 2, step: [0,2,0] }
  const renderer = { mode: 'check', materials: palette }
  const valid = expand(recipe, { renderer })
  assert.ok(valid.renderer.compatible)
  assert.doesNotThrow(() => normalizeScene(valid.scene))
  const missing = expand(recipe, { renderer, values: { finish: 'gold' } })
  assert.equal(missing.scene.objects[0].material, 'gold')
  assert.deepEqual(missing.renderer.incompatibleIds, ['body','body-2'])
  assert.match(missing.renderer.issues[0].message, /gold/)
  const invalid = expand(recipe, { renderer: { mode: 'check', materials: { iron: { roughness: 1.01 } } } })
  assert.equal(invalid.renderer.issues[0].path, 'materials.iron.roughness')
  assert.deepEqual(invalid.renderer.incompatibleIds, ['body','body-2'])
})

test('interface compatibility does not guarantee renderability', () => {
  const prior = base(), next = base()
  next.scene.objects[0].size[0] = 1e-6
  assert.ok(compare(prior, next).compatible)
  assert.ok(inspect(prior).renderer.compatible)
  assert.equal(inspect(next).renderer.compatible, false)
})

test('all bad capsule and torus IDs are reported in object order', () => {
  const recipe = base()
  const cap = { ...recipe.scene.objects[0], id: 'handle', shape: 'capsule', size: [2,2,2] }
  const ring = { ...cap, id: 'loop', shape: 'torus', size: [3,1,3] }
  recipe.scene.objects = [cap,ring]
  assert.ok(strict(recipe).renderer.compatible)
  cap.size = [2,1,2]
  ring.size = [2,1,2]
  assert.deepEqual(inspect(recipe).renderer.incompatibleIds, ['handle','loop'])
  recipe.scene.objects.reverse()
  cap.size = [2,3,1]
  ring.size = [3,1,4]
  assert.deepEqual(inspect(recipe).renderer.incompatibleIds, ['loop','handle'])
})

test('32 bounded cases agree with the native scene normalizer', () => {
  const recipe = base(), item = recipe.scene.objects[0]
  for (let n = 1; n <= 32; n++) {
    item.repeat = { count: n, step: [0,1,0] }
    item.center = [n-16, 8-n, n%5]
    item.shape = ['torus','capsule','box','sphere'][n%4]
    item.size = [1, n%3 === 0 ? 0.1 : 1, 1]
    recipe.scene.camera = { ...camera, fov: n%7 ? 35 : 179 }
    const ordinary = expand(recipe)
    let native
    try { native = normalizeScene(ordinary.scene) }
    catch (error) { assert.ok(error instanceof TypeError || error instanceof RangeError) }
    const checked = inspect(recipe)
    assert.equal(checked.renderer.compatible, !!native)
    if (native) assert.deepEqual(strict(recipe).scene, native)
    else assert.throws(() => strict(recipe), /renderer/)
  }
})

test('guide handle migration preserves repeated IDs and pinpoints the two ring failures', () => {
  const legacy = {
    schema: 'vision.recipe/1', id: 'rail',
    params: { tube: { type: 'number', min: 0.01, max: 0.06, default: 0.06 } },
    variants: { slim: { tube: 0.02 } },
    objects: [
      { id: 'handle', shape: 'capsule', size: [0.05,0.8,0.05], center: [0,0,0], material: 'brass' },
      { id: 'ring', shape: 'torus', size: [0.12,{ $param: 'tube' },0.12], center: [0,-0.3,0],
        repeat: { count: 2, step: [0,0.6,0] }, material: 'brass' }
    ],
    camera: { eye: [1,0.5,2], target: [0,0,0], up: [0,1,0], fov: 40 },
    lights: [{ position: [1,2,1], color: '#fff2e4', power: 12, radius: 0.3 }]
  }
  const { recipe } = run({ op: 'migrate', recipe: legacy })
  const materials = { brass: { color: '#b48f50', roughness: 0.3, metalness: 0.85 } }
  const probe = expand(recipe, { renderer: { mode: 'check', materials } })
  assert.deepEqual(probe.renderer.incompatibleIds, ['ring','ring-2'])
  const args = { variant: 'slim', renderer: { mode: 'strict', materials } }
  const ready = expand(recipe, args)
  assert.deepEqual(ready, expand(legacy, args))
  assert.equal(ready.scene.schema, 'roccia.solids/1')
  assert.deepEqual(ready.scene.objects.map(o => o.id), ['handle','ring','ring-2'])
})

test('the guide portico expands identically before and after migration', () => {
  const guide = readFileSync(new URL('../../guides/toolkit-recipes.md', import.meta.url), 'utf8')
  const request = JSON.parse(guide.match(/```json\s+([\s\S]*?)```/)[1])
  const { scene, ...header } = request.recipe
  const legacy = { ...header, schema: 'vision.recipe/1', ...scene }
  const original = JSON.stringify(legacy)
  const migrated = run({ op: 'migrate', recipe: legacy }).recipe
  const expected = run(request)
  assert.equal(expected.id, 'portico')
  assert.deepEqual(run({ ...request, recipe: legacy }), expected)
  assert.deepEqual(run({ ...request, recipe: migrated }), expected)
  assert.equal(JSON.stringify(legacy), original)
  const objects = expected.scene.objects
  assert.deepEqual(objects.map(o => o.id), ['column','column-2','column-3','column-4','column-5','beam'])
  assert.deepEqual(objects.slice(0,5).map(o => o.center[0]), [-4,-2,0,2,4])
  assert.ok(objects.slice(0,5).every(o => o.material === 'iron'))
  assert.equal(objects.at(-1).center[1], 1.6)
  const tall = run({ ...request, recipe: migrated, values: { ...request.values, height: 6 } })
  assert.equal(tall.scene.objects.at(-1).center[1], 3.1)
  assert.deepEqual(expand(migrated, { variant: 'open' }).scene.objects.map(o => o.id),
    ['column','column-2','column-3'])
})

test('migrated JSON remains byte stable with every combination of optional scene fields', () => {
  for (const extra of [{}, { camera }, { lights: [light] }, { camera, lights: [light] }]) {
    const legacy = { schema: 'vision.recipe/1', id: 'bench', ...base().scene, ...extra }
    const first = run({ op: 'migrate', recipe: legacy }).recipe
    assert.deepEqual(first.scene, { ...base().scene, ...extra })
    const serialized = JSON.stringify(first)
    const second = run({ op: 'migrate', recipe: JSON.parse(serialized) }).recipe
    assert.equal(JSON.stringify(second), serialized)
  }
})

test('one parameter can drive both the count and spacing without phantom translations', () => {
  const recipe = base()
  recipe.params = { n: { type: 'integer', min: 1, max: 64, default: 1 } }
  const item = recipe.scene.objects[0]
  item.repeat = { count: { $param: 'n' }, step: [
    { $param: 'n', scale: -1e6, offset: 64e6 }, 0, { $param: 'n', scale: 1e6, offset: -64e6 }
  ] }
  // With n copies the last displacement is (n - 1) * (64 - n) million, at most 992 million.
  for (let n = 1; n <= 64; n++) {
    const { objects } = expand(recipe, { values: { n } }).scene
    const end = (n - 1) * (64 - n) * 1e6
    assert.equal(objects.length, n)
    assert.deepEqual(objects.at(-1).center, [end, 0, end ? -end : 0])
  }
  item.center = [8e6, 0, -8e6]
  assert.deepEqual(expand(recipe, { values: { n: 32 } }).scene.objects.at(-1).center, [1e9,0,-1e9])
  item.center[0]++
  assert.throws(() => expand(recipe, { values: { n: 32 } }), /translated/)
  recipe.variants = { overflow: { n: 33 } }
  assert.throws(() => run({ op: 'validate', recipe }), /overflow.*translated/)
})

test('parameter combinations preserve the 256 reserved IDs regardless of visibility', () => {
  const recipe = base()
  recipe.params = {
    copies: { type: 'integer', min: 1, max: 64, default: 1 },
    visible: { type: 'boolean', default: false },
    spacing: { type: 'number', min: -2, max: 2, default: 0 },
    finish: finish()
  }
  recipe.variants = { full: { copies: 64, visible: true, spacing: 2, finish: 'gold' } }
  const seed = recipe.scene.objects[0]
  recipe.scene.objects = Array.from({ length: 4 }, (_, i) => ({
    ...seed, id: 'group' + i, enabled: i === 0 || { $param: 'visible' },
    center: [0,i,0], material: { $param: 'finish' },
    repeat: { count: { $param: 'copies' }, step: [{ $param: 'spacing' },0,0] }
  }))
  for (const copies of [1,64]) for (const visible of [false,true]) {
    for (const spacing of [-2,0,2]) for (const material of ['iron','gold']) {
      const values = { copies, visible, spacing, finish: material }
      const { objects } = expand(recipe, { variant: 'full', values }).scene
      const group = visible ? 3 : 0
      assert.equal(objects.length, (group + 1) * copies)
      assert.equal(new Set(objects.map(o => o.id)).size, objects.length)
      assert.equal(objects.at(-1).id, 'group' + group + (copies === 1 ? '' : '-64'))
      assert.deepEqual(objects.at(-1).center, [copies === 1 ? 0 : 63 * spacing, group, 0])
      assert.ok(objects.every(o => o.material === material))
    }
  }
  for (const copies of [0,1.5,65]) assert.throws(() => expand(recipe, { values: { copies } }), /copies/)
  recipe.scene.objects.push({ ...seed, id: 'overflow', enabled: false })
  assert.throws(() => expand(recipe), /256/)
})

test('diff records explicit default activation without breaking either direction', () => {
  const implicit = base(), explicit = base()
  explicit.scene.objects[0].enabled = true
  for (const [before, after] of [[implicit, explicit], [explicit, implicit]]) {
    const report = run({ op: 'diff', before, after, cases: [{}] })
    assert.deepEqual(report.changes, [{ path: 'scene.objects.body.enabled', kind: 'changed', breaking: false }])
    assert.equal(report.compatible, true)
    assert.equal(report.cases[0].identical, true)
  }
  for (const recipe of [implicit, explicit]) {
    recipe.scene.objects.push({ ...base().scene.objects[0], id: 'brace' })
  }
  explicit.scene.objects[0].enabled = false
  assert.equal(compare(implicit, explicit).compatible, false)
  assert.equal(compare(explicit, implicit).compatible, false)
})

test('diff measures loss of lights separately from omission of an empty list', () => {
  const recipes = [undefined, [], [light], [light, light]].map(lights => {
    const recipe = base()
    if (lights) recipe.scene.lights = lights
    return recipe
  })
  for (const before of recipes) for (const after of recipes) {
    const report = run({ op: 'diff', before, after, cases: [{}] })
    const fewer = (after.scene.lights?.length ?? 0) < (before.scene.lights?.length ?? 0)
    assert.equal(report.compatible, !fewer)
    assert.equal(report.changes.length, before === after ? 0 : 1)
    assert.equal(report.cases[0].lightsChanged, before !== after)
    assert.equal(report.cases[0].identical, before === after)
  }
})

test('diff isolates an invalid camera override and continues replaying subsequent cases', () => {
  const before = base()
  before.params = { depth: { type: 'number', min: 0, max: 10, default: 4 } }
  before.scene.camera = { ...camera, eye: [1,2,{ $param: 'depth' }], target: [0,0,0] }
  const after = structuredClone(before)
  after.scene.camera.eye[0] = 0
  assert.equal(compare(before, after).compatible, true)
  const cases = [{}, { values: { depth: 0 } }, { values: { depth: 10 } }]
  const report = run({ op: 'diff', before, after, cases })
  assert.equal(report.compatible, false)
  assert.deepEqual(report.cases.map(c => c.compatible), [true, false, true])
  assert.match(report.cases[1].error, /camera/)
  assert.equal(report.cases[2].cameraChanged, true)
  assert.equal(report.cases[2].changed.count, 0)
  assert.throws(() => run({ op: 'diff', before: after, after: before, cases }), /cases\.1 before.*camera/)
})

function personalRail() {
  const { scene, ...header } = structuredClone(info.example.recipe)
  const before = { ...header, schema: 'vision.recipe/1', ...scene, camera, lights: [light] }
  before.params.offset = { type: 'number', min: -4, max: 4, default: 1 }
  before.params.rail = { type: 'boolean', default: true }
  before.params.finish = finish()
  before.variants.long = { count: 6, offset: 2, rail: true, finish: 'gold' }
  before.objects[0].center[2] = { $param: 'offset' }
  before.objects[0].material = { $param: 'finish' }
  before.objects.push({ ...base().scene.objects[0], enabled: { $param: 'rail' } })
  return { before, after: run({ op: 'migrate', recipe: before }).recipe }
}

test('migration and planUpdate replay legacy personal selections, including false and zero', () => {
  const { before, after } = personalRail()
  const custom = { variant: 'long', values: { offset: 0, rail: false, count: 5, finish: 'iron' } }
  const cases = [{}, { variant: 'long' }, custom]
  const input = { op: 'planUpdate', before, after, cases }
  const saved = structuredClone(input)
  const plan = run(input)
  assert.deepEqual(input, saved)
  assert.deepEqual(plan, JSON.parse(JSON.stringify(plan)))
  assert.deepEqual(plan, run(input))
  assert.equal(plan.from, 'vision.recipe/1')
  assert.equal(plan.to, 'vision.recipe/2')
  assert.equal(plan.status, 'keep')
  assert.equal(plan.compatible, true)
  assert.deepEqual(plan.changes, [])
  assert.deepEqual(plan.cases.map(c => c.selection), cases)
  for (const c of plan.cases) {
    assert.equal(c.status, 'keep')
    assert.equal(c.identical, true)
    assert.equal(Object.hasOwn(c, 'preserve'), false)
    assert.deepEqual(expand(after, c.selection), expand(before, cases[c.index]))
  }
  const objects = expand(after, custom).scene.objects
  assert.equal(objects.length, 5)
  assert.ok(objects.every(o => o.center[2] === 0 && o.material === 'iron'))
  plan.cases[2].selection.values.count = 1
  assert.deepEqual(input, saved)
})

test('planUpdate pins only changed inherited values and verifies the proposed scene', () => {
  const { before, after } = personalRail()
  after.variants.long.finish = 'iron'
  after.variants.long.offset = -2
  const selection = { variant: 'long', values: { offset: 0, rail: false } }
  const request = { op: 'planUpdate', before, after, cases: [selection] }
  const plan = run(request)
  assert.equal(plan.status, 'review')
  assert.ok(plan.compatible)
  const [entry] = plan.cases
  assert.deepEqual(entry.changedValues, ['finish'])
  assert.deepEqual(entry.preserve, { variant: 'long', values: { offset: 0, rail: false, finish: 'gold' } })
  assert.deepEqual(expand(after, entry.preserve), expand(before, selection))
  assert.equal(run({ ...request, cases: [entry.preserve] }).status, 'keep')
  after.scene.objects[0].size[1] = 4
  assert.equal(Object.hasOwn(run(request).cases[0], 'preserve'), false)
})

test('planUpdate keeps lost IDs blocked until a verified override is selected', () => {
  const { before, after } = personalRail()
  after.variants.long.count = 2
  const request = { op: 'planUpdate', before, after, cases: [{ variant: 'long' }] }
  const plan = run(request)
  assert.equal(plan.status, 'blocked')
  assert.equal(plan.cases[0].removed.count, 4)
  assert.deepEqual(plan.cases[0].preserve, { variant: 'long', values: { count: 6 } })
  assert.equal(run({ ...request, cases: [plan.cases[0].preserve] }).status, 'keep')
  after.params.count.max = 5
  assert.equal(Object.hasOwn(run(request).cases[0], 'preserve'), false)
})

test('planUpdate never clamps user choices, silently drops a variant or conceals a breaking change', () => {
  const { before, after } = personalRail()
  after.params.count.max = 6
  delete after.variants.long
  const cases = [{ variant: 'long', values: { count: 5 } }, { values: { count: 8 } }, { values: { count: 5 } }]
  const request = { op: 'planUpdate', before, after, cases }
  const plan = run(request)
  assert.equal(plan.status, 'blocked')
  assert.deepEqual(plan.cases.map(c => c.status), ['blocked','blocked','keep'])
  assert.match(plan.cases[0].error, /long/)
  assert.match(plan.cases[1].error, /count/)
  assert.deepEqual(plan.cases.map(c => c.selection), cases)
  assert.ok(plan.cases.every(c => !Object.hasOwn(c, 'preserve')))
  assert.equal(run({ ...request, cases: [cases[2]] }).status, 'blocked')
  assert.throws(() => run({ ...request, cases: [{}, { values: { count: 9 } }] }), /cases\.1 before/)
  const diff = run({ ...request, op: 'diff' })
  assert.deepEqual(diff.changes, plan.changes)
  assert.deepEqual(Object.keys(diff.cases[0]), ['index','compatible','error'])
  assert.equal(Object.hasOwn(diff, 'status'), false)
})

test('planUpdate requires bounded explicit selections and accepts no write targets', () => {
  const input = { op: 'planUpdate', ...personalRail() }
  assert.throws(() => run(input), /cases/)
  for (const cases of [[], Array(9).fill({}), [{ path: 'example' }], [{ op: 'expand' }]]) {
    assert.throws(() => run({ ...input, cases }), /cases/)
  }
  assert.throws(() => run({ ...input, cases: [{}], write: true }), /unexpected field/)
  assert.equal(run({ ...input, cases: Array(8).fill({}) }).cases.length, 8)
})

test('guide update retries the six-post variant and keeps the five-post customization', () => {
  const { scene, ...header } = info.example.recipe
  const before = { ...header, schema: 'vision.recipe/1', ...scene }
  const after = run({ op: 'migrate', recipe: before }).recipe
  after.variants.long.count = 2
  const cases = [{ variant: 'long' }, { variant: 'long', values: { count: 5 } }]
  const plan = run({ op: 'planUpdate', before, after, cases })
  assert.deepEqual(plan.cases.map(c => c.status), ['blocked', 'keep'])
  assert.deepEqual(plan.cases[0].removed.ids, ['post-3','post-4','post-5','post-6'])
  const retry = run({ op: 'planUpdate', before, after, cases: [plan.cases[0].preserve, cases[1]] })
  assert.equal(retry.status, 'keep')
  assert.deepEqual(retry.cases.map(c => expand(after, c.selection).scene.objects.length), [6,5])
})

test('inherited choices remain visible when the scene no longer uses their values', () => {
  const before = { ...base(), params: { finish: finish() } }
  const after = structuredClone(before)
  after.params.finish.default = 'gold'
  const input = { op: 'planUpdate', before, after, cases: [{}] }
  const [entry] = run(input).cases
  assert.ok(entry.identical)
  assert.equal(entry.status, 'review')
  assert.deepEqual(entry.preserve, { values: { finish: 'iron' } })
  after.id = 'other'
  const renamed = run(input)
  assert.equal(renamed.status, 'blocked')
  assert.equal(Object.hasOwn(renamed.cases[0], 'preserve'), false)
})
