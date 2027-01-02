import { inspectForms } from '../../form-study.js'
import { profilePath } from '../../profile-path.js'

export function check(test, why) {
  if (!test) throw new TypeError('brief · ' + why)
}

// Copy data descriptors before consulting the request. Never stringify unknown objects.
function data(value, path, depth = 0, budget = {left:512}) {
  // Only the two solid payloads need deep keyframes and material dictionaries.
  if (path === 'input.source.build' || path === 'input.source.scene') budget = {left:24000,solid:true}
  const solid = budget.solid
  check(--budget.left >= 0, 'troppi valori o contenitori in ' + path)
  check(depth <= (solid ? 16 : 6), path + ' supera la profondità ammessa')
  if (typeof value === 'string') {
    check(value.length <= 512 && value.trim() === value && value.length &&
      !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value), path + ' richiede testo semplice da 1 a 512 caratteri')
    return value
  }
  if (Number.isFinite(value) || typeof value === 'boolean') return value
  check(value && typeof value === 'object', path + ' non è un valore ammesso')
  const array = Array.isArray(value)
  const proto = Object.getPrototypeOf(value)
  check(array ? proto === Array.prototype && value.length <= (solid ? 2048 : 128) : !proto || proto === Object.prototype,
    path + ' richiede dati JSON semplici di lunghezza ammessa')
  const keys = Reflect.ownKeys(value)
  check(array ? keys.length === value.length + 1 : keys.length <= (solid ? 512 : 24), path + ' ha dimensioni non valide')
  const out = array ? [] : {}
  for (const key of array ? Array.from({length:value.length}, (_,i) => String(i)) : keys) {
    const d = Object.getOwnPropertyDescriptor(value, key)
    check(typeof key === 'string' && (solid ? /^[a-zA-Z0-9_$-]{1,64}$/ : /^[a-zA-Z0-9]{1,32}$/).test(key) && !Object.hasOwn(Object.prototype,key) &&
      d?.enumerable && Object.hasOwn(d,'value'), path + ' contiene proprietà non JSON')
    out[key] = data(d.value, path + '.' + key, depth + 1, budget)
  }
  return out
}

export function fields(o, keys, path) {
  check(o && typeof o === 'object' && !Array.isArray(o), path + ' richiede un oggetto')
  for (const key of Object.keys(o)) check(keys.includes(key), path + '.' + key + ' non previsto')
}
export function integer(n, min, max, key) {
  check(Number.isInteger(n) && n >= min && n <= max, key + ' deve essere un intero fra ' + min + ' e ' + max)
}
function size(dim, key) {
  check(Array.isArray(dim) && dim.length === 2, key + ' richiede [larghezza, altezza]')
  const [w,h] = dim
  integer(w,256,2160,key + '[0]')
  integer(h,256,2160,key + '[1]')
  check(w%8 === 0 && h%2 === 0 && w*h <= 3700000, key + ' richiede larghezza multipla di 8, altezza pari e massimo 3.700.000 pixel')
}
function local(path, key) {
  check(typeof path === 'string' && /^\/(?:[^/]+\/)*[^/]+$/.test(path) &&
    !path.includes('\\') && !path.split('/').some(v => v === '..' || v === '.'), key + ' richiede un percorso locale assoluto')
}
function source(s, dim) {
  fields(s,['kind','file','path','points','radii','unit','text'],'source')
  const choices = {rvp:['file'], import:['path'], profile:['points','radii','unit'], text:['text'], disc:[], drawing:['points']}
  check(typeof s.kind === 'string' && Object.hasOwn(choices,s.kind), 'source.kind deve essere rvp, import, profile, text, disc, drawing o solid')
  fields(s,['kind',...choices[s.kind]],'source')
  switch (s.kind) {
    case 'rvp':
      check(typeof s.file === 'string' && /^assets\/[a-zA-Z0-9][a-zA-Z0-9._ -]{0,119}\.rvp$/i.test(s.file) &&
        s.file.startsWith('assets/'), 'source.file richiede assets/nome.rvp')
      break
    case 'import':
      local(s.path,'source.path')
      check(/\.(glb|obj|stl|ply|geo\.json)$/i.test(s.path), 'source.path richiede GLB, OBJ, STL, PLY o .geo.json')
      break
    case 'profile': {
      check(['mm','cm','m'].includes(s.unit) && Array.isArray(s.radii), 'source.profile richiede unit mm, cm o m e radii')
      const {points,radii,unit} = s
      return profilePath({points,radii,unit}).warnings
    }
    case 'text':
      check(typeof s.text === 'string' && s.text.length <= 64, 'source.text richiede da 1 a 64 caratteri')
      break
    case 'drawing':
      check(Array.isArray(s.points) && s.points.length >= 2 && s.points.every(p =>
        Array.isArray(p) && p.length === 2 && p.every((v,i) => Number.isFinite(v) && v >= 0 && v < dim[i])),
        'source.points richiede da 2 a 128 punti [x,y] dentro il quadro')
      check(s.points.some(([a,b]) => a !== s.points[0][0] || b !== s.points[0][1]),'source.points non forma una linea')
      break
  }
  return []
}

// The engine checks identity against its local register. A request can supply a
// study, never a pre-approved verdict or a replacement for the register.
function inspectStudy(forms) {
  fields(forms,['film','family','scenes','mechanical','parts'],'forms')
  check(typeof forms.film === 'string' && typeof forms.family === 'string','forms richiede film e family')
  check(Array.isArray(forms.scenes) && forms.scenes.length >= 1 && forms.scenes.length <= 16,'forms.scenes richiede 1–16 voci')
  const description = ['silhouette','motion','origin','return','detail']
  for (const scene of forms.scenes) {
    fields(scene,description,'forms.scenes')
    check(description.every(k=>typeof scene[k] === 'string'),'forms.scenes richiede ' + description.join(', '))
  }
  check(forms.mechanical === undefined || typeof forms.mechanical === 'boolean','forms.mechanical richiede un booleano')
  if (forms.mechanical) {
    check(Array.isArray(forms.parts) && forms.parts.length >= 1 && forms.parts.length <= 32,'forms.parts richiede 1–32 parti')
    const names = new Set()
    for (const part of forms.parts) {
      const keys = ['name','parent','motion','limit','material']
      fields(part,[...keys,'pivot'],'forms.parts')
      check(keys.every(k=>typeof part[k] === 'string') && !names.has(part.name),'forms.parts richiede nomi distinti e ' + keys.join(', '))
      names.add(part.name)
      check(Array.isArray(part.pivot) && part.pivot.length === 3 && part.pivot.every(v=>Number.isFinite(v) && Math.abs(v)<=1e6),'forms.parts.pivot richiede XYZ entro ±1000000')
    }
  } else check(!('parts' in forms),'forms.parts richiede mechanical true')
  const verdict = inspectForms(forms)
  for (const issue of verdict.issues) {
    check(['form-reuse','form-spin'].includes(issue.code),issue.where + ' · ' + issue.what)
  }
  return verdict.issues.map(i=>i.code)
}

export function parse(input) {
  const x = data(input,'input')
  fields(x,['project','subject','revision','output','source','target','size','imageSize','fps','duration','stillFrame',
    'count','camera','audio','constraints','forms'],'input')
  check(typeof x.project === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(x.project), 'project non valido')
  check(typeof x.subject === 'string' && x.subject.length <= 100 && /[a-z0-9]/i.test(x.subject.normalize('NFD')), 'subject richiede parole chiave da 1 a 100 caratteri')
  check(['image','model','film','hybrid'].includes(x.output), 'output deve essere image, model, film o hybrid')
  const film = ['film','hybrid'].includes(x.output), image = ['image','hybrid'].includes(x.output)
  const {revision=1,target='generic',duration=6,fps=30,stillFrame=0,count=65536,
    camera=film?'orbit':'locked',constraints={},audio} = x
  integer(revision,1,999999,'revision')
  fields(constraints,['gpu','ffmpeg','maxFrames','maxPixels','maxPoints'],'constraints')
  for (const key of ['gpu','ffmpeg']) check(!(key in constraints) || typeof constraints[key] === 'boolean','constraints.' + key + ' richiede un booleano')
  for (const key of ['maxFrames','maxPixels','maxPoints']) if (key in constraints) integer(constraints[key],1,1e9,'constraints.' + key)
  if (x.source?.kind === 'solid') {
    fields(x,['project','subject','revision','output','source','constraints','size','fps','duration','count','stillFrame'],'input')
    return {...x,revision,film,image,constraints}
  }
  check(['generic','post','reel'].includes(target),'target deve essere generic, post o reel')
  const dim = x.size ?? [1080,target === 'reel' ? 1920 : 1350]
  size(dim,'size')
  if (x.imageSize !== undefined) size(x.imageSize,'imageSize')
  integer(fps,12,60,'fps')
  check(Number.isFinite(duration) && duration >= 1 && duration <= 900,'duration richiede da 1 a 900 secondi')
  const frames = Math.round(fps*duration)
  integer(stillFrame,0,frames-1,'stillFrame')
  integer(count,100,1000000,'count')
  check(['orbit','locked'].includes(camera),'camera deve essere orbit o locked')
  for (const key of ['fps','duration','audio','camera','forms']) check(film || !(key in x), key + ' richiede film o hybrid')
  check(x.output === 'hybrid' || (!('stillFrame' in x) && !('imageSize' in x)),'stillFrame e imageSize richiedono hybrid')
  check(film || image || (!('size' in x) && !('target' in x)),'size e target richiedono un’uscita visiva')
  if (audio !== undefined) {
    fields(audio,['path','version','mixReady','signal'],'audio')
    local(audio.path,'audio.path')
    check(!/\.(json|mp3|wav|m4a|flac|aiff?|ogg)$/i.test(audio.path) && !/\/renders\/v\d+$/i.test(audio.path),'audio.path deve indicare la cartella del progetto Audio')
    integer(audio.version,1,999999,'audio.version')
    check(typeof audio.mixReady === 'boolean','audio.mixReady richiede un booleano')
    check(['kick','snare','bass','energy'].includes(audio.signal ?? 'kick'),'audio.signal richiede kick, snare, bass o energy')
  }
  const formIssues = x.forms === undefined ? [] : inspectStudy(x.forms)
  const warnings = x.source === undefined ? [] : source(x.source,dim)
  check(x.source?.kind !== 'drawing' || (x.output === 'image' && !('count' in x)), 'drawing è una tavola 2D per image senza count')
  return {...x,revision,target,film,image,dim,frames,fps,duration,stillFrame,count,camera,constraints,warnings,formIssues,request:x}
}
