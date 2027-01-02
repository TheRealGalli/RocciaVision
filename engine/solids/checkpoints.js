// Project-private, disposable RGBA8 checkpoints. No path is taken from a
// scene. A missing, foreign, truncated or changed file is always a cache miss.
import fs from 'node:fs'
import path from 'node:path'
import {createHash, randomUUID} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import {promisify} from 'node:util'

const write = promisify(fs.writeFile)
const digest = value => createHash('sha256').update(value).digest('hex')
const stat = p => fs.lstatSync(p, {throwIfNoEntry:false,bigint:true})
const regular = s => s?.isFile() && s.nlink === 1n
const same = (a,b) => a && b && a.dev === b.dev && a.ino === b.ino
const unchanged = (a,b) => regular(b) && same(a,b) && a.size === b.size && a.ctimeNs === b.ctimeNs
const entry = /^([a-f0-9]{64})\.(\d{1,5})\.([a-f0-9]{64})\.([a-f0-9]{64})\.rgba$/
const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK} = fs.constants
const readFlags = O_RDONLY | O_NOFOLLOW | O_NONBLOCK
function integer(value,min,max) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new RangeError('Checkpoint integer out of range')
}

// Hash JSON values only. Object order is immaterial, array order is significant.
// Never invoke toJSON, accessors or inherited properties on the scene.
function fingerprint(input,width,height,frames) {
  const hash = createHash('sha256').update(JSON.stringify(['solids-rgba8-v1',width,height,frames]))
  let remaining = 8*1024*1024, nodes = 500000
  function fail() { throw new TypeError('Expected bounded JSON checkpoint input') }
  function add(text) {
    if ((remaining -= Buffer.byteLength(text)) < 0) fail()
    hash.update(text)
  }
  function visit(v,depth) {
    if (depth > 64 || --nodes < 0) fail()
    if (v === null || typeof v === 'boolean' || Number.isFinite(v) || typeof v === 'string') {
      if (typeof v === 'string' && v.length > remaining) fail()
      add(JSON.stringify(v))
      return
    }
    if (typeof v !== 'object') fail()
    const array = Array.isArray(v)
    if (!array && ![null,Object.prototype].includes(Object.getPrototypeOf(v))) fail()
    const keys = Reflect.ownKeys(v)
    if (array) {
      if (keys.length !== v.length+1 || keys.pop() !== 'length') fail()
    } else {
      if (keys.some(k => typeof k !== 'string')) fail()
      keys.sort()
    }
    add(array ? '[' : '{')
    for (const k of keys) {
      const field = Object.getOwnPropertyDescriptor(v,k)
      if (!field?.enumerable || !Object.hasOwn(field,'value')) fail()
      if (!array) add(JSON.stringify(k)+':')
      visit(field.value,depth+1)
      add(',')
    }
    add(array ? ']' : '}')
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail()
  visit(input,0)
  return hash.digest('hex')
}

function directory(dir,create) {
  if (create) try { fs.mkdirSync(dir,{mode:0o700}) }
  catch (e) { if (e.code !== 'EEXIST') throw e }
  const s = stat(dir)
  return s?.isDirectory() ? s : null
}

// One project-wide writer, including across CLI and MCP processes. The unique
// token doubles as the temporary payload. Only its owner or a later process
// observing a dead PID can remove that exact name. No recursive removal.
async function exclusive(space,fn) {
  const {staging,owner,trusted,signal} = space
  const lock = path.join(staging,'active')
  const token = path.join(lock,owner+'.'+process.pid+'.'+randomUUID())
  while (trusted()) {
    if (signal?.aborted) return false
    try { fs.mkdirSync(lock,{mode:0o700}); break }
    catch (e) {
      if (e.code !== 'EEXIST') throw e
      const previous = stat(lock)
      if (previous && !previous.isDirectory()) return false
      if (previous) {
        let listing
        try {
          listing = fs.opendirSync(lock)
          const item = listing.readSync()
          if (listing.readSync()) return false
          if (item) {
            if (!item.name.startsWith(owner+'.')) return false
            const match = /^(\d{1,10})\.[a-f0-9-]{36}$/.exec(item.name.slice(owner.length+1))
            if (!match) return false
            try { process.kill(Number(match[1]),0) }
            catch (err) {
              if (err.code === 'ESRCH') {
                const stale = path.join(lock,item.name)
                if (trusted() && same(previous,directory(lock,false)) && stat(stale)?.isFile()) {
                  fs.unlinkSync(stale)
                  try { fs.rmdirSync(lock) } catch {}
                }
              }
            }
          } else if (Date.now()-Number(previous.mtimeMs)>1000 && trusted() && same(previous,directory(lock,false))) {
            // Recover an interrupted mkdir or publication. Never remove a non-empty successor.
            try { fs.rmdirSync(lock) } catch {}
          }
        } catch (err) { if (err.code !== 'ENOENT') throw err }
        finally { listing?.closeSync() }
      }
      // The film has a single contention budget, including final cleanup.
      // Charge elapsed time on a monotonic clock, including scheduling delays.
      if (space.remaining<=0) { space.timedOut=true; return false }
      const start = performance.now()
      const delay = Math.min(12,space.remaining)
      space.remaining -= delay
      await sleep(delay,undefined,{signal})
      space.remaining -= Math.max(0,performance.now()-start-delay)
    }
  }
  if (!trusted()) return false
  const locked = directory(lock,false)
  if (!locked) return false
  const current = () => trusted() && same(locked,directory(lock,false))
  let fd,original
  try {
    fd = fs.openSync(token,'wx',0o600)
    original = fs.fstatSync(fd,{bigint:true})
    const owns = () => current() && same(original,stat(token)) && regular(stat(token))
    if (owns()) return await fn({fd,token,original,owns,current})
    return false
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
    if (current()) {
      if (same(original,stat(token)) && regular(stat(token))) fs.unlinkSync(token)
      try { fs.rmdirSync(lock) } catch {}
    }
  }
}

export function openCache(projectDir,keyInput,{width,height,frames,maxBytes=512*1024*1024,signal,waitMs=5000}) {
  integer(waitMs,0,5000)
  integer(width,1,4096); integer(height,1,4096); integer(frames,1,18000)
  integer(maxBytes,0,64*1024**3)
  if (!path.isAbsolute(projectDir) || !directory(path.resolve(projectDir),false))
    throw new TypeError('Expected an existing absolute project directory without symlinks')
  const root = fs.realpathSync(projectDir), project = stat(root)
  const key = fingerprint(keyInput,width,height,frames), bytes = width*height*4
  const dir = path.join(root,'.solids-checkpoints-v1')
  const marker = path.join(dir,'.owner'), staging = path.join(dir,'.staging')
  let space, retriedInit=false
  function init(create) {
    if (space) return space.trusted() ? space : null
    if (!same(project,directory(root,false))) return null
    if (!stat(dir) && create) {
      try {
        fs.mkdirSync(dir,{mode:0o700})
        fs.writeFileSync(marker,randomUUID(),{flag:'wx',mode:0o600})
      } catch (e) { if (e.code !== 'EEXIST') throw e }
    }
    const base = directory(dir,false)
    if (!base) return null
    const id = stat(marker)
    if (!regular(id) || id.size !== 36n) return null
    const fd = fs.openSync(marker,readFlags), buffer = Buffer.alloc(36)
    try {
      if (!unchanged(id,fs.fstatSync(fd,{bigint:true})) || fs.readSync(fd,buffer)!==36) return null
    } finally { fs.closeSync(fd) }
    const owner = buffer.toString()
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(owner)) return null
    const stage = directory(staging,create)
    if (!stage) return null
    const trusted = () => same(project,directory(root,false)) && same(base,directory(dir,false)) &&
      unchanged(id,stat(marker)) && same(stage,directory(staging,false))
    if (!trusted()) return null
    space = {trusted,staging,owner,signal,remaining:waitMs}
    return space
  }
  // Bind entries to the project, payload, key, index and original inode.
  const seal = (prefix,s) => digest([space.owner,prefix,s.dev,s.ino].join('/'))
  const version = () => {
    const s = fs.lstatSync(dir,{bigint:true})
    return s.mtimeNs+'/'+s.ctimeNs
  }
  let revision,entries,used=0,own=0
  function inventory() {
    const before = version()
    if (before === revision) return entries
    const found = new Map()
    let total = 0, bytesOnDisk = 0, currentBytes = 0
    const list = fs.opendirSync(dir)
    try {
      for (let d; (d=list.readSync()); ) {
        if (d.name === '.owner' || d.name === '.staging') continue
        if (++total > 20000) throw Error('Too many checkpoints')
        const file = path.join(dir,d.name), m = entry.exec(d.name)
        const s = stat(file)
        if (!m || !s?.isFile() || seal(m.slice(1,4).join('.'),s)!==m[4]) continue
        const id=m[1]+'.'+m[2]
        bytesOnDisk+=Number(s.size)
        if (m[1]===key) currentBytes+=Number(s.size)
        // Quarantine an ambiguous index in memory. Keep its bytes charged,
        // never overwrite or evict it, and keep unrelated frames available.
        // A single named entry can have a temporary second link. Keep
        // its inode so a completed publication is visible on first access.
        if (found.has(id)) found.set(id,{id,key:m[1],blocked:true})
        else found.set(id,{id,file,key:m[1],sha:m[3],s})
      }
    } finally { list.closeSync() }
    revision = before === version() ? before : undefined
    entries = found
    used = bytesOnDisk
    own = currentBytes
    return entries
  }
  // Link counts can change without altering the checkpoint directory.
  // Refresh only the requested inode, retaining the original payload seal.
  // Readers and evictions must still reject any current extra link.
  function inspectEntry(e) {
    const s = stat(e.file)
    if (unchanged(e.s,s)) return s
    if (s?.isFile() && same(e.s,s) && s.size===e.s.size && s.mtimeNs===e.s.mtimeNs &&
        (s.nlink!==1n || e.s.nlink!==1n)) {
      e.s=s
      return s
    }
    revision=undefined
    return null
  }
  function drop(e,keepLinked=false) {
    if (e.blocked || !space.trusted()) return false
    const s=inspectEntry(e)
    if (!s) return false
    if (!regular(s)) return keepLinked
    fs.unlinkSync(e.file)
    entries.delete(e.id)
    used-=Number(e.s.size)
    if (e.key===key) own-=Number(e.s.size)
    return true
  }
  async function get(index) {
    integer(index,0,frames-1)
    if (bytes>maxBytes) return null
    try {
      if (!init(false)) return null
      const e = inventory().get(key+'.'+index)
      if (!e || e.blocked) return null
      const original=inspectEntry(e)
      if (!regular(original) || original.size!==BigInt(bytes)) return null
      const handle = await fs.promises.open(e.file,readFlags)
      try {
        if (!unchanged(original,await handle.stat({bigint:true}))) return null
        const data = new Uint8ClampedArray(bytes)
        let offset = 0
        while (offset<bytes) {
          const {bytesRead}=await handle.read(data,offset,bytes-offset,offset)
          if (!bytesRead) return null
          offset+=bytesRead
        }
        if (!space.trusted() || !unchanged(original,stat(e.file)) || digest(data)!==e.sha) return null
        return data
      } finally { await handle.close() }
    } catch { return null }
  }
  async function put(index,data) {
    integer(index,0,frames-1)
    if (!(data instanceof Uint8ClampedArray || data instanceof Uint8Array) || data.byteLength!==bytes)
      throw new TypeError('Expected one RGBA8 frame')
    if (bytes>maxBytes || signal?.aborted || space?.timedOut) return false
    try {
      let cache = init(true)
      // A second process can observe the new directory just before its owner marker.
      if (!cache && !space && !retriedInit) {
        retriedInit=true
        await sleep(20,undefined,{signal})
        cache = init(true)
      }
      if (!cache) return false
      // A long film quickly reaches its prefix limit. Do not copy every
      // subsequent 4K frame or acquire the writer lock just to skip it.
      const id = key+'.'+index
      if (!inventory().has(id) && own<=maxBytes && own+bytes>maxBytes) return false
      const copy = Buffer.from(data)
      return await exclusive(cache,async({fd,token,original,owns,current})=>{
        const previous = inventory().get(id)
        if (previous && !drop(previous)) return false
        // Keep this render's prefix. Rotating it away would defeat resume.
        if (used+bytes>maxBytes || entries.size>=18000) {
          const old=[...entries.values()].filter(e=>!e.blocked && e.key!==key).sort((a,b)=>Number(a.s.mtimeNs-b.s.mtimeNs))
          for (const e of old) {
            if (used+bytes<=maxBytes && entries.size<18000) break
            drop(e)
          }
        }
        // A caller can reopen an old render with a smaller budget. Trim
        // existing excess from its tail, without continually rotating frames.
        if (used>maxBytes) {
          // Directory iteration does not preserve write order after reopening.
          const indexOf=e=>Number(e.id.slice(key.length+1))
          const tail=[...entries.values()].filter(e=>e.key===key).sort((a,b)=>indexOf(b)-indexOf(a))
          for (const e of tail) {
            if (used<=maxBytes) break
            drop(e)
          }
        }
        if (used+bytes>maxBytes || entries.size>=18000 || !owns() || signal?.aborted) return false
        const sha = digest(copy), prefix = id+'.'+sha
        const file = path.join(dir,prefix+'.'+seal(prefix,original)+'.rgba')
        await write(fd,copy)
        if (!owns() || stat(file) || fs.fstatSync(fd,{bigint:true}).size!==BigInt(bytes)) return false
        // Exclusive publication. Never replace an unrelated file at a raced path.
        fs.linkSync(token,file)
        if (!current() || !same(original,stat(token))) return false
        fs.unlinkSync(token)
        entries.set(id,{id,file,key,sha,s:stat(file)})
        used+=bytes; own+=bytes
        if (revision!==undefined) revision=version()
        return true
      })
    } catch { return false }
  }
  async function clear() {
    if (!maxBytes) return false
    try {
      const cache = init(false)
      if (!cache) return false
      return await exclusive(cache,()=>{
        let complete=true
        for (const e of inventory().values()) if (e.key===key && !e.blocked && !drop(e,true)) complete=false
        if (revision!==undefined) revision=complete ? version() : undefined
        return complete
      })
    } catch { return false }
  }
  return {key,get,put,clear}
}
