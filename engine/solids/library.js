// A private snapshot shelf for one VISIONS_HOME. Its hidden name cannot be a
// project ID, so normal project listings and project operations cannot reach it.
import fs from 'node:fs'
import path from 'node:path'
import {HOME} from '../project.js'
import {openStore} from './storage.js'
import {catalogExtensions,copyTemplate} from './extensions.js'

const stat=file=>fs.lstatSync(file,{bigint:true,throwIfNoEntry:false})

// Pin each directory the first time we see it, including the home itself.
// Never create the library for discovery or an invalid source definition.
function shelf(create=false) {
  const known=new Map()
  function directory(dir,make=false) {
    let entry=stat(dir)
    const previous=known.get(dir)
    if (previous && (entry?.dev!==previous.dev || entry.ino!==previous.ino))
      throw Error('Library directory changed. Retry the request.')
    if (!entry && make) {
      try { fs.mkdirSync(dir,{mode:0o700}) }
      catch (e) { if (e.code!=='EEXIST') throw e }
      entry=stat(dir)
    }
    if (!entry) return false
    if (!entry.isDirectory()) throw Error('Library requires directories without symlinks')
    if (!previous) {
      if (dir!==HOME && !fs.readdirSync(path.dirname(dir)).includes(path.basename(dir)))
        throw Error('Check library directory name and case')
      known.set(dir,entry)
    }
    return true
  }
  const dir=path.join(HOME,'.vision-library')
  const ext=path.join(dir,'extensions')
  if (!directory(HOME) || !directory(dir,create)) return null
  return {dir,extensionDir(make=false) {
    directory(HOME)
    directory(dir)
    return directory(ext,make) ? ext : null
  }}
}

export async function library({project,extension,action}) {
  if (action==='list') {
    if (project!==undefined || extension!==undefined) throw Error('Library list takes no project or extension')
    const source=shelf()
    const extensions=source?.extensionDir() ? catalogExtensions(source.dir,{compact:true}) : []
    source?.extensionDir()
    return {action,extensions}
  }
  if (action!=='share' && action!=='import') throw Error('Expected library action share, list or import')
  const local=openStore(project,'catalog')
  if (action==='share') {
    const result=copyTemplate(local,()=>shelf(true),extension)
    return {action,...result,file:'.vision-library/'+result.file}
  }
  const source=shelf()
  if (!source) throw Error('Empty local library. Share a template first.')
  return {action,...copyTemplate(source,()=>local,extension)}
}
