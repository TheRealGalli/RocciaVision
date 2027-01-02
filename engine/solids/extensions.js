// Local, declarative scene templates. The caller supplies the trusted project
// directory. No file name, path, expression or import is taken from a template.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {acquireSaveLock} from './save-lock.js'
import {bindScene} from './bindings.js'
import {types} from 'node:util'
import {normalizeScene} from './schema.js'
import {list, number, value} from './schema-values.js'

const schema = 'roccia.solids.extension/1'
const maxBytes = 512 * 1024
const maxDepth = 32
const validId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(id)
const same = (a,b) => a.dev === b.dev && a.ino === b.ino
const safe = key => key !== 'prototype' && !Object.hasOwn(Object.prototype,key)

function folder(dir) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw Error('Expected an absolute project directory')
  const root = path.resolve(dir)
  if (!fs.lstatSync(root).isDirectory()) throw Error('Expected a project directory without symlinks')
  const base = path.join(fs.realpathSync(root),'extensions')
  const stat = fs.lstatSync(base,{throwIfNoEntry:false})
  if (!stat) return null
  if (!stat.isDirectory()) throw Error('extensions must be a directory without symlinks')
  return {base,stat}
}

// Reject extreme nesting before JSON.parse allocates all nested containers.
// Allow the extension envelope and scene root in addition to the 32 scene
// levels. JSON.parse remains responsible for syntax and escape validation.
function checkNesting(text) {
  let quoted = false, depth = 0
  for (let i=0; i<text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
    } else if (c === '"') quoted = true
    else if (c === '{' || c === '[') {
      if (++depth > maxDepth+2) throw RangeError('Scene exceeds '+maxDepth+' levels')
    } else if (c === '}' || c === ']') depth--
  }
}

function read(home,id,budget) {
  if (!home) throw Error('Missing extensions directory')
  const file = path.join(home.base,id+'.json')
  const checkDir = () => {
    if (!same(home.stat,fs.lstatSync(home.base))) throw Error('Directory changed during read')
  }
  checkDir()
  const before = fs.lstatSync(file,{throwIfNoEntry:false})
  if (!before) throw Error('Missing extension file')
  if (!before.isFile() || before.nlink !== 1) throw Error('Expected a regular file without links')
  if (before.size > maxBytes) throw RangeError('File exceeds 512 KiB')
  if (budget && before.size > budget.remaining) throw RangeError('Catalog exceeds 4 MiB')
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK} = fs.constants
  const fd = fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
  try {
    const verify = () => {
      checkDir()
      const current = fs.fstatSync(fd)
      if (!current.isFile() || current.nlink !== 1 || !same(before,current) ||
          current.size !== before.size || current.ctimeMs !== before.ctimeMs ||
          !same(current,fs.lstatSync(file))) throw Error('File changed during read')
    }
    verify()
    // Never allocate using a size observed after opening a potentially growing file.
    const bytes = Buffer.alloc(before.size)
    for (let at=0; at<bytes.length;) {
      const n = fs.readSync(fd,bytes,at,bytes.length-at,at)
      if (!n) throw Error('Incomplete file')
      // A file skipped for lack of budget leaves room for smaller records.
      if (budget) budget.remaining -= n
      at += n
    }
    verify()
    let text
    try { text = new TextDecoder('utf-8',{fatal:true}).decode(bytes) }
    catch { throw SyntaxError('Expected UTF-8 JSON') }
    checkNesting(text)
    try { return JSON.parse(text) }
    catch { throw SyntaxError('Expected UTF-8 JSON') }
  } finally { fs.closeSync(fd) }
}

function record(input,where,allowed) {
  if (!input || typeof input !== 'object' || types.isProxy(input) ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(input))) throw TypeError(where+': expected JSON object')
  const keys = Reflect.ownKeys(input)
  if (keys.length > 64) throw RangeError(where+': at most 64 fields')
  for (const key of keys) {
    if (typeof key !== 'string' || !safe(key) || (allowed && !allowed.includes(key)))
      throw TypeError(where+': invalid field '+String(key).slice(0,64))
    const d = Object.getOwnPropertyDescriptor(input,key)
    if (!d.enumerable || !Object.hasOwn(d,'value') || d.value === undefined)
      throw TypeError(where+'.'+key+': expected JSON data')
  }
  return input
}

function label(v,where,max) {
  if (typeof v !== 'string' || v.length > max || /[\x00-\x1f\x7f]/.test(v) || !v.trim())
    throw TypeError(where+': expected a text label of 1..'+max+' characters')
  return v.trim()
}

function parameter(name,spec) {
  const where = 'params.'+name
  value('id',name,'parameter name')
  const {type,min=-Number.MAX_VALUE,max=Number.MAX_VALUE,values} =
    record(spec,where,['type','default','min','max','values','description'])
  if (spec.description !== undefined) label(spec.description,where+'.description',160)
  if (type !== 'enum' && values !== undefined) throw TypeError(where+': values requires enum')
  if (type === 'number' || type === 'integer' || type === 'vec3') {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max)
      throw RangeError(where+': expected finite min <= max')
    const check = n => number(n,min,max,where,type === 'integer')
    if (type === 'vec3') return v => {
      if (types.isProxy(v)) throw TypeError(where+': expected JSON vector')
      return list(v,3,3,where).map(check)
    }
    return check
  }
  if ('min' in spec || 'max' in spec) throw TypeError(where+': bounds require numeric type')
  if (type === 'color') return v => value('color',v,where)
  if (type === 'enum') {
    list(values,1,32,where+'.values').forEach(v=>value('id',v,where+'.values'))
    if (new Set(values).size !== values.length) throw Error(where+': duplicate option')
    return v => {
      if (!values.includes(v)) throw RangeError(where+': expected one of '+values.join(', '))
      return v
    }
  }
  throw TypeError(where+': expected number, integer, vec3, color or enum')
}

function substitute(node,values,used,depth=0) {
  if (depth > maxDepth) throw RangeError('Scene exceeds '+maxDepth+' levels')
  if (Array.isArray(node)) return node.map(child=>substitute(child,values,used,depth+1))
  if (!node || typeof node !== 'object') return node
  if (Object.hasOwn(node,'$param')) {
    const key = node.$param
    if (Object.keys(node).length !== 1 || typeof key !== 'string') throw TypeError('Expected {"$param":"name"} alone')
    if (!Object.hasOwn(values,key)) throw Error('Undeclared parameter '+key.slice(0,64))
    used.add(key)
    return values[key]
  }
  const out = {}
  for (const [key,child] of Object.entries(node)) {
    if (!safe(key) || key.startsWith('$')) throw TypeError('Invalid scene field '+key.slice(0,64))
    out[key] = substitute(child,values,used,depth+1)
  }
  return out
}

function load(home,id,params,budget,definition) {
  try {
    const doc = record(definition??read(home,id,budget),'extension',['schema','title','description','params','scene'])
    if (doc.schema !== schema) throw TypeError('Expected '+schema)
    const title = doc.title === undefined ? id : label(doc.title,'title',96)
    const description = doc.description === undefined ? '' : label(doc.description,'description',240)
    const defs = record(doc.params === undefined ? {} : doc.params,'params')
    record(params,'overrides',Object.keys(defs))
    const values = Object.create(null), overrides = Object.create(null)
    for (const [key,spec] of Object.entries(defs)) {
      const check = parameter(key,spec)
      if (!Object.hasOwn(spec,'default')) throw TypeError('params.'+key+': missing default')
      values[key] = check(spec.default)
      if (Object.hasOwn(params,key)) overrides[key] = check(params[key])
    }
    const used = new Set()
    const build = () => {
      const scene = normalizeScene(substitute(doc.scene,values,used))
      if (Buffer.byteLength(JSON.stringify(scene)) > maxBytes) throw RangeError('Expanded scene exceeds 512 KiB')
      return scene
    }
    const base = build()
    for (const key of Object.keys(defs)) if (!used.has(key)) throw Error('Unused parameter '+key)
    if (budget) return {id,title,description,params:defs}
    if (!Object.keys(overrides).length) return base
    Object.assign(values,overrides)
    return build()
  } catch (e) {
    throw Error('extensions/'+id+'.json: '+(e.syscall ? 'Read failed ('+e.code+')' : e.message))
  }
}

export function expandExtension(dir,id,params={}) {
  if (!validId(id)) throw TypeError('Invalid extension id: use 1..61 ASCII letters, numbers, - or _, starting with a letter or number')
  return load(folder(dir),id,params)
}

function scan(home,adding=0) {
  const ids = [], handle = fs.opendirSync(home.base)
  try {
    let count = 0
    for (let entry; (entry=handle.readSync());) {
      if (++count + Number(adding>0) > 4096) throw RangeError('Too many entries in extensions')
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue
      const id = entry.name.slice(0,-5)
      if (!validId(id)) continue
      ids.push(id)
      if (ids.length + Number(adding>0) > 64) throw RangeError('At most 64 local extensions')
    }
  } finally { handle.closeSync() }
  if (adding) {
    for (const id of ids) {
      adding+=fs.lstatSync(path.join(home.base,id+'.json')).size
      if (adding>4*1024*1024) throw RangeError('Catalog would exceed 4 MiB')
    }
  }
  return ids.sort()
}

export function catalogExtensions(dir,{extension,compact=false}={}) {
  if (typeof compact!=='boolean') throw TypeError('compact must be boolean')
  if (extension!==undefined && !validId(extension)) throw TypeError('Invalid extension id')
  const home = folder(dir)
  if (!home) return []
  const budget = {remaining:4*1024*1024}
  const ids = extension===undefined ? scan(home) : [extension]
  return ids.map(id=>{
    try {
      const row = load(home,id,{},budget)
      return compact ? {id,title:row.title,parameters:Object.keys(row.params).length} : row
    }
    catch (e) { return {id,error:e.message.slice(0,240)} }
  })
}

// A template is a portable snapshot of one saved revision. Re-expand the
// serialized document before touching disk so catalog and renderer agree.
export function saveTemplate(store,scene,template) {
  const {id,title,description,bindings} = record(template,'template',['id','title','description','bindings'])
  if (!validId(id)) throw TypeError('Invalid template id')
  const doc = {schema,title:title===undefined ? id : label(title,'title',96)}
  if (description!==undefined) doc.description=label(description,'description',240)
  const original=JSON.stringify(scene)
  if (Buffer.byteLength(original)>maxBytes) throw RangeError('Scene exceeds 512 KiB. Reduce the scene before creating a template.')
  Object.assign(doc,bindScene(scene,bindings))
  const text=JSON.stringify(doc)+'\n'
  const bytes=Buffer.byteLength(text)
  if (bytes>maxBytes) throw RangeError('Template exceeds 512 KiB. Reduce the scene or the bindings.')
  const base=load(null,id,{},null,JSON.parse(text))
  if (JSON.stringify(base)!==original) throw Error('Template defaults changed the saved scene')

  return publishTemplate(store,id,text,bytes,doc.params)
}

// Read exactly one bounded snapshot. Re-encode validated JSON rather than
// copying raw bytes, links, or any of the source project's other files.
export function copyTemplate(source,openTarget,id) {
  if (!validId(id)) throw TypeError('Invalid extension id')
  source.extensionDir()
  const home=folder(source.dir)
  const doc=read(home,id)
  if (!scan(home).includes(id)) throw Error('Check extension name and case')
  source.extensionDir()
  load(null,id,{},null,doc)
  const text=JSON.stringify(doc)
  const bytes=Buffer.byteLength(text)
  if (bytes>maxBytes) throw RangeError('Template exceeds 512 KiB')
  return publishTemplate(openTarget(),id,text,bytes,doc.params??{})
}

function publishTemplate(store,id,text,bytes,params) {
  // Serialize quota checks across writers. A competing writer outside this
  // protocol still cannot lose an existing file to our exclusive link.
  store.extensionDir()
  const release=acquireSaveLock(path.join(store.dir,'.rv-extensions.lock'))
  try {
    const dir=store.extensionDir(true)
    const home=folder(store.dir)
    const dest=path.join(dir,id+'.json')
    const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false})
    if (stat(dest)) throw Error('Template already exists. Choose a new ID.')
    scan(home,bytes)
    const tmp=path.join(store.dir,'.rv-template-'+randomUUID()+'.tmp')
    store.extensionDir()
    const fd=fs.openSync(tmp,'wx',0o600)
    const originalFile=fs.fstatSync(fd)
    const owns=()=>{
      store.extensionDir()
      const current=stat(tmp)
      return current && same(originalFile,current)
    }
    try {
      fs.writeFileSync(fd,text)
      const written=fs.fstatSync(fd)
      if (!owns() || written.size!==bytes || written.nlink!==1 || !same(home.stat,fs.lstatSync(dir)))
        throw Error('Template staging changed before publication')
      fs.linkSync(tmp,dest)
    } finally {
      fs.closeSync(fd)
      if (owns()) fs.unlinkSync(tmp)
    }
    return {extension:id,file:'extensions/'+id+'.json',bytes,parameters:Object.keys(params)}
  } finally { release() }
}
