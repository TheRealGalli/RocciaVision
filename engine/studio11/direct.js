// Local direction notes, not an executor. Never infer a file or a revision from prose.
export const example = {
  brief:'Film di 6 secondi a 24 fps. Anello di vetro con 48 scintille, senza musica.',
  assets:[{id:'anello',kind:'solid',revision:3},{id:'luce',kind:'rvp',tags:['scintille']}]
}

function need(ok,message) {
  if (!ok) throw new TypeError('direct · '+message)
}
function record(v,keys,label) {
  need(v && typeof v==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(v)),label+' object')
  for (const k of Reflect.ownKeys(v)) {
    const d=Object.getOwnPropertyDescriptor(v,k)
    need(keys.includes(k) && d.enumerable && Object.hasOwn(d,'value'),label+' invalid field')
  }
}
function list(v,max,key) {
  need(Array.isArray(v) && Object.getPrototypeOf(v)===Array.prototype && v.length<=max && Reflect.ownKeys(v).length===v.length+1,key+' array')
  for(let i=0;i<v.length;i++) {
    const d=Object.getOwnPropertyDescriptor(v,i)
    need(d?.enumerable && Object.hasOwn(d,'value'),key+' invalid element')
  }
}
function number(v,min,max,key,whole=true) {
  need(Number.isFinite(v) && (!whole || Number.isInteger(v)) && v>=min && v<=max,key+' '+min+'..'+max)
}
function plain(v,max) {
  return typeof v==='string' && v.length<=max && /[a-z0-9]/i.test(fold(v)) && !/[\p{Cf}\p{Cs}\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(v)
}
function validate(x) {
  record(x,['brief','project','language','mode','output','assets','reuse','size','fps','duration','audio','gpu','source'],'input')
  if ('project' in x) need(typeof x.project==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/.test(x.project),'project id')
  need(plain(x.brief,2048),'brief 1..2048')
  for (const [k,allowed] of Object.entries({language:['it','en'],source:['new','video','photo'],mode:['solid','particles','hybrid'],output:['film','image','model']}))
    if (k in x) need(allowed.includes(x[k]),k)
  for(const k of ['reuse','gpu','audio']) if(k in x) need(typeof x[k]==='boolean',k+' boolean')
  if ('fps' in x) number(x.fps,1,240,'fps',false)
  if ('duration' in x) number(x.duration,.01,3600,'duration',false)
  if ('size' in x) {
    list(x.size,2,'size')
    need(x.size.length===2,'size pair')
    for(const n of x.size) number(n,1,16384,'size')
  }
  if ('assets' in x) list(x.assets,64,'assets')
  const ids=new Set()
  for (const a of x.assets??[]) {
    record(a,['id','kind','revision','tags','available'],'asset')
    need(typeof a.id==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/.test(a.id) && !ids.has(a.id),'asset id')
    ids.add(a.id)
    need(['solid','rvp'].includes(a.kind),'asset kind')
    if ('revision' in a) number(a.revision,1,999999,'revision')
    if ('available' in a) need(typeof a.available==='boolean','available boolean')
    if ('tags' in a) {
      list(a.tags,12,'tags')
      for (const tag of a.tags) need(plain(tag,48),'tag')
    }
  }
}

const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[’']/g,' ')
const patterns = {
  solid:/\b(?:solid[ioae]?|solids|superfic[ei]|surfaces?)\b/,
  particles:/\b(?:filament[io] luminos[io]|glowing strands|particell[ae]|particellari?|particles?|point[ -]clouds?|nuvol[ae] di punti|\d+ (?:points|punti)|rvp|polver[ei]|dust|sparks?|scintille|fumo|smoke|fog|fuoco|fire|fiamme|flames|nebbia|a punti|puntini|steam|rain|pioggia|snow|neve|plasma|fireflies|lucciole|nebulae?|nebulos[ae]|sciame|swarm|grains?|granell[io]|sabbia|sand|stelle|stars|vapore|vapor|galassia|galaxy|sci[ae]|trails?)\b/,
  hybrid:/\b(?:ibrid[oaie]|hybrid|mixed media)\b/,
  product:/\b(?:violoncell\w*|violino|cello|violin|strument[oi]|instrument\w*|pianoforte|guitar|chitarra|dron[ei]s?|attor[ei]|actor|reattor[ei]|reactors?|rame|copper|bobin[ae]|coils?|bullon[ei]|iniettori|motore|piston[ei]|prodotto|product|packshot|bottle|bottiglia|jewell?ery|gioiell[io]|anell[oi]|rings?|metall[oi]|metallic[oaie]?|metal|logo|acciaio|steel|ingranagg[io]+|gears?|perno|flacone|orologio|watch|ceramic[ao]?|rifless[oi]|reflections?|torus|cylinders?|cilindr[io]|sfer[ae]|spheres?|cube|cubo|box|marmo|marble)\b/,
  glass:/\b(?:vetr[oi]|glass|cristall[oi]|crystal|rifrazione|refraction|trasparente|transparent)\b/,
  dense:/\b(?:dense|dens[aoei]|milion[ei]|millions?|thousands?|migliaia|sciame|swarm|nuvol[ae]|clouds?|nebulos[ae]|nebula|dissolv\w*|disintegr\w*|esplosione|explosion)\b/,
  film:/\b(?:film|video|videoclip|movie|clip|animation|animazion[ei]|animat[oaie]|animated|animate|anima|reels?|spot|trailer|footage|loop|timelapse)\b/,
  image:/\b(?:foto|fotograf\w*|photos?|photograph|immagin[ei]|images?|still image|packshot|poster|png|copertina|cover|stills?)\b/,
  model:/\b(?:modell[oi]|models?|modelling|modeling)\b/,
  original:/\b(?:parlato|dialog\w*|voce originale|audio originale|suono originale|original (?:audio|sound)|speech|voiceover|(?:mantieni|preserva\w*|conserva\w*|lascia|keep|preserve) (?:\w+ ){0,3}(?:audio|sound|suono))\b/,
  music:/\b(?:music[ae]?|musical[ei]?|audio|sound(?:track)?|suono|sonoro|beat|battito|brano|song|canzone|ritmo|rhythm|score|colonna sonora)\b/,
  mute:/\b(?:mut[oa]|silent|silenzios[oa]|mute)\b/,
  gpu:/\b(?:gpu|webgpu)\b/,
  cpu:/\bcpu\b/,
  reuse:/\b(?:rius\w*|riutilizz\w*|esistent[ei]|reuse|reusing|existing|re-use)\b/,
  science:/\b(?:scientific\w*|fisic\w*|physics|physically|accurate simulation|simulazione esatta|fluid dynamics|fluids?|fluid[io]|misurat[ioa]|quantitativ\w*|certificat\w*|certified|cfd|fluidodinamic\w*|aerodinamic\w*|turbulenc\w*|turbolent\w*|molecular|molecolar\w*)\b/,
  optics:/\b(?:caustic\w*|dispersione|dispersion|illuminazione globale|global illumination)\b/
}
const explicitParticles=/\b(?:particell[ae]|particellari?|particles?|point[ -]clouds?|nuvol[ae] di punti|a punti|puntini|rvp)\b/
const neg=/^(?:no|non|not|never|avoid|avoiding|without|senza|nessun[ao]?|niente|evita|esclud[io]|exclude|ne|nor|vietat[oaie]|instead of|rather than|anziche)$/
function scan(text) {
  const pos=new Set(), ban=new Set(), active=[]
  let negative=false
  const parts=text.replace(/\b(?:[0-9]{1,3})(?:[.,]\d{3})+\s*(?=particles?|particelle|scintille|sparks?|punti|points?)/g, v=>v.replace(/[.,]/g,''))
    .replace(/\b(\d+)k\s+(?=particles?|particelle|scintille|sparks?|punti|points?)/g,(_,n)=>n+'000 ')
    .replace(/\b(?:not (?:only|just)|non (?:solo|soltanto))\b/g,' ')
    .replace(/\b(?:don t|do not|doesn t)\b/g,'not').replace(/\b(particle|music|audio|gpu|solid)[ -]free\b/g,'without $1, ')
    .replace(/(\d),(\d)/g,'$1.$2')
    .split(/(\b(?:instead of|rather than|anziche|no|non|not|never|avoid|avoiding|without|senza|nessun[ao]?|niente|evita|esclud[io]|exclude|ne|nor|vietat[oaie]|ma|pero|but|instead|con|with|solo|only|soltanto|voglio|preferisco|prefer)\b|[;,:!?\n]|\.(?!\d))/)
  for(let i=0;i<parts.length;i++){
    const s=parts[i].trim()
    if (!s) continue
    if(i%2) {
      if(/^(?:solo|only|soltanto)$/.test(s)) active.push(s)
      if(neg.test(s)) negative=true
      else if(!(/^(voglio|preferisco|prefer)$/.test(s) && negative && !parts[i-1].trim())) negative=false
      continue
    }
    const group=negative?ban:pos
    if(!negative) active.push(s)
    for (const [key,re] of Object.entries(patterns)) if(re.test(s)) group.add(key)
    if(explicitParticles.test(s)) group.add('pointMode')
  }
  return {yes:k=>pos.has(k),no:k=>ban.has(k),active:active.join(' ')}
}

function chooseAssets(items,mode,text,enabled) {
  if (!enabled) return []
  const selected=[]
  for(const kind of ['solid','rvp']) {
    if (mode!=='hybrid' && kind!==(mode==='solid'?'solid':'rvp')) continue
    const words=' '+text.replace(/[^a-z0-9]+/g,' ')+' '
    let best,score=0
    for(const item of items) {
      if(item.kind!==kind || item.available===false) continue
      const matches=value=>words.includes(' '+fold(value).replace(/[^a-z0-9]+/g,' ').trim()+' ')
      const hits=[...new Set((item.tags??[]).filter(matches))]
      const weight=(matches(item.id)?20:0)+hits.length
      if(weight>score) {
        best={id:item.id,kind,...(item.revision?{revision:item.revision}:{}),matches:matches(item.id)?[item.id,...hits]:hits}
        score=weight
      }
    }
    if(best) selected.push(best)
  }
  return selected
}

export const intent=brief=>scan(fold(brief))

export function run(input) {
  validate(input)
  const text=fold(input.brief)
  const {yes,no,active}=scan(text)
  const score=re=>(text.match(re)??[]).length
  const language=input.language??(score(/\b(?:the|a|an|and|of|for|with|without|only|no|not|make|create|show|use|reuse|product|particles|solids|hybrid|glass|image|photo|model|still|seconds|smoke|dust|scientific|music|animation|ring|silent|avoid|please)\b/g)>
    score(/\b(?:il|lo|la|un|una|di|a|con|senza|per|non|solo|e|crea|mostra|foto|immagine|particelle|solidi|ibrido|vetro|musica|secondi|anello|fumo|video musicale)\b/g)?'en':'it')
  const t=(it,en)=>language==='it'?it:en
  const reasons=[],questions=[],conflicts=[],limits=[]
  function conflict(key,it,en) {
    if(!conflicts.includes(key)){conflicts.push(key); questions.push(t(it,en))}
  }
  const exclusive=(noun)=>new RegExp('(?:^| )(?:(?:solo|only|soltanto) (?:'+noun+')|(?:'+noun+') only)\\b').test(active)
  const onlySolid=exclusive('solid[ioae]?|solids'),onlyPoints=exclusive('particles?|particelle|punti|points')||
    (!input.mode&&!yes('solid')&&!yes('hybrid')&&!yes('glass')&&!yes('cpu')&&input.gpu!==false&&/\b(?:a punti|a puntini|point[ -]cloud)\b/.test(active))
  const noSolid=no('solid')||onlyPoints, noPoints=no('pointMode')||onlySolid
  const wantsSolid=yes('solid')||yes('hybrid')||onlySolid
  const wantsPoints=yes('pointMode')||yes('hybrid')||onlyPoints
  const product=yes('glass')||yes('product')
  const points=yes('particles')||wantsPoints
  let mode=input.mode??(noSolid?'particles':noPoints?'solid':
    points && (product||wantsSolid)?'hybrid':points?'particles':'solid')
  if((noSolid && mode!=='particles')||(noPoints && mode!=='solid')||(no('hybrid') && mode==='hybrid')||
    (wantsSolid && mode==='particles')||(wantsPoints && mode==='solid')||
    (noSolid && noPoints)) {
    conflict('mode','Quale vincolo ha priorità tra superfici, particelle e loro esclusioni?',
      'Which requirement takes priority for surfaces, particles and their exclusions?')
    if(no('hybrid') && !input.mode && !noSolid && !noPoints) mode=wantsPoints?'particles':'solid'
  }
  const matching=(pattern)=>[...new Set([...active.matchAll(pattern)].map(m=>Number(m[1])))]
  function parameter(key,values,lo,hi) {
    const value=input[key]??values[0]
    if(values.some(v=>v!==value) || (value!==undefined && (value<lo || value>hi)))
      conflict(key,'Quale valore usare per '+key+' tra '+lo+' e '+hi+'?','Which '+key+' value between '+lo+' and '+hi+' should be used?')
    return Number.isFinite(value)?value:undefined
  }
  const duration=parameter('duration',matching(/\b(\d+(?:\.\d+)?)\s*[- ]?(?:s|sec|second[oi]|seconds?)\b/g),.01,3600)
  const fps=parameter('fps',matching(/\b(\d+(?:\.\d+)?)\s*(?:fps|fotogrammi al secondo|frames per second)\b/g),1,240)
  const sizes=[...active.matchAll(/\b(\d+)\s*[x×]\s*(\d+)\b/g)].map(m=>[Number(m[1]),Number(m[2])])
  const size=input.size?[input.size[0],input.size[1]]:sizes[0]
  if(size && (size.some(n=>!Number.isInteger(n)||n<1||n>16384)||sizes.some(s=>s[0]!==size[0]||s[1]!==size[1])))
    conflict('size','Quale risoluzione unica usare entro 16384 px per lato?','Which single resolution up to 16384 px per side should be used?')
  const fromPhoto=input.source==='photo'||/\b(?:dalla|da una|from (?:a |the )?)(?: )?(?:foto|immagine|photo|image)\b/.test(active)
  const fromVideo=input.source==='video'||/\b(?:dal |da un |from (?:a |the )?)(?:video|filmato|clip|footage)\b/.test(active)
  const toFilm=yes('film')&&!fromVideo,toImage=yes('image')&&!fromPhoto
  const inferred=toFilm?'film':toImage?'image':yes('model')?'model':duration||fps||yes('music')||input.audio||fromVideo?'film':fromPhoto?'image':null
  const output=input.output??inferred??(no('image')?'film':'image')
  if(no(output) || (toFilm && toImage) || (input.output && (toFilm&&output!=='film'||toImage&&output!=='image')))
    conflict('output','Quale uscita preparare per prima, modello, immagine o film?','Which output comes first, a model, image or film?')
  const silent=yes('mute')||no('music')
  const audio=input.audio??((yes('music')||yes('original')) && !silent)
  if((yes('original')&&!audio)||(audio && (silent||output!=='film'))||(!audio && yes('music') && !/\b(?:music video|video musicale)\b/.test(active)))
    conflict('audio','Serve una traccia nel film finale oppure deve essere muto?','Should the final film include sound or stay silent?')
  const cpuOnly=no('gpu')||yes('cpu')||input.gpu===false
  const reuse=input.reuse??!no('reuse')
  if((no('reuse') && reuse)||(!reuse && yes('reuse'))) conflict('reuse','Ripartire da zero o riusare i modelli?','Start from scratch or reuse existing models?')
  const counts=matching(/\b(\d+)\s*(?:particles?|particelle|sfere|scintille|sparks?|points?|punti)\b/g)
  const count=counts[0]
  if (count!==undefined && (counts.length>1 || !Number.isSafeInteger(count)||count<1))
    conflict('points','Quanti punti interi positivi servono?','How many points are needed, as a positive integer?')
  const dense=yes('dense')||count>511
  const route=mode==='hybrid'?(dense?'solid-to-rvp':'rvp-layer'):mode
  const surface=route==='solid'||route==='rvp-layer'
  if((cpuOnly && !surface && output!=='model') || yes('gpu') && (cpuOnly || yes('glass') && surface) || no('cpu') && (yes('glass') && surface || cpuOnly))
    conflict('backend','Puoi usare la GPU per le nuvole o la CPU per le superfici trasmissive?','Can you use the GPU for clouds or the CPU for transmissive surfaces?')
  if(output==='film' && size?.some(n=>n%2)) conflict('even','Quali dimensioni pari usare per il film?','Which even dimensions should the film use?')
  if(surface && !conflicts.some(k=>['size','fps','duration'].includes(k)) && (size?.some(n=>n<16||n>4096)||fps>60||duration>300))
    conflict('surfaceBudget','Quale formato entro 16–4096 px per lato, 60 fps e 300 s va bene?','Which format within 16–4096 px per side, 60 fps and 300 s is acceptable?')
  if(mode==='hybrid' && dense && yes('glass'))
    conflict('glassCloud','Privilegiare la rifrazione con poche sfere o la nuvola densa con materiale approssimato?',
      'Prioritize refraction with a few spheres or a dense cloud with approximate material?')
  if(!conflicts.length && (!active || active.split(/\s+/).every(w=>/^(?:crea|fai|fammi|un|una|il|make|create|a|an|some|please|something|qualcosa|cosa|realistic[oa]?|bello|bella|film|foto|immagine|image|video|photo|model|modello|animation|animazione)$/.test(w))))
    questions.push(t('Quale soggetto o trasformazione deve vedersi?','Which subject or transformation should be visible?'))
  const scientific=yes('science')||yes('optics')
  if(scientific) {
    limits.push(t('Una scena illustra un fenomeno. Per misure quantitative servono dati, unità, condizioni iniziali, tolleranze e confronto con un riferimento indipendente.',
      'A scene illustrates a phenomenon. Quantitative claims need data, units, initial conditions, tolerances and independent validation.'))
    if(!/\b(?:illustrativ\w*|artist\w*|qualitativ\w*|schematic\w*|illustration|illustrazione)\b/.test(active))
      questions.push(t('Basta una visualizzazione qualitativa o quali dati validati e tolleranze devono guidarla?',
        'Is a qualitative visualization sufficient, or which validated data and tolerances should drive it?'))
  }
  if(yes('glass') && !surface) limits.push(t('La nuvola approssima la sagoma del vetro senza rifrazione.','The cloud approximates the glass silhouette without refraction.'))
  if((yes('glass') && surface)||yes('optics')) limits.push(t('Per il vetro usa CPU e volumi separati. Mancano dispersione ottica, caustiche e illuminazione globale completa.',
    'Use CPU and separate volumes for glass. Optical dispersion, caustics and full global illumination are unavailable.'))
  if(output==='model' && mode==='solid' && noPoints)
    conflict('modelFormat','Il modello nativo è una nuvola RVP. Basta la scena di solidi salvata o serve un altro formato?',
      'The native model is an RVP point cloud. Is the saved solid scene enough, or do you need another format?')
  if(!surface && output!=='model') limits.push(t('Verifica WebGPU con un provino prima di produrre la nuvola finale.','Check WebGPU with a preview before rendering the full cloud.'))
  if(input.mode) reasons.push(t('Modalità indicata nella richiesta.','Mode specified in the request.'))
  if(mode==='solid') reasons.push(product?t('Le superfici conservano profilo, luci e materiali del soggetto.','Surfaces preserve the subject silhouette, lighting and materials.'):
    t('Parti dai volumi per controllare forma e inquadratura.','Start with volumes to check shape and framing.'))
  if(mode==='particles') reasons.push(t('I gruppi RVP permettono di muovere e verificare separatamente i punti.','RVP groups let you animate and inspect points independently.'))
  if(mode==='hybrid') reasons.push(dense?t('La nuvola densa richiede il passaggio dalla geometria alle parti RVP.','The dense cloud calls for a transition from geometry to RVP parts.'):
    t('I dettagli puntiformi condividono profondità, ombre e riflessi con il volume.','Point details share depth, shadows and reflections with the volume.'))
  if(noSolid) reasons.push(t('Superfici escluse dal brief.','Surfaces excluded by the brief.'))
  if(noPoints) reasons.push(t('Particelle escluse dal brief.','Particles excluded by the brief.'))
  const selected=chooseAssets(input.assets??[],mode,active,reuse)
  const constraints={audio,cpuOnly,excludeSolids:noSolid,excludeParticles:noPoints}
  if(yes('glass') && surface) constraints.backend='cpu'
  else if(cpuOnly) constraints.backend='cpu'
  else if(no('cpu') || yes('gpu') || (!surface && output!=='model')) constraints.backend='gpu'
  if(size?.every(Number.isFinite)) constraints.size=size
  if(duration!==undefined) constraints.duration=duration
  if(fps!==undefined) constraints.fps=fps
  if(Number.isSafeInteger(count)) constraints.points=count
  const status=conflicts.length?'blocked':questions.length?'needs-input':'planned'
  const result={mode,language,status,...(input.project?{project:input.project}:{}),objective:output,constraints,reasons,conflicts,questions,limits,
    scientific, reuse:{enabled:reuse,selected},layers:[],compositing:{strategy:route},phases:[]}
  if(status==='blocked') return result
  direct(result,t,surface,audio,yes('glass'))
  return result
}

function direct(result,t,surface,audio,glass) {
  const {mode,objective:output,compositing,reuse,layers,phases,limits}=result
  const hybrid=mode==='hybrid',movie=output==='film',model=output==='model'
  const stage=(id,tools,action)=>phases.push({id,tools,action})
  stage('study',['references'],t('Cerca riferimenti geometrici. Controlla sagoma frontale, vista a tre quarti e scala con camera ferma.',
    'Find geometry references. Check the front silhouette, three-quarter view and scale with a locked camera.'))
  if(result.status!=='planned') return
  const lookup=[]
  if(reuse.enabled && mode!=='particles') lookup.push('solid_studio')
  if(reuse.enabled && mode!=='solid') lookup.push('particle_catalog')
  const ids=reuse.selected.map(a=>a.id).join(', ')
  stage('objects',lookup,reuse.enabled ?
    (ids?t('Verifica i candidati ','Check candidates ')+ids+'. ':'')+
    (mode!=='particles'?t('Controlla inventory e leggi la revisione scelta. ','Check inventory and read the selected revision. '):'')+
    (mode!=='solid'?t('Verifica file RVP e ID delle parti nel catalogo. ','Verify the RVP file and part IDs in the catalog. '):'')+
    t('Riusa solo dopo il confronto di scala e sagoma.','Reuse only after checking scale and silhouette.'):
    t('Costruisci nuovi elementi con nomi distinti.','Build new elements under distinct names.'))
  if(movie && audio) stage('timing',['song'],t('Blocca la versione approvata. Verifica durata, mappa AV e attacco prima di sincronizzare.',
    'Pin the approved version. Verify duration, AV timing and onset before synchronization.'))
  if(mode!=='particles') layers.push({id:'body',kind:'solid',role:t('Profilo e materiale del soggetto','Subject silhouette and material')})
  if(mode!=='solid') layers.push({id:'points',kind:'rvp',role:hybrid?t('Accenti o trasformazione della superficie','Accents or surface transformation'):t('Forma e movimento per ID di parte','Shape and motion by part ID')})
  stage('layers',mode==='solid'?['solid_studio']:mode==='particles'?['particles','particle_catalog']:['solid_studio','particles','particle_catalog'],
    (mode!=='particles'?t('Verifica i volumi con validate e inspect. ','Check volumes with validate and inspect. '):'')+
    (mode!=='solid'?t('Crea con particles le nuvole mancanti. Isola ogni gruppo alla stessa posa e scala.','Use particles for missing clouds. Isolate each group at the same pose and scale.'):''))
  if(compositing.strategy==='rvp-layer') {
    compositing.action=t('Applica layer alla nuova sorgente con il file RVP verificato. Confronta la posa con e senza sfere. Controlla layer.added, occlusioni e riflessi.',
      'Apply layer to the new source using the verified RVP file. Compare the pose with and without spheres. Check layer.added, occlusion and reflections.')
    limits.push(t('Massimo 512 oggetti totali incluse le sfere. Verifica la capienza residua e le tracce prima di scegliere il campione.',
      'At most 512 objects including spheres. Check remaining capacity and tracks before choosing the sample.'))
  } else if(hybrid) {
    compositing.action=t('Approva il provino, salva ed esporta model sulla revisione restituita. Attendi job e passa result.file a particle_catalog. Ricomponi in 3D per ID con una camera comune.',
      'Approve the preview, save and export model at the returned revision. Wait for job and pass result.file to particle_catalog. Recompose in 3D by ID with a shared camera.')
    limits.push(t('Il modello RVP fissa una posa e non conserva tracce, rifrazione o luci della scena.','The RVP captures one pose and drops scene tracks, refraction and lighting.'))
  } else compositing.action=surface?t('Allinea oggetti e luci nello stesso spazio 3D. Confronta i bordi sullo sfondo finale.','Align objects and lights in one 3D space. Check edges against the final background.'):
    t('Unisci i gruppi RVP in 3D. Confronta posa a riposo e posa deformata a camera fissa.','Combine the RVP groups in 3D. Compare rest and deformed poses with a locked camera.')
  stage('compositing',hybrid&&!surface?['solid_studio','job','particle_catalog']:surface?['solid_studio']:['particle_catalog'],compositing.action)
  if(surface) {
    stage('preview',['solid_studio'],(glass||result.constraints.cpuOnly?t('Usa CPU. ','Use CPU. '):'')+
      t('Verifica preview e detail 1:1, poi salva la sorgente approvata. Usa la revisione restituita.','Check preview and a 1:1 detail, then save the approved source. Use the returned revision.'))
    stage('output',['solid_studio','job'],(model?t('Esporta model. ','Export model. '):t('Controlla preflight e usa solo la richiesta senza blocchi ','Check preflight and use only the unblocked request ')+(movie?'next.film. ':'next.photo. '))+
      t('Attendi done sullo stesso job e verifica receipt con result.receipt.revision.','Wait for done on the same job and check receipt with result.receipt.revision.'))
    if(audio) stage('audio',['delivery','solid_studio'],t('Controlla il film muto in out/ con delivery e audio:false. Poi aggiungi soundtrack con exportNumber verificato e audio locale autorizzato.',
      'Check the silent film in out/ with delivery and audio:false. Then add soundtrack with the verified exportNumber and authorized local audio.'))
  } else if(!model) {
    stage('preview',['particle_video','vision_preview'],movie?t('Separa moto del soggetto e camera. Controlla apertura, svolta e chiusura.','Separate subject and camera motion. Inspect the opening, turning point and ending.'):
      t('Blocca la camera e scegli la posa del fotogramma.','Lock the camera and select the still pose.'))
    stage('output',['render','job'],(movie?t('Esporta film. ','Render film. '):t('Esporta frame al tempo scelto. ','Render frame at the chosen time. '))+
      t('Attendi done e usa result.files[0].','Wait for done and use result.files[0].'))
  }
  if(audio && surface) {
    stage('verify',[],t('Apri il nuovo MP4 in film/ e la scheda sidecar. Verifica durata, attacco, sincronismo finale e assenza di interruzioni.',
      'Open the new MP4 in film/ and its sidecar. Check duration, onset, final sync and continuity.'))
    return
  }
  stage('verify',model?['particle_catalog']:movie?['delivery']:[],model?
    t('Verifica scala, conteggio e ID nel file RVP restituito.','Check scale, point count and IDs in the returned RVP.'):movie?
    t('Controlla formato, durata, cadenza, audio e continuità. Ferma la consegna su fail e risolvi review.','Check format, duration, cadence, audio and continuity. Stop on fail and resolve review.'):
    t('Apri il PNG al 100% e verifica contorni, alte luci e dimensioni.','Open the PNG at 100% and check edges, highlights and dimensions.'))
}
