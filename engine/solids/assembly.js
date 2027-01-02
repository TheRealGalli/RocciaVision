// Adapt already flattened toolkit assemblies, without re-evaluating recipes.
import {normalizeScene} from './schema.js'
import {list, number, value} from './schema-values.js'
import {prepare} from './geometry.js'

const metres = {mm:.001, cm:.01, m:1}
// Visual starting points only. Labels are not physical material certificates.
const swatches = {
  steel:{color:'#a7b0bc',roughness:.27,metalness:.93},
  aluminum:{color:'#c0c6ce',roughness:.34,metalness:.9},
  brass:{color:'#d2a055',roughness:.28,metalness:.93},
  copper:{color:'#cb8057',roughness:.29,metalness:.95},
  gold:{color:'#e4b453',roughness:.2,metalness:.97},
  rubber:{color:'#292a2c',roughness:.82,metalness:0}
}

// Supplied records are JSON data. Inspect descriptors before accessing their
// values, including the fields used for auto-framing and palette overrides.
function record(input,where,limit) {
  if (!input || typeof input !== 'object' ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(input)))
    throw new TypeError(where+': expected a plain record')
  const keys = Reflect.ownKeys(input)
  if (keys.length > limit) throw new RangeError(where+': too many fields')
  const out = Object.create(null)
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(input,k)
    if (typeof k !== 'string' || !d.enumerable || d.value === undefined)
      throw new TypeError(where+': expected JSON data')
    out[k] = d.value
  }
  return out
}

function simple(id) {
  return /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/.test(id) &&
    id !== 'prototype' && !Object.hasOwn(Object.prototype,id)
}

// A short deterministic suffix keeps nested paths identifiable even if their
// readable parts truncate or share punctuation. Reserve literal IDs first.
function names(ids) {
  const aliases = Object.create(null)
  const used = new Set(ids.filter(simple))
  for (const id of [...new Set(ids)].sort()) {
    if (simple(id)) { aliases[id] = id; continue }
    let h = 2166136261
    for (let i=0; i<id.length; i++) h = Math.imul(h ^ id.charCodeAt(i),16777619)
    const stem = 'p_' + id.replace(/[^A-Za-z0-9_-]+/g,'_').slice(0,46) + '_' +
      (h>>>0).toString(16).padStart(8,'0')
    let alias = stem
    for (let i=2; used.has(alias); i++) alias = stem+'_'+i
    used.add(alias)
    aliases[id] = alias
  }
  return aliases
}

function palette(rows, overrides) {
  const ids = names(rows.map(obj=>obj.material))
  const materials = Object.create(null)
  for (const original of Object.keys(ids)) {
    const label = original.trim().toLowerCase().replace(/^aluminium$/,'aluminum')
    materials[ids[original]] = Object.hasOwn(swatches,label) ? swatches[label] : {}
  }
  const supplied = new Set()
  for (const key of Object.keys(overrides)) {
    const id = Object.hasOwn(ids,key) ? ids[key] : value('id',key,'materials')
    if (supplied.has(id)) throw new TypeError('materials: duplicate override for '+id)
    supplied.add(id)
    materials[id] = {...materials[id],...record(overrides[key],'materials.'+id,4)}
  }
  return {materials,ids}
}

function stage(objects,opts) {
  const low = [Infinity,Infinity,Infinity], high = [-Infinity,-Infinity,-Infinity]
  for (const [i,obj] of objects.entries()) {
    const {lo,hi} = prepare(obj,i)
    for (let k=0;k<3;k++) {
      low[k] = Math.min(low[k],lo[k])
      high[k] = Math.max(high[k],hi[k])
    }
  }
  const camera = record(Object.hasOwn(opts,'camera')?opts.camera:{},'camera',6)
  const target = Object.hasOwn(camera,'target') ? value('target',camera.target) :
    low.map((x,k)=>(x+high[k])/2)
  const radius = Math.hypot(...target.map((x,k)=>Math.max(Math.abs(x-low[k]),Math.abs(x-high[k]))))
  const [width,height] = Object.hasOwn(opts,'size') ?
    list(opts.size,2,2,'size').map(x=>number(x,16,4096,'size',true)) : [640,360]
  const fov = Object.hasOwn(camera,'fov') ? value('fov',camera.fov) : 38
  const half = Math.atan(Math.tan(fov*Math.PI/360)*Math.min(1,width/height))
  const distance = 1.1*radius/Math.sin(half)
  const eye = Object.hasOwn(camera,'eye') ? value('eye',camera.eye) :
    [3,2,5].map((x,k)=>target[k]+distance*x/Math.sqrt(38))
  const focus = Math.max(.0001,Math.hypot(...eye.map((x,k)=>x-target[k])))
  const result = {camera:{focus,...camera,target,eye}}
  if (!Object.hasOwn(opts,'lights')) {
    // Match the falloff floor in the CPU shader so a millimetre part and
    // the same assembly at metre scale get comparable illumination.
    const soft = (offset,power,color,size) => ({
      color, position:offset.map((x,k)=>target[k]+x*radius),
      power:Math.min(1e8,power*(.01+radius*radius*offset.reduce((n,x)=>n+x*x,0))),
      radius:radius*size
    })
    result.lights = [soft([2,3,2],3.2,'#fff2e4',.8),soft([-2,1,-1],1.9,'#dae9ff',.6)]
  }
  return result
}

/** Translate toolkit.run(...) output to metres. Camera, light and track
 * overrides in base are already in scene units (metres, degrees, seconds).
 * idMap resolves original expanded paths to valid scene object identifiers.
 */
export function fromAssembly(assembly,base={}) {
  const source = record(assembly,'assembly',16)
  if (typeof source.unit !== 'string' || !Object.hasOwn(metres,source.unit))
    throw new TypeError('assembly.unit: expected mm, cm or m')
  const scale = metres[source.unit]
  const opts = record(base,'base',16)
  if (Object.hasOwn(opts,'objects')) throw new TypeError('base.objects: geometry comes from assembly')
  const objects = list(source.objects,1,512,'assembly.objects')
  if (Object.hasOwn(source,'count') && source.count !== objects.length)
    throw new RangeError('assembly.count: expected number of expanded objects')
  const unique = new Set()
  const rows = objects.map((raw,i)=>{
    const where = 'assembly.objects['+i+']'
    const {id,shape,center,size,rotation,material='default'} = record(raw,where,6)
    if (typeof id !== 'string' || !id.trim() || id.length>192 || /[\x00-\x1f]/.test(id) || unique.has(id))
      throw new TypeError(where+'.id: expected a unique assembly path')
    unique.add(id)
    if (typeof material !== 'string' || !material.trim() || material.length>64 || /[\x00-\x1f]/.test(material))
      throw new TypeError(where+'.material: expected a short label')
    if (!['box','sphere','cylinder','capsule','torus'].includes(shape))
      throw new TypeError(where+'.shape: expected an expanded primitive')
    const metric = (v,field) => list(v,3,3,where+'.'+field).map(n=>
      number(n,field==='size'?1e-9:-1e6,1e6,where+'.'+field)*scale)
    return {id,shape,center:metric(center,'center'),size:metric(size,'size'),
      rotation:value('rotation',rotation,where+'.rotation'),material}
  })
  const idMap = names([...unique])
  const overrides = record(Object.hasOwn(opts,'materials')?opts.materials:{},'materials',512)
  const {materials,ids} = palette(rows,overrides)
  for (const row of rows) {
    row.id = idMap[row.id]
    row.material = ids[row.material]
  }
  const scene = normalizeScene({...opts,...stage(rows,opts),objects:rows,materials})
  return {scene,idMap:Object.freeze(idMap)}
}
