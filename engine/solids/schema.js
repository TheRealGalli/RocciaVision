import {checkCamera, checkObject, list, number, value} from './schema-values.js'
import {validateTracks} from './motion.js'

const schema = 'roccia.solids/1'
const sceneKeys = ['schema','size','fps','duration','samples','seed','background','ambient','exposure','camera','lights','materials','objects','tracks']
const cameraDefaults = {eye:[3,2,5], target:[0,0,0], up:[0,1,0], fov:38, aperture:0, focus:6}
const lightDefaults = {position:[3,6,4], color:'#fff2e4', power:50, radius:1}
const materialDefaults = {color:'#dadada', roughness:0.35, metalness:0, emission:0}
const opticalDefaults = {...materialDefaults, transmission:0, ior:1.5, absorption:[0,0,0]}
const sizes = {box:[1,1,1], sphere:[1,1,1], cylinder:[1,1,1], capsule:[1,2,1], torus:[1,0.25,1]}

// Make a fresh record with no inherited defaults. Inspect descriptors before
// reading values so a JS caller cannot inject getters in place of JSON data.
function record(raw, allowed, where) {
  if (!raw || typeof raw !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(raw)))
    throw new TypeError(where + ': expected a JSON object')
  const keys = Reflect.ownKeys(raw)
  if (!allowed && keys.length > 512) throw new RangeError(where + ': at most 512 materials')
  const out = Object.create(null)
  for (const key of keys) {
    if (typeof key !== 'string' || (allowed && !allowed.includes(key)))
      throw new TypeError(where + ': unexpected field ' + String(key).slice(0,80))
    if (!allowed) value('id', key, where)
    const d = Object.getOwnPropertyDescriptor(raw, key)
    if (!d.enumerable || d.value === undefined)
      throw new TypeError(where + '.' + key + ': expected JSON data')
    out[key] = d.value
  }
  return out
}

function fields(raw, defaults, where) {
  const keys = Object.keys(defaults)
  const input = record(raw, keys, where)
  const out = {}
  for (const key of keys)
    out[key] = value(key, Object.hasOwn(input,key) ? input[key] : defaults[key], where + '.' + key)
  return out
}

function materialsOf(raw) {
  const defs = record(raw, null, 'materials')
  const materials = {}
  for (const key of Object.keys(defs)) {
    const raw = defs[key]
    // Preserve the serialized form (and receipts) of existing opaque scenes.
    const optical = raw && ['transmission','ior','absorption'].some(k=>Object.hasOwn(raw,k))
    const material = fields(raw, optical ? opticalDefaults : materialDefaults, 'materials.' + key)
    if (material.transmission > 0 && material.metalness > 0)
      throw new RangeError('materials.'+key+': transmission requires metalness 0')
    materials[key] = material
  }
  if (!Object.hasOwn(defs,'default') && Object.keys(defs).length < 512)
    materials.default = fields({}, materialDefaults, 'materials.default')
  return materials
}

function objectsOf(raw, materials) {
  const ids = new Set()
  return list(raw,1,512,'objects').map((item, index) => {
    const where = 'objects[' + index + ']'
    const {id='object-' + (index+1), shape='sphere', center=[0,0,0], rotation=[0,0,0],
           material='default', size, round=0} =
      record(item, ['id','shape','center','rotation','material','size','round'], where)
    value('id',id,where + '.id')
    if (ids.has(id)) throw new TypeError(where + '.id: duplicate ' + id)
    ids.add(id)
    if (typeof shape !== 'string' || !Object.hasOwn(sizes,shape)) throw new TypeError(where + '.shape: unknown solid')
    value('id',material,where + '.material')
    if (!Object.hasOwn(materials,material)) throw new TypeError(where + '.material: unknown material ' + material)
    const obj = {
      id, shape, center:value('center',center,where + '.center'),
      size:value('size',size === undefined ? sizes[shape] : size,where + '.size'),
      rotation:value('rotation',rotation,where + '.rotation'),
      material, round:value('round',round,where + '.round')
    }
    checkObject(obj, where)
    return obj
  })
}

function freeze(v) {
  if (v && typeof v === 'object') {
    for (const key of Object.keys(v)) freeze(v[key])
    Object.freeze(v)
  }
  return v
}

/** Parse an untrusted, data-only scene. All nested output belongs to the result. */
export function normalizeScene(raw) {
  const {schema:version=schema, size=[640,360], fps=30, duration=2, samples=4, seed=1,
    background='#24222a', ambient=0.2, exposure=0, camera={}, lights=[{}], materials={}, objects,
    tracks=[]} = record(raw,sceneKeys,'scene')
  if (version !== schema) throw new TypeError('scene.schema: expected ' + schema)
  const scene = {
    schema,
    size:list(size,2,2,'size').map((x,i) => number(x,16,4096,'size[' + i + ']',true)),
    fps:number(fps,1,60,'fps'), duration:number(duration,0.01,300,'duration'),
    samples:number(samples,1,256,'samples',true), seed:number(seed,0,0xffffffff,'seed',true),
    background:value('color',background,'background'), ambient:value('ambient',ambient),
    exposure:value('exposure',exposure), camera:fields(camera,cameraDefaults,'camera'),
    lights:list(lights,0,16,'lights').map((light,i) => fields(light,lightDefaults,'lights[' + i + ']')),
    materials:materialsOf(materials)
  }
  checkCamera(scene.camera)
  scene.objects = objectsOf(objects,scene.materials)
  scene.tracks = validateTracks(tracks,scene)
  for (const {path} of scene.tracks) {
    const [group,id,field] = path.split('.')
    if (group==='materials' && field==='metalness' && scene.materials[id].transmission>0)
      throw new RangeError(path+': metalness animation unsupported on transmitting materials')
  }
  return freeze(scene)
}
