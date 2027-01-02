// Expose selected static fields of a normalized scene as local parameters.
// Build the address book from known fields. Never walk a supplied path.
import {types} from 'node:util'
import {normalizeScene} from './schema.js'
import {list, number, value} from './schema-values.js'

export function record(input,where,allowed) {
  if (!input || typeof input!=='object' || types.isProxy(input) ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(input)))
    throw TypeError(where+': expected a JSON object')
  const keys=Reflect.ownKeys(input)
  if (keys.length>64) throw RangeError(where+': at most 64 fields')
  const out=Object.create(null)
  for (const key of keys) {
    if (typeof key!=='string' || (allowed && !allowed.includes(key)))
      throw TypeError(where+': unexpected field')
    const d=Object.getOwnPropertyDescriptor(input,key)
    if (!d.enumerable || !Object.hasOwn(d,'value') || d.value===undefined)
      throw TypeError(where+': expected JSON data')
    out[key]=d.value
  }
  return out
}

function specFor(name,spec,initial) {
  const type=Array.isArray(initial)?'vec3':typeof initial==='string'?'color':'number'
  const param={type,default:initial}
  if ('description' in spec) {
    const s=spec.description
    if (typeof s!=='string' || !s.trim() || s.length>160 || /[\x00-\x1f\x7f]/.test(s))
      throw TypeError(name+': invalid description')
    param.description=s.trim()
  }
  for (const bound of ['min','max']) if (bound in spec) {
    if (type==='color' || !Number.isFinite(spec[bound]))
      throw TypeError(name+': bounds require finite numbers and a numeric field')
    param[bound]=spec[bound]
  }
  if (type!=='color') for (const n of type==='vec3'?initial:[initial])
    number(n,param.min??-Number.MAX_VALUE,param.max??Number.MAX_VALUE,name+' default')
  return param
}

function addressBook(scene) {
  const fields=new Map()
  function group(target,prefix,names) {
    for (const key of names) {
      const field=prefix+key
      fields.set(field,{field,target,key})
      if (Array.isArray(target[key])) {
        for (const [i,axis] of ['x','y','z'].entries())
          fields.set(field+'.'+axis,{field,target:target[key],key:i})
      }
    }
  }
  group(scene,'',['ambient','exposure','background'])
  group(scene.camera,'camera.',['eye','target','up','focus','fov','aperture'])
  for (const [id,material] of Object.entries(scene.materials))
    group(material,'materials.'+id+'.',['color','metalness','roughness','emission',
      ...(Object.hasOwn(material,'transmission')?['transmission','ior','absorption']:[])])
  scene.lights.forEach((light,i)=>group(light,'lights.'+i+'.',['position','power','color','radius']))
  for (const object of scene.objects) {
    const prefix='objects.'+object.id+'.'
    group(object,prefix,['center','size','rotation'])
    if (object.shape==='box') group(object,prefix,['round'])
  }
  return fields
}

// Normalized scenes are frozen trees. Avoid invoking getters even if a JS
// caller passes a different frozen object in place of a normalized scene.
function copyData(node,depth=0) {
  if (typeof node==='number' || typeof node==='string') return node
  if (depth>12 || !node || typeof node!=='object' || types.isProxy(node) || !Object.isFrozen(node))
    throw TypeError('Expected normalized scene')
  const array=Array.isArray(node)
  if (Object.getPrototypeOf(node)!==(array?Array.prototype:Object.prototype))
    throw TypeError('Expected normalized scene')
  const out=array?[]:{}
  for (const key of Reflect.ownKeys(node)) {
    if (array && key==='length') continue
    const d=Object.getOwnPropertyDescriptor(node,key)
    if (typeof key!=='string' || Object.hasOwn(Object.prototype,key) || !d.enumerable || !Object.hasOwn(d,'value'))
      throw TypeError('Expected normalized scene')
    out[key]=copyData(d.value,depth+1)
  }
  return out
}

export function bindScene(scene,bindings) {
  const entries=Object.entries(record(bindings,'bindings'))
  if (!entries.length) throw RangeError('bindings: at least one parameter required')
  const copy=copyData(scene)
  if (copy.schema!=='roccia.solids/1') throw TypeError('Expected normalized scene')
  const fields=addressBook(copy), animated=new Set(copy.tracks.map(t=>t.path))
  const claimed=new Set(), parents=new Set(), params={}
  let budget=512
  for (const [name,raw] of entries) {
    value('id',name,'parameter name')
    const spec=record(raw,name,['path','paths','min','max','description'])
    if (('path' in spec)===('paths' in spec) || types.isProxy(spec.paths))
      throw TypeError(name+': supply path or paths')
    const paths='path' in spec?[spec.path]:list(spec.paths,1,64,name+'.paths')
    if ((budget-=paths.length)<0) throw RangeError('bindings: at most 512 paths')
    let initial
    for (const path of paths) {
      if (typeof path!=='string' || path.length>96 || !fields.has(path))
        throw TypeError(name+': unknown field or missing target')
      const {field,target,key}=fields.get(path)
      if (animated.has(field)) throw Error(name+': animated field '+field)
      if (claimed.has(path) || claimed.has(field) || parents.has(path))
        throw Error(name+': overlapping binding '+path)
      claimed.add(path)
      parents.add(field)
      const current=target[key]
      if (initial===undefined) initial=current
      else if (Array.isArray(initial) ? !Array.isArray(current) || initial.some((v,i)=>v!==current[i]) : initial!==current)
        throw Error(name+': all paths must have the same default')
      target[key]={$param:name}
    }
    params[name]=specFor(name,spec,initial)
  }
  return {params,scene:copy}
}

// Apply the whole edit before checking joint constraints such as equal torus
// diameters or camera direction. A rejected edit leaves the revision intact.
export function staticEdits(scene,set,tracks) {
  const changes=record(set,'set')
  const entries=Object.entries(changes)
  if (!entries.length) throw RangeError('set: at least one field required')
  const copy=copyData(scene)
  if (copy.schema!=='roccia.solids/1') throw TypeError('Expected normalized scene')
  if (tracks) copy.tracks=tracks
  const fields=addressBook(copy), animated=new Set(copy.tracks.map(t=>t.path))
  for (const key of ['samples','seed','size','fps','duration'])
    fields.set(key,{field:key,target:copy,key})
  for (const [path,next] of entries) {
    if (path.length>96 || !fields.has(path)) throw TypeError('set: unknown field or missing target '+path.slice(0,96))
    const {field,target,key}=fields.get(path)
    if (animated.has(field)) throw Error('set: animated field '+field)
    if (field!==path && Object.hasOwn(changes,field)) throw Error('set: overlapping edits '+field+' and '+path)
    if (types.isProxy(next)) throw TypeError('set: expected JSON data for '+path)
    const previous=target[key]
    if (Array.isArray(previous)) {
      const n=previous.length
      list(next,n,n,path)
      if (!next.every(Number.isFinite)) throw TypeError('set: expected finite numbers for '+path)
    } else if (typeof previous==='string' ? typeof next!=='string' : !Number.isFinite(next)) {
      throw TypeError('set: expected '+typeof previous+' for '+path)
    }
    target[key]=next
  }
  return normalizeScene(copy)
}
