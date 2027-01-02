// One append-only sequence for each scene and each output kind. A complete
// file becomes visible to Studio in a single link, never by replacing a name.
import fs from 'node:fs'
import path from 'node:path'
import {HOME, dir as projectDir} from '../project.js'

const outputs = new Map([
  ['photo', ['images', '.png']],
  ['film', ['out', '.mp4']],
  ['model', ['assets', '.rvp']]
])
const maxBytes = 8 * 1024 * 1024
const valid = /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/
const stat = file => fs.lstatSync(file, {throwIfNoEntry:false, bigint:true})
const same = (a,b) => a && b && a.dev === b.dev && a.ino === b.ino
const check = (ok, message) => { if (!ok) throw new Error('Solids: ' + message) }
const missing = () => Object.assign(new Error('Solids: no such scene revision'), {code:'ENOENT'})
const relative = (dir,file) => path.relative(dir,file).split(path.sep).join('/')

function checkScene(scene) {
  check(scene?.schema === 'roccia.solids/1' && Array.isArray(scene.objects) && scene.objects.length,
    'expected a roccia.solids/1 scene')
  return scene
}

// Receipts are portable records. Only accept output names that this store
// could publish. Never resolve a path supplied by a receipt or require an
// archived render to still exist when reading its metadata.
const exportSchema = 'roccia.solids.export/1'
function checkReceipt(record,name) {
  check(record?.schema === exportSchema && record.name === name && outputs.has(record.op),
    'invalid export record')
  const {revision,sceneSha256,renderSettings,result,op} = record
  revisionNumber(revision)
  check(typeof sceneSha256 === 'string' && /^[a-f0-9]{64}$/.test(sceneSha256) &&
    renderSettings && typeof renderSettings === 'object' && !Array.isArray(renderSettings),
    'invalid export settings or scene digest')
  check(result?.revision === revision && result.op === op && typeof result.file === 'string',
    'inconsistent export result')
  const [area,extension] = outputs.get(op)
  const version = result.file.slice(-extension.length-7,-extension.length)
  check(/^v[0-9]{6}$/.test(version) && version !== 'v000000' &&
    result.file === area + '/' + name + '-' + version + extension, 'invalid export file')
  return record
}

function revisionNumber(n) {
  check(Number.isSafeInteger(n) && n > 0 && n <= 999999, 'expected a revision from 1 to 999999')
  return 'v' + String(n).padStart(6,'0')
}

// A dropped-in link or a replaced output directory must never redirect a
// long-running render. Pin every existing component, including the project.
function pin(dir) {
  const identity = stat(dir)
  check(identity?.isDirectory(), 'expected an existing directory without symlinks')
  return () => check(same(identity,stat(dir)), 'directory changed, reopen the project')
}

function revisions(folder,prefix,ext) {
  const result = []
  for (const entry of fs.readdirSync(folder,{withFileTypes:true})) {
    const file = entry.name
    if (!file.startsWith(prefix) || !file.endsWith(ext)) continue
    const code = file.slice(prefix.length,-ext.length)
    if (!/^v\d{6}$/.test(code)) continue
    check(entry.isFile(), 'invalid revision file')
    const n = Number(code.slice(1))
    if (n) result.push(n)
  }
  return result.sort((a,b) => b-a)
}

// A kill between linkSync and clean leaves both names for the published
// inode. Permit the second name only inside this revision's staging area.
// Never remove it here: the publisher may still be about to do that.
function revisionGuard(file,info,verify) {
  if (!info?.isFile() || info.size <= 0 || info.size > maxBytes || info.nlink > 2n) return null
  let scratch, identity
  if (info.nlink === 2n) {
    const dir = path.dirname(file)
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      if (!entry.isDirectory() || !/^\.solid-[A-Za-z0-9]{6}$/.test(entry.name)) continue
      const tmp = path.join(dir,entry.name)
      const parent = stat(tmp)
      if (!parent?.isDirectory() || parent.dev !== info.dev) continue
      if (!same(info,stat(path.join(tmp,'output.json')))) continue
      if (!same(parent,stat(tmp))) continue
      try {
        if (!fs.readdirSync(tmp).includes('output.json')) continue
      } catch (e) {
        if (e.code === 'ENOENT') continue // concurrent clean()
        throw e
      }
      scratch = tmp
      identity = parent
      break
    }
  }
  return () => {
    verify()
    let internal = false
    if (scratch && same(identity,stat(scratch))) {
      const twin = stat(path.join(scratch,'output.json'))
      internal = same(info,twin) && twin.nlink === 2n && twin.ctimeNs === info.ctimeNs &&
        same(identity,stat(scratch))
    }
    const current = stat(file)
    if (!same(info,current)) return false
    // The writer can finish cleanup while we are reading.
    return current.nlink === 1n || (internal && current.nlink === 2n && current.ctimeNs === info.ctimeNs)
  }
}

function readRevision(file,verify,validate=checkScene,rawLimit=0) {
  const before = stat(file)
  if (!before) throw missing()
  if(rawLimit)check(before.nlink===1n && before.size<=rawLimit,'invalid AV snapshot size or link')
  const trusted = revisionGuard(file,before,verify)
  check(trusted?.(), 'expected a regular scene file without external links')
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK} = fs.constants
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  try {
    const opened = fs.fstatSync(fd,{bigint:true})
    check(same(before,opened) && opened.size > 0 && opened.size <= maxBytes && trusted(), 'invalid scene size or identity')
    const bytes = Buffer.alloc(Number(opened.size))
    for (let offset=0;offset<bytes.length;) {
      const n = fs.readSync(fd,bytes,offset,bytes.length-offset,offset)
      check(n > 0, 'incomplete scene')
      offset += n
    }
    const after = fs.fstatSync(fd,{bigint:true})
    check(opened.size === after.size && opened.mtimeNs === after.mtimeNs && trusted(), 'scene changed while reading')
    // Preserve a BOM for AV snapshots so an added prefix cannot vanish
    // before the exact-byte digest check.
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:!!rawLimit}).decode(bytes)
    return rawLimit ? text : validate(JSON.parse(text))
  } finally { fs.closeSync(fd) }
}

export function openStore(project,name) {
  for (const id of [project,name]) {
    check(typeof id === 'string' && valid.test(id), 'invalid project or scene name')
  }
  const dir = projectDir(project)
  const home = pin(HOME), root = pin(dir)
  // macOS commonly folds case. A different spelling must not silently
  // select a project or append to another scene's history.
  check(fs.readdirSync(HOME).includes(project), 'check project name and case')
  const known = new Map()
  function folder(parts, create) {
    home()
    root()
    let here = dir
    for (const part of parts) {
      here = path.join(here,part)
      if (!known.has(here)) {
        if (!stat(here)) {
          if (!create) return null
          try { fs.mkdirSync(here,{mode:0o700}) }
          catch (e) { if (e.code !== 'EEXIST') throw e }
        }
        check(fs.readdirSync(path.dirname(here)).includes(part), 'check directory name and case')
        known.set(here,pin(here))
      }
      known.get(here)()
    }
    return here
  }

  const scenes = ['Solidi',name]
  // Node's link is exclusive across processes, even when two readers chose
  // the same next revision. The caller must close its writer before commit.
  function stage(parts,prefix,ext) {
    const target = folder(parts,true)
    const tmp = fs.mkdtempSync(path.join(target,'.solid-'))
    const scratch = pin(tmp)
    const file = path.join(tmp,'output'+ext)
    let closed = false
    function verify() { folder(parts,false); scratch() }
    function clean() {
      verify()
      if (stat(file)) fs.unlinkSync(file)
      // Never recursively discard unrecognized files in the scratch area.
      try { fs.rmdirSync(tmp) }
      catch (e) { if (e.code !== 'ENOTEMPTY' && e.code !== 'EEXIST') throw e }
    }
    function abort() {
      if (!closed) {
        clean()
        closed = true
      }
    }
    function commit() {
      check(!closed,'reservation already closed')
      verify()
      const source = stat(file)
      check(source?.isFile() && source.nlink === 1n && source.size > 0, 'expected a new, nonempty output file')
      const last = revisions(target,prefix,ext)[0] || 0
      for (let revision=last+1;revision<=last+128;revision++) {
        const dest = path.join(target,prefix + revisionNumber(revision) + ext)
        verify()
        check(same(source,stat(file)), 'output changed before publication')
        try { fs.linkSync(file,dest) }
        catch (e) {
          if (e.code === 'EEXIST' && stat(dest)?.isFile()) {
            check(fs.readdirSync(target).includes(path.basename(dest)), 'check output name and case')
            continue
          }
          throw e
        }
        closed = true
        clean()
        return {revision,file:relative(dir,dest)}
      }
      throw new Error('Solids: too many simultaneous publishes')
    }
    return {file,commit,abort}
  }

  return {
    dir,
    // The verified revision selects two fixed names under this project.
    // Never open a path taken from a request, score or external audio folder.
    syncFiles(v,version) {
      check(v?.ok===true && Array.isArray(v.issues) && !v.issues.length &&
        typeof v.name==='string' && valid.test(v.name) &&
        Number.isSafeInteger(v.revision) && v.revision>=1 && v.revision<=99999999 &&
        typeof v.version==='string' && v.version===version &&
        typeof v.sha256==='string' && /^[a-f0-9]{64}$/.test(v.sha256),
        'local sync needs version and the matching av_score verify result')
      const area=['av',v.name]
      const locate=()=>folder(area,false)
      const location=locate()
      check(location,'no such AV score in this project')
      const read=(file,limit)=>readRevision(path.join(location,file),locate,undefined,limit)
      const score=read(String(v.revision).padStart(8,'0')+'.json',2000000)
      const data=JSON.parse(score), digest=data?.timingSha256
      check(data?.schema==='roccia.av/1' && data.name===v.name && data.revision===v.revision &&
        data.version===version && typeof digest==='string' && /^[a-f0-9]{64}$/.test(digest) &&
        data.music?.timing==='av/'+v.name+'/timing-'+digest+'.json','invalid AV snapshot')
      const timing=read('timing-'+digest+'.json',4000000)
      // Sync checks both hashes over these exact strings before sampling.
      return {score,timing,timingSha256:digest}
    },
    extensionDir(create=false) { return folder(['extensions'],create) },
    catalog() {
      const area = folder(['Solidi'],false)
      if (!area) return []
      // A render can be cancelled before the first scene commit. Exclude
      // empty directories, scratch areas and receipt-only folders.
      return fs.readdirSync(area,{withFileTypes:true})
        .filter(x => x.isDirectory() && valid.test(x.name))
        .filter(x => {
          const dir = folder(['Solidi',x.name],false)
          return dir && fs.readdirSync(dir,{withFileTypes:true}).some(entry => {
            if (!entry.isFile() || !/^v(?!000000)\d{6}\.json$/.test(entry.name)) return false
            const file = path.join(dir,entry.name)
            return revisionGuard(file,stat(file),()=>folder(['Solidi',x.name],false))?.()
          })
        }).map(x => x.name).sort()
    },
    async receipt(data) {
      const bytes = Buffer.from(JSON.stringify({schema:exportSchema,...data})+'\n')
      check(bytes.length <= maxBytes, 'export record exceeds 8 MiB')
      checkReceipt(JSON.parse(bytes.toString('utf8')),name)
      const out = stage([...scenes,'exports'],'','.json')
      try {
        fs.writeFileSync(out.file,bytes,{flag:'wx',mode:0o600})
        return out.commit()
      } finally { out.abort() }
    },
    async exportRecord(number) {
      if (number !== undefined) revisionNumber(number)
      const location = folder([...scenes,'exports'],false)
      if (!location) throw missing()
      const id = number ?? revisions(location,'','.json')[0]
      if (id === undefined) throw missing()
      const file = path.join(location,revisionNumber(id)+'.json')
      return readRevision(file,()=>folder([...scenes,'exports'],false),x => checkReceipt(x,name))
    },
    async save(scene) {
      // The public entry point supplies a normalized scene. Store ordinary
      // scene JSON so the whole history remains usable without the renderer.
      const bytes = Buffer.from(JSON.stringify(checkScene(scene))+'\n')
      check(bytes.length <= maxBytes, 'scene exceeds 8 MiB')
      const out = stage(scenes,'','.json')
      try {
        fs.writeFileSync(out.file,bytes,{mode:0o600,flag:'wx'})
        return out.commit()
      } finally { out.abort() }
    },
    async load(revision) {
      if (revision !== undefined) revisionNumber(revision)
      const location = folder(scenes,false)
      if (!location) throw missing()
      const n = revision ?? revisions(location,'','.json')[0]
      if (!n) throw missing()
      return readRevision(path.join(location,revisionNumber(n)+'.json'),()=>folder(scenes,false))
    },
    async list() {
      const location = folder(scenes,false)
      if (!location) return []
      return revisions(location,'','.json').map(revision => {
        const file = path.join(location,revisionNumber(revision)+'.json')
        const info = stat(file)
        check(info?.isFile(), 'invalid scene revision')
        return {revision,file:relative(dir,file),bytes:Number(info.size),modified:Number(info.mtimeMs)}
      })
    },
    async reserve(kind) {
      check(outputs.has(kind), 'expected photo, film or model')
      const [area,extension] = outputs.get(kind)
      const out = stage([area],name+'-',extension)
      return {
        file:out.file,
        async publish() { return out.commit().file },
        async abort() { out.abort() }
      }
    }
  }
}
