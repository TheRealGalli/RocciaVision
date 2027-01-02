// Monitor drafts are editable decisions. Never rewrite a source work or trust
// the client's derived frame positions. Everything here runs in Node or a tab.
const schema='roccia.monitor/1'
const cameras=['unfold','orbit','dolly','crane','dive','locked','vertigo','loop']
const check=(ok,message)=>{if(!ok)throw Error('Monitor · '+message)}
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max
const canonical=s=>typeof s==='string'&&/^[A-Za-z0-9][\w-]{0,60}$/.test(s)
const compatible='Questa ricetta contiene opzioni avanzate. Aprila con Vision per conservarle.'
function fields(o,keys,label){
 check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype,label)
 check(Object.keys(o).every(k=>keys.includes(k)),label)
}
function audio(m){
 fields(m,['file','timing','voice','version','start'],'Configurazione musicale non valida')
 check(m.file||m.timing,'Seleziona un mix o una partitura')
 for(const field of ['file','timing','voice'])if(field in m){
  // Project-local asset names only. The loader still verifies the actual files.
  const path=m[field],pattern=field==='timing'?/^assets\/[\w-]+(?:\.timing)?\.json$/:/^assets\/[\w-]+\.(wav|mp3|flac|m4a)$/i
  check(typeof path==='string'&&path.length<=128&&pattern.test(path),'Riferimento musicale non valido')
 }
 if('version' in m)check(canonical(m.version),'Versione musicale non valida')
 if('start' in m)check(Number.isFinite(m.start)&&m.start>=0&&m.start<=36000,'Inizio del brano non valido')
}

export function validateSequence(d){
 fields(d,['schema','fps','size','fixed','shots','music','score','cursor'],'Formato della sequenza non valido')
 check(d.schema===schema&&typeof d.fixed==='boolean','Schema o modalità della sequenza non validi')
 const {fps,size,shots}=d
 check(integer(fps,12,60),'Servono da 12 a 60 fotogrammi al secondo interi')
 check(Array.isArray(size)&&size.length===2&&Array.from(size).every(v=>integer(v,64,4096)&&v%2===0)&&size[0]*size[1]<=8294400,'Dimensioni non valide')
 if('music' in d||'score' in d){
  check(d.fixed,'La musica richiede tempi fissi')
  check(!('music' in d&&'score' in d),'Scegli una sola sorgente musicale')
  if('music' in d)audio(d.music)
  else{
   fields(d.score,['name','revision'],'Riferimento alla partitura non valido')
   check(canonical(d.score.name)&&integer(d.score.revision,1,1e8),'Nome o revisione della partitura non validi')
  }
 }
 check(Array.isArray(shots)&&shots.length<=128,'Puoi montare fino a 128 scene')
 const ids=new Set(),limit=900*fps
 let total=0
 for(const s of shots){
  fields(s,['id','work','first','frames','off','camera'],'Scena non valida')
  check(canonical(s.id)&&!ids.has(s.id)&&canonical(s.work),'Nome della presa o identificatore della scena non valido o duplicato')
  ids.add(s.id)
  check(typeof s.off==='boolean','Indica se la scena è esclusa')
  check(integer(s.first,0,limit-1)&&integer(s.frames,1,limit-s.first),'Intervallo sorgente non valido')
  if('camera' in s)check(cameras.includes(s.camera),'Camera non supportata nel Monitor')
  if(d.fixed||!s.off)total+=s.frames
 }
 if('cursor' in d){
  fields(d.cursor,['id','local'],'Selezione non valida')
  const s=shots.find(s=>s.id===d.cursor.id)
  check(s&&integer(d.cursor.local,0,s.frames-1),'Fotogramma di ripresa non valido')
 }
 check(total<=limit,'Il montaggio supera 900 secondi')
 return d
}

export function layout(d){
 validateSequence(d)
 let to=0
 const rows=[]
 for(const s of d.shots){
  if(s.off&&!d.fixed)continue
  const from=to
  to+=s.frames
  rows.push({id:s.id,from,to,gap:s.off})
 }
 return rows
}

export function compile(d,name){
 check(canonical(name),'Nome del montaggio non valido')
 const rows=layout(d)
 check(rows.length,'Aggiungi o riattiva almeno una scena')
 check(!rows.some(row=>row.gap),'C’è un vuoto nella sequenza. Riattiva o sostituisci la scena prima del montaggio.')
 const shots=d.shots.filter(s=>!s.off).map(s=>({
  work:s.work,start:s.first/d.fps,frames:s.frames,...(s.camera?{camera:s.camera}:{})
 }))
 return {name,mode:'plan',fps:d.fps,size:[...d.size],shots,
  ...(d.music?{music:{...d.music}}:{}),...(d.score?{score:{...d.score}}:{})}
}

// Import the original recipe, using the verified plan for implicit source
// offsets. Reject anything that would lose a camera curve or a musical cue.
export function fromPlan(recipe,plan){
 fields(recipe,['name','mode','review','cacheBytes','size','fps','music','score','range','shots'],compatible)
 const {name,size,fps,shots}=recipe
 check(canonical(name)&&plan?.name===name&&plan.fps===fps&&Array.isArray(size)&&size.length===2&&
  size.every((n,i)=>n===plan.size?.[i])&&Array.isArray(shots)&&shots.length>0&&shots.length<=128&&
  Array.isArray(plan.timeline)&&plan.timeline.length===shots.length,'Le scene non corrispondono al piano di montaggio')
 const d={schema,fps,size:[...size],fixed:false,shots:[]}
 if('score' in recipe){
  check(!('music' in recipe)&&recipe.score?.name===plan.score?.name&&recipe.score?.revision===plan.score?.revision,compatible)
  d.score={...recipe.score}
 }else if('music' in recipe)d.music={...recipe.music}
 else if(plan.music?.file||plan.music?.timing){
  // Pin implicitly inherited music before any reordering can change it.
  d.music={start:plan.music.start}
  for(const key of ['file','timing','version'])if(plan.music[key]!==undefined)d.music[key]=plan.music[key]
 }
 d.fixed=!!(d.music||d.score)
 let cursor=0
 for(const [i,s] of shots.entries()){
  fields(s,['work','start','frames','camera'],compatible)
  const p=plan.timeline[i]
  check(p&&p.work===s.work&&p.camera===s.camera&&p.frames===s.frames&&p.from===cursor&&p.to===cursor+s.frames&&
   Number.isFinite(p.start)&&(!('start' in s)||p.start===s.start),'Piano incoerente alla scena '+(i+1))
  const first=Math.round(p.start*fps)
  check(Math.abs(first-p.start*fps)<1e-7,'L’ingresso della scena '+(i+1)+' cade tra due fotogrammi. Mantieni la ricetta originale.')
  d.shots.push({id:'s'+(i+1),work:s.work,first,frames:s.frames,off:false,...('camera' in s?{camera:s.camera}:{})})
  cursor=p.to
 }
 check(cursor===plan.totalFrames,'Durata diversa dal piano di montaggio')
 if('range' in recipe)check(Array.isArray(recipe.range)&&recipe.range.length===2&&recipe.range[0]===0&&recipe.range[1]===cursor,
  'Il piano è un estratto. Apri la sequenza intera per modificarla.')
 return validateSequence(d)
}
