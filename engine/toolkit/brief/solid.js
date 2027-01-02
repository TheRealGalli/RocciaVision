import { check, fields, integer } from './input.js'
import { filmFrames } from '../../solids/frame-count.js'
import { checkCameraSamples, exposureTime } from '../../solids/camera-check.js'
import { normalizeScene } from '../../solids/schema.js'
import { build } from '../../solids/build.js'
import { inspectScene } from '../../solids/contacts.js'
import { validatePhoto } from '../../solids/photo.js'
import { sceneAt } from '../../solids/motion.js'
import { checkCamera } from '../../solids/schema-values.js'

const range = (n,lo,hi,key) => check(Number.isFinite(n) && n >= lo && n <= hi,key+' fuori intervallo '+lo+'–'+hi)

// Compile only the declarative inputs. No storage, worker or renderer imports.
async function prepare(x) {
  const s = x.source
  fields(s,['kind','name','scene','build','steps','seconds','backend','grade','temporal','shutter','cacheMiB'],'source')
  check(('scene' in s) !== ('build' in s),'scegli una sola sorgente fra scene e build')
  const {name='solido',steps=8,temporal=1,shutter=0.5,cacheMiB=256,backend='auto'} = s
  check(typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/.test(name),'source.name non valido')
  check(['auto','gpu','cpu'].includes(backend),'backend richiede auto, gpu o cpu')
  integer(steps,1,32,'steps')
  integer(temporal,1,8,'temporal')
  integer(cacheMiB,0,1024,'cacheMiB')
  range(shutter,0,1,'shutter')
  validatePhoto(s.grade)
  const model = x.output === 'model' || x.output === 'hybrid'
  check(x.film || !('cacheMiB' in s),'cacheMiB richiede film o hybrid')
  check(model || !('count' in x),'count richiede model o hybrid')
  check(!('stillFrame' in x && 'seconds' in s),'scegli stillFrame oppure source.seconds')
  const payload = s.build ? {build:s.build} : {scene:s.scene}
  if ('build' in s) fields(s.build,['base','assembly','recipes','lighting','camera','sync'],'source.build')
  const root = s.build ? (s.build.base ??= {}) : s.scene
  check(root && typeof root === 'object' && !Array.isArray(root),'scene o build.base richiede un oggetto')
  for (const key of ['size','fps','duration']) if (key in x) {
    check(!(key in root) || JSON.stringify(root[key]) === JSON.stringify(x[key]),key+' è in conflitto con la scena')
    root[key] = x[key]
  }
  check(Buffer.byteLength(JSON.stringify(s)) <= 262144,'source supera 256 KiB')
  const {scene,warnings:buildWarnings=[]} = s.build ? await build(s.build) : {scene:normalizeScene(root)}
  const frames = filmFrames(scene)
  if (x.stillFrame !== undefined) integer(x.stillFrame,0,frames-1,'stillFrame')
  const seconds = s.seconds ?? (x.stillFrame ?? 0)/scene.fps
  range(seconds,0,scene.duration,'seconds')
  const minimum = Math.max(100,scene.objects.length)
  const count = x.count ?? 30000
  integer(count,minimum,1000000,'count')
  const style = {backend:x.constraints.gpu === false && backend === 'auto' ? 'cpu' : backend,
    temporal,shutter,...(s.grade ? {grade:s.grade} : {})}
  return {scene,payload,name,steps,seconds,frames,model,style,cacheMiB,minimum,count,buildWarnings}
}

export async function planSolid(x) {
  return (await compileSolid(x)).plan
}

export async function compileSolid(x) {
  const {project,subject,output,revision,constraints:c} = x
  const {scene,payload,name,steps,seconds,frames,model,style,cacheMiB,minimum,count,buildWarnings} = await prepare(x)
  const {size,fps,samples,objects} = scene
  const pixels = size[0]*size[1], points = Math.min(count,c.maxPoints ?? count)
  const overPixels = c.maxPixels !== undefined && pixels > c.maxPixels
  const temporal = style.shutter === 0 ? 1 : style.temporal
  const summary = inspectScene(scene,{steps})
  const invalid = summary.frames.filter(f=>f.camera.degenerate).map(f=>f.frame)
  const inside = summary.frames.filter(f=>f.camera.inside > 0).map(f=>f.frame)
  const cropped = summary.frames.filter(f=>f.frustum && f.frustum.full < objects.length).map(f=>f.frame)
  const contacts = summary.frames.filter(f=>f.possibleContacts?.count > 0).map(f=>f.frame)
  const pipeline=[],outputs=[],warnings=[...buildWarnings],blockers=[],alternatives=[]
  const ref = {project,name}, pin = {revision:'save.revision'}
  const add = (id,tool,args,check,bind) => pipeline.push({id,tool,args,check,...(bind ? {bind} : {})})
  const solid = (id,op,args,check,bind) => add(id,'solid_studio',{op,...args},check,bind)
  const block = (code,reason,action) => blockers.push({code,reason,action})
  function cost(kind) {
    const cloud = kind === 'model' || kind === 'hybrid'
    const still = kind === 'image' || kind === 'hybrid'
    const movie = kind === 'film' || kind === 'hybrid'
    return {objects:objects.length,tracks:scene.tracks.length,size,samples,
      ...(cloud?{points}:{}),...(still?{imagePixels:pixels}:{}),
      ...(movie?{frames,seconds:frames/fps,pixelFrames:pixels*frames}:{}),
      surfaceSamples:pixels*samples*temporal*((still?1:0)+(movie?frames:0))}
  }
  function result() {
    return {scene,plan:{project,subject,revision,output,route:'solid',status:blockers.length?'blocked':'planned',
      pipeline,outputs,warnings,blockers,alternatives,
      inspection:{steps:summary.steps,invalid,inside,cropped,contacts},
      budget:cost(output)}}
  }

  add('project','project',{name:project},'Conferma il progetto locale prima di salvare una nuova revisione.')
  solid('list','list',ref,'Verifica il nome della scena e le versioni esistenti. Non ricavare il prossimo numero dalla lista.')
  solid('validate','validate',x.film ? {...payload,temporal:style.temporal,shutter:style.shutter} : payload,'Confronta objects, tracks, size, samples e frames con il piano. Conserva idMap per gli assiemi.')
  solid('inspect','inspect',{...payload,steps},'Controlla camera.degenerate, camera.inside, frustum, marginPx e possibleContacts su ogni posa. Le coppie sono candidate, non urti dimostrati.')
  if (summary.sampling) warnings.push('Dettagli sottili in '+summary.sampling.atRisk+' oggetti. Verifica sampling in inspect alla risoluzione di uscita.')
  if (x.film && !invalid.length) {
    try { checkCameraSamples(scene,style) }
    catch (error) {
      if (!(error instanceof RangeError)) throw error
      block('CAMERA',error.message,'Correggi la camera al tempo indicato prima del film.')
    }
  }
  if (inside.length) warnings.push('Camera dentro un solido ai fotogrammi '+inside.join(', ')+'. Verifica il punto di vista.')
  if (cropped.length) warnings.push('Verifica i margini ai fotogrammi '+cropped.join(', ')+'.')
  if (contacts.length) warnings.push('Possibili interferenze ai fotogrammi '+contacts.join(', ')+'. Verifica i giochi fra parti.')
  if (invalid.length) block('CAMERA','Camera degenere ai fotogrammi '+invalid.join(', ')+'.','Separa eye e target e controlla up tra le chiavi.')
  try {
    checkCamera(sceneAt(scene,seconds).camera)
    // The preview caps temporal samples at two. A photo may use more.
    for (const n of new Set([Math.min(2,temporal),x.image ? temporal : 1])) {
      if (n === 1) continue
      for (let k=0;k<n;k++) sceneAt(scene,exposureTime(seconds,k,n,style.shutter,fps,scene.duration))
    }
  } catch (error) {
    if (!(error instanceof RangeError) || !error.message.startsWith('camera')) throw error
    if (!invalid.length) block('CAMERA','Camera non valida al tempo selezionato.','Correggi le chiavi della camera prima del provino.')
  }
  if (style.backend === 'gpu' && c.gpu === false) {
    block('GPU','Il provino richiede la GPU esplicitamente esclusa.','Imposta source.backend su cpu o auto.')
  }
  if (blockers.length) return result()
  solid('preview','preview',{...payload,seconds,...style},'Leggi i metadati JSON e guarda il JPEG. Controlla backend, fallback e metrics. Il provino non crea job o revisioni. Il provino limita il lato lungo a 384 px e i campioni spaziali e temporali a 2.')

  // Probe a single risk before saving. Keep the remaining suggestions on
  // inspect so a dense model never schedules a render for every component.
  const risk=summary.sampling?.examples.find(example=>example.detail)
  if (risk && (x.image || x.film)) {
    const {op,...probe}=risk.detail
    solid('detail',op,{...payload,...probe,backend:style.backend},
      'Verifica '+risk.id+' al fotogramma '+risk.frame+'. Confronta la posa con più campioni prima di salvare. Se modifichi la scena ripeti il piano.')
  }

  let allowModel = model, allowPhoto = x.image, allowFilm = x.film
  if (model && points < minimum) {
    block('POINTS','Il modello richiede almeno '+minimum+' punti.','Alza maxPoints per mantenere anche le parti più piccole.')
    allowModel = false
  } else if (model && points < count) warnings.push('Il limite riduce il modello a '+points+' punti. Controlla le superfici sottili.')
  if ((x.image || x.film) && overPixels) {
    block('PIXELS','Il quadro supera maxPixels.','Riduci size nella scena prima di produrre PNG o MP4.')
    allowPhoto = allowFilm = false
  }
  if (x.film) {
    if (size.some(n=>n%2)) { block('EVEN','Il film richiede due lati pari.','Arrotonda i lati e ripeti il controllo dei margini.'); allowFilm=false }
    if (frames > c.maxFrames) { block('FRAMES',frames+' fotogrammi superano il budget.','Riduci fps o durata e rivedi le chiavi.'); allowFilm=false }
    if (c.ffmpeg === false) { block('FFMPEG','FFmpeg non disponibile.','Verifica FFmpeg con libx264 prima del film.'); allowFilm=false }
    if (!scene.tracks.length) warnings.push('Scena senza tracce. Il film ripete la stessa posa.')
    if (c.ffmpeg === undefined) warnings.push('Controlla FFmpeg con libx264 prima del film muto.')
  }
  // A partial plan is not approval for the surviving exports. Offer a
  // separately selectable brief for each feasible single output.
  if (blockers.length && output === 'hybrid') {
    function alternative(kind,tradeoff) {
      const changes = {output:kind}, remove = []
      if (kind !== 'model' && 'count' in x) remove.push('count')
      if (kind !== 'film' && 'cacheMiB' in x.source) {
        changes.source = {...x.source}
        delete changes.source.cacheMiB
      }
      alternatives.push({output:kind,tradeoff,changes,remove,status:'planned',budget:cost(kind),blockers:[]})
    }
    if (allowModel) alternative('model','Conserva la posa in RVP senza materiali o movimento.')
    if (allowPhoto) alternative('image','Esporta la posa in PNG senza codificare il film.')
    if (allowFilm) alternative('film','Mantieni il film muto senza esportare modello e fotografia.')
  }
  if (!allowModel && !allowPhoto && !allowFilm) return result()
  solid('save','save',{...ref,...payload},'Dopo l’approvazione del provino e dell’eventuale dettaglio salva la stessa sorgente. Registra revision e file dalla risposta, senza sovrascrivere versioni precedenti.')
  solid('read','read',ref,'Confronta revision con save.revision e verifica oggetti e tracce della scena normalizzata.',pin)

  function exportOne(kind,op,options,folder,expected) {
    solid(kind,op,{...ref,...options},'Verifica revision contro save.revision e conserva job come ID. Esegui una sola esportazione alla volta.',pin)
    const job = kind+'Job'
    add(job,'job',{wait:20},'Controlla id e work. Ripeti job con lo stesso id e wait 20 solo se running. Fermati in caso di errore o arresto. Richiedi done, result.op '+op+', result.revision uguale a save.revision e result.file in '+expected+'. '+
      (op === 'film' ? 'Confronta result.container.frames con il piano. Esamina result.review prima della compressione per lampi, blocchi e tagli e result.review.endpoints per i picchi di esposizione. ' : '')+
      'Se manca result.receipt.revision, fermati prima della richiesta receipt. Non usare la più recente.',{id:kind+'.job'})
    solid(kind+'Receipt','receipt',ref,'Confronta op e result.file con il job, revision con save.revision e sceneSha256 fra le uscite.'+
      (op === 'photo' ? ' Apri il PNG a piena risoluzione e verifica posa, margini e materiali.' : ''),
      {exportNumber:job+'.result.receipt.revision'})
    const file = job+'.result.file'
    outputs.push({kind,from:file,folder,...(op==='model'?{points}:{size})})
    return file
  }
  if (allowModel) {
    const file = exportOne('model','model',{seconds,points},'assets/','assets/*.rvp')
    add('catalog','particle_catalog',{project,limit:128},'Scorri fino a more = 0. Attesi '+objects.length+
      ' gruppi e '+points+' punti. Verifica gli ID tramite modelJob.result.partIds[id - 1].',{file})
    warnings.push('Il modello conserva una posa. Conserva anche la scena per luci, camera, materiali e tracce.')
  }
  if (allowPhoto) exportOne('image','photo',{seconds,...style},'images/','images/*.png')
  if (allowFilm) {
    const file = exportOne('film','film',{...style,cacheMiB},'film/','out/*.mp4')
    add('delivery','delivery',{project,size,fps,duration:frames/fps,audio:false},
      'Verifica il file codificato. Ferma la consegna su fail e risolvi gli avvisi di review. Il film di superfici è muto.',{file})
  }
  return result()
}
