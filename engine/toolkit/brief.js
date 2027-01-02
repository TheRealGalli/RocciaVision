// Plan only. "bind" maps argument paths to earlier structured tool responses.
// run() never dispatches calls. executeSolid() requires an explicit client.
import { parse } from './brief/input.js'

export const info = {
  description: 'Sceglie una sequenza di strumenti Vision per solidi, RVP, immagine, film o progetto ibrido e indica i controlli che precedono la consegna.',
  example: {project:'studio',subject:'supporto curvo',output:'hybrid',duration:4,
    source:{kind:'profile',unit:'mm',points:[[0,0,0],[0,30,0],[22,52,8]],radii:[4,3,1]}}
}

const same = (a,b) => a[0] === b[0] && a[1] === b[1]
const pixels = dim => dim[0]*dim[1]
const verdict = 'Con fail fermati. Con review esamina issues, correggi o motiva gli avvisi prima di procedere.'

// Only this opt-in adapter can invoke a caller-supplied MCP client.
// Compile the original input locally. Never dispatch an editable pipeline.
export async function executeSolid(input, options) {
  const request = parse(input)
  if (request.source?.kind !== 'solid') throw new TypeError('brief · executeSolid richiede source.kind solid')
  const {compileSolid} = await import('./brief/solid.js')
  const {follow} = await import('./brief/follow.js')
  const {plan,scene} = await compileSolid(request)
  return follow(plan,scene,options)
}

export function run(input) {
  const request = parse(input)
  if (request.source?.kind === 'solid') {
    return import('./brief/solid.js').then(({planSolid}) => planSolid(request))
  }
  return plan(request,true)
}

function plan(x,compare) {
  const {project,subject,source,film,image,target,dim,frames,fps,duration,audio,constraints:c} = x
  const tag = 'r' + x.revision
  const still = x.imageSize ?? dim
  const separate = film && image && !same(dim,still)
  const drawing = source?.kind === 'drawing'
  const count = Math.min(x.count,c.maxPoints ?? x.count)
  const signal = audio?.signal ?? 'kick'
  const pipeline = [], blockers = [], alternatives = [], outputs = []
  const reducedBudget = {}
  const warnings = [...x.warnings]
  function step(id,tool,args,check,bind = {}) {
    pipeline.push({id,tool,args,check,...(Object.keys(bind).length ? {bind} : {})})
  }
  function block(code,reason,action) { blockers.push({code,reason,action}) }
  function option(output,tradeoff,changes) {
    if (!compare) return
    const candidate = {...x.request,...changes}
    const remove = []
    if (output === 'image' || output === 'model') {
      const unused = ['duration','fps','audio','camera','imageSize','stillFrame','forms']
      if (output === 'model') unused.push('target','size')
      for (const key of unused) {
        if (key in candidate) { delete candidate[key]; remove.push(key) }
      }
    }
    if (changes.fps && image && film) {
      const n = Math.round((changes.duration ?? duration)*changes.fps)
      candidate.stillFrame = changes.stillFrame = Math.min(n-1,Math.round(x.stillFrame*changes.fps/fps))
    }
    const alt = plan(parse(candidate),false)
    alternatives.push({output,tradeoff,changes,remove,status:alt.status,budget:alt.budget,
      blockers:alt.blockers.map(b=>b.code)})
  }
  function result() {
    return {project,subject,revision:x.revision,output:x.output,
      status:blockers.length ? (source ? 'blocked' : 'needs-input') : 'planned',
      route:source?.kind ?? 'references',pipeline,outputs,alternatives,blockers,warnings,
      budget:{
        ...(!drawing && source ? {points:count} : {}),
        ...(film ? {frames,seconds:frames/fps,pixelFrames:pixels(dim)*frames} : {}),
        ...(image ? {imagePixels:pixels(still)} : {})
      }}
  }

  step('project','project',{name:project},'Controlla works e assets. Se un nome di questa revisione è già occupato, incrementa revision e rigenera il piano.')
  if (!source || !['rvp','import'].includes(source.kind)) {
    step('references','references',{query:subject,project,...(!drawing ? {kind:'geometry'} : {}),limit:3},
      'Confronta hits con il soggetto e le misure richieste. Se non coincidono, non riutilizzare la geometria.')
  }
  if (!source) {
    step('models','references',{query:subject,project,kind:'model',limit:3},
      'Verifica che il modello appartenga a questo progetto prima di usare il percorso relativo.')
    block('SOURCE','Manca la sorgente approvata.','Indica source con un RVP locale, un modello da importare o le misure del profilo.')
    alternatives.push({output:x.output,tradeoff:'Riuso degli ID approvati. Sostituisci il percorso con quello verificato.',example:{source:{kind:'rvp',file:'assets/modello.rvp'}}})
    alternatives.push({output:x.output,tradeoff:'Costruisci le sezioni dalle tue misure XYZ.',example:{source:structuredClone(info.example.source)}})
    return result()
  }

  if (film || image) {
    if (c.gpu === false) block('GPU','WebGPU non disponibile per i fotogrammi nativi.',
      drawing ? 'Controlla il tratto con pennino_prova. Rimanda il PNG fino alla disponibilità di WebGPU.' :
      'Verifica la nuvola con particle_catalog e riusa lo stesso RVP quando WebGPU sarà disponibile.')
    if (c.gpu === undefined) warnings.push('Verifica WebGPU con il provino prima di avviare qualsiasi render.')
    if (c.maxPixels && Math.max(pixels(dim),pixels(still)) > c.maxPixels) {
      // Quantize down so a proposed preview never exceeds the stated pixel cap.
      function smaller([w,h]) {
        const scale = Math.min(1,Math.sqrt(c.maxPixels/(w*h)))
        return [8*Math.floor(w*scale/8),2*Math.floor(h*scale/2)]
      }
      const reduced = smaller(dim), cover = smaller(still)
      if (!drawing && Math.min(...reduced,...cover) >= 256) {
        reducedBudget.size = reduced
        if (separate) reducedBudget.imageSize = cover
        option(x.output,'Riduci il quadro mantenendo la durata. Ricontrolla i margini dopo l’arrotondamento.',{...reducedBudget})
      }
      block('PIXELS','Il quadro supera il limite di ' + c.maxPixels + ' pixel.','Riduci i lati rispettando il rapporto di forma o aumenta maxPixels.')
    }
    const expected = target === 'reel' ? [1080,1920] : [1080,1350]
    if (!drawing && target !== 'generic' && !same(dim,expected)) {
      warnings.push('Il formato ' + target + ' richiede una verifica del taglio a ' + expected.join('×') + '.')
      option(x.output,'Ricomponi il quadro per ' + target + ' prima di esportare.',{size:expected})
    }
  }
  if (film) {
    if (!x.forms) warnings.push('Prima del film, prepara lo studio della forma con origine, dettaglio, movimento e ritorno. Allegalo a quality.')
    if (x.formIssues.includes('form-reuse')) block('FORM_REUSE','Lo studio ripete una famiglia o una coppia sagoma e movimento già registrata.','Rivedi la costruzione del soggetto e confronta le sagome con i film precedenti.')
    if (x.formIssues.includes('form-spin')) block('FORM_SPIN','Lo studio descrive una forma generica in rotazione.','Definisci un movimento derivato dalla struttura del soggetto e verifica il ritorno.')
    if (c.ffmpeg === false) block('FFMPEG','FFmpeg non disponibile per il file MP4.','Riprendi la codifica quando FFmpeg è disponibile.')
    if (c.ffmpeg === undefined) warnings.push('Verifica FFmpeg prima di importare audio o codificare il film.')
    if (audio && !audio.mixReady) block('MIX','Manca il mix approvato v' + audio.version + '.','Richiedi il mix della stessa versione. Non sostituirlo con una revisione successiva.')
    if (c.maxFrames && frames > c.maxFrames) {
      block('FRAMES',frames + ' fotogrammi superano il limite di ' + c.maxFrames + '.', 'Riduci durata o cadenza e verifica di nuovo gli accenti.')
      const lower = Math.floor(c.maxFrames/duration)
      if (c.maxFrames >= 12) {
        const rate = lower >= 12 ? {fps:lower} : {fps:12,duration:c.maxFrames/12}
        option(x.output,lower >= 12 ? 'Mantieni la durata riducendo la cadenza.' : 'Accorcia il passaggio a 12 fps. La durata cambia.',rate)
        if (reducedBudget.size) option(x.output,'Rispetta insieme i limiti di pixel e fotogrammi. Verifica nuovamente taglio e durata.',{...reducedBudget,...rate})
      }
    }
    if (duration !== frames/fps) warnings.push('Durata di esportazione arrotondata a ' + frames + ' fotogrammi, ' + (frames/fps).toFixed(6) + ' s.')
    if (x.camera === 'orbit') option(x.output,'Con camera ferma controlla la silhouette frontale senza mostrare il retro.',{camera:'locked'})
    if (separate) option('hybrid','Estrai il PNG dallo stesso film evitando la seconda regia. Il PNG avrà il formato del film.',{imageSize:dim})
    if (audio || c.ffmpeg === false || (c.maxFrames && frames > c.maxFrames)) option('image','Controlla un solo fotogramma senza importare il mix o produrre un MP4.',{output:'image',size:still})
  }

  function exportFile(kind,name) {
    const png = kind === 'image'
    const base = {project,name}
    step(kind,'render',{...base,as:png?'frame':'film',...(png ? {time:x.stillFrame/fps} : {})},
      'Avvia solo dopo approvazione del provino. Attendi questo job prima di avviarne un altro.')
    step(kind+'Job','job',{wait:40},'Ripeti finché state è running. Esigi done e verifica result.files[0] in out/ con estensione ' + (png?'.png':'.mp4') + '.',{id:kind+'.job'})
    const file = kind+'Job.result.files.0'
    if (!png) step('delivery','delivery',{project,size:dim,fps,duration:frames/fps,audio:!!audio},
      verdict + (audio ? ' Controlla separatamente il sincronismo sulla copia codificata.' : ''),{file})
    outputs.push({kind,from:file,folder:png?'images/':'film/',size:png?still:dim})
  }

  if (drawing) {
    if (blockers.some(b => b.code === 'PIXELS')) return result()
    const base = {project,name:'tavola-'+tag}
    step('ink','pennino',{...base,recipe:{size:dim,layers:[{name:'linea',paths:[{points:source.points,width:4,stroke:'#171526'}]}]}},
      'Controlla che il tratto sia completo e la tavola corrisponda alle dimensioni richieste.')
    step('inkPreview','pennino_prova',{...base,frame:0,size:432},'Esamina il segno e i bordi al fotogramma 0 prima del PNG.')
    if (!blockers.length) {
      step('inkCheck','check',base,'Controlla ritagli e leggibilità. La tavola è fissa, quindi non richiede moto fra fotogrammi.')
      exportFile('image',base.name)
    }
    return result()
  }

  if (count < 100) {
    block('POINTS','Il budget ammette meno di 100 punti.','Porta maxPoints almeno a 100 per una ricetta a particelle.')
    return result()
  }
  if (count < x.count) warnings.push('Campionamento ridotto da ' + x.count + ' a ' + count + ' punti. Controlla che le parti sottili restino visibili.')
  if (count > 100 && !(x.output === 'model' && source.kind === 'rvp')) option(x.output,'Prova il profilo con meno campioni. Controlla le parti sottili prima di adottare la riduzione.',{count:Math.max(100,Math.floor(count/2))})
  const existing = source.kind === 'rvp'
  if (source.kind === 'import') {
    step('model','asset',{project,path:source.path,count,convert:true},
      'Controlla che file termini in .rvp. Conserva la sorgente e usa il nome restituito anche in caso di collisione.')
  } else if (!existing) {
    const {kind,...body} = source
    const args = {project,name:'modello-'+tag,count,storage:'exact',material:'original'}
    if (kind === 'profile') {
      step('profile','profile_path',body,'Controlla warnings, raggi di curvatura e continuità fra le ' + (source.points.length-1) + ' sezioni.')
    } else args.source = kind === 'disc' ? {disc:true} : body
    step('model','particles',args,'Verifica file, bounds e parts. Attesi ' + count + ' punti nel modello.',kind === 'profile'?{source:'profile.source'}:{})
  }
  step('catalog','particle_catalog',{project,limit:128,...(existing?{file:source.file}:{})},
    'Scorri le pagine con offset finché more è zero. Verifica gli ID distinti contro totalParts e la somma dei conteggi contro count.' +
    (source.kind === 'profile' ? ' Attesi gli ID da 0 a ' + (source.points.length-2) + '.' : ''),existing?{}:{file:'model.file'})
  if (x.output === 'model' || x.output === 'hybrid') outputs.push({kind:'model',from:'catalog.file',folder:'assets/'})
  if (!film && !image) return result()
  if (blockers.some(b => b.code !== 'FFMPEG' || !!audio)) {
    option('model','Ferma il lavoro dopo il controllo delle parti. Mantieni lo stesso RVP per riprendere la regia.',{output:'model'})
    return result()
  }

  if (audio) step('music','song',{project,path:audio.path,version:String(audio.version),as:'audio-'+tag+'-v'+audio.version},
    'Esigi version v' + audio.version + ', almeno ' + duration + ' s, music.file, music.timing e il segnale ' + signal + ' in hits o signals. Se manca un requisito fermati.')
  step('camera','shot_check',{subject:'rigid',camera:x.camera === 'orbit'?'orbit':'fixed',mode:'3d'},
    'La verifica è dichiarativa. Controlla nel provino che il soggetto resti intero anche agli estremi del movimento.')

  function direct(id, size, moving, pictureOnly) {
    const name = id+'-'+tag
    const video = {size,fps,duration:moving?duration:1,...(!moving?{shutter:0}:{})}
    const shot = {count,camera:x.camera,material:'original',effect:'still'}
    if (audio) {
      shot.bindings = [{target:'set.spin',signal,mode:'speed',base:3,amp:15}]
      if (signal !== 'bass') shot.cue = {at:0.5,prefer:signal,window:Math.min(1,duration/4)}
    }
    if (moving && (!audio || shot.cue)) {
      shot.curves = [{target:'set.scale',keys:[[0,0.94],[0.5,1],[1,0.94]],easing:'smooth'}]
    }
    const recipe = {name,video,shots:[shot],direction:moving?'cinema':'manual',target:pictureOnly?'generic':target}
    const bind = {'shots.0.source':'catalog.file',...(audio?{'video.music':'music.music'}:{})}
    const times = moving ? [...new Set([0,Math.floor(frames/2),frames-1,...(image?[x.stillFrame]:[])])].sort((a,b)=>a-b).map(n=>n/fps) : [0]
    step(id+'Preview','vision_preview',{project,recipe,side:432,times},
      'Verifica centro, contorno e margini in ' + times.length + ' viste. Controlla warnings e parti mancanti prima di salvare.',
      Object.fromEntries(Object.entries(bind).map(([k,v])=>['recipe.'+k,v])))
    step(id,'particle_video',{project,...recipe},'Conferma la ricetta vista in anteprima. Confronta frames con ' + (moving?frames:fps) + ' e controlla timeline e modelBytes.',bind)
    const base = {project,name}
    if (audio) step(id+'Cues','cue_sheet',base,shot.cue ?
      'Controlla acts[0].cue.source e frame. Se il segnale manca, rivedi la finestra. Ispeziona il fotogramma di aggancio e i due adiacenti.' :
      'Verifica durata e fps. Il basso modula la velocità senza aggancio a un evento. Confronta la rotazione con la curva bass.')
    if (moving && !pictureOnly) {
      step(id+'Quality','quality',{...base,target,direction:'cinema',...(x.forms?{forms:x.forms}:{})},verdict)
      step(id+'Sheet','sheet',{...base,times},'Controlla l’inizio, il centro e l’ultimo fotogramma. Approfondisci i tempi segnalati in quality.reviewTimes.')
    } else step(id+'Look','look',{...base,time:x.stillFrame/fps},'Controlla i margini alla dimensione di uscita prima di confermare il PNG.')
    step(id+'Check','check',base,'Risolvi o motiva gli avvisi di ritaglio, sovraesposizione e leggibilità.')
    return name
  }

  const primary = direct(film?'sequenza':'studio',dim,film,false)
  if (image) exportFile('image',separate ? direct('copertina',still,true,true) : primary)
  if (film && c.ffmpeg !== false) exportFile('film',primary)
  return result()
}
