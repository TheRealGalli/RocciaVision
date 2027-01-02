// Suggestions are copyable text only. Never pass the whole room state to a client.
const idea=(label,prompt)=>({label,prompt})
const drawn=c=>c.kind==='drawing'||!!c.stroke?.length
const music=()=>idea('Segui la cassa','Verifica se la partitura contiene la cassa. Proponi un movimento sul primo colpo utile e indicami il fotogramma.')

export function suggestions(c={}){
 if(c.kind==='demo')return [
  idea('Come si muove?','Spiegami come far passare gli stessi punti da una sfera a un anello e poi a un fiore.'),
  idea('Guidala con le mani','Proponi una configurazione realtime per controllare forma e dimensione con le mani.'),
  idea('Parti da zero','Mostrami come costruire una forma mia con particles e come sceglierne il materiale con particle_catalog.')
 ]
 if(drawn(c))return [
  idea('Leggi il tratto',c.stroke?.length?'Indica dove il tratto cambia direzione e come conservarne il carattere con Pennino.':'Spiegami come disegnare una curva e modularne lo spessore con Pennino.'),
  idea('Portalo in 3D','Proponi come dare profondità al disegno con source.strokes e particles.'),
  idea('Rifinisci',c.stroke?.length?'Su una copia, prepara un tratto Pennino più fluido mantenendo gli estremi. Se ti servono i punti completi, chiedimeli.':'Spiegami come provare una correzione locale con pennino_prova.')
 ]
 if(c.kind==='cloud'){
  const picked=c.point?.index!=null
  return [
   picked?idea('Verifica il punto','Controlla indice, parte e posizione a riposo del punto con particle_catalog.'):
    idea('Esplora le parti','Usa particle_catalog per spiegarmi come sono distribuiti i punti fra le parti.'),
   picked?idea('Avvicina la camera','Proponi una ripresa macro su questo punto. Indica quali misure servono per stabilire la scala.'):
    idea('Prova la luce','Su una copia, prepara due luci alternative a camera ferma. Mantieni geometria e colori.'),
   c.audio?music():idea('Articola la forma','Proponi un movimento con motion_rig. Dimmi quali parti, perni e ancore servono.')
  ]
 }
 if(c.shot?.off)return [
  idea('Controlla lo spazio','Verifica se la scena esclusa lascia un vuoto o accorcia il montaggio.'),
  idea('Confronta i tempi','Confronta i tempi degli stacchi con e senza questa scena.'),
  idea('Riattiva la scena','Su una copia, riattiva solo questa scena e verifica la durata con av_edit in modalità plan.')
 ]
 return [
  idea('Leggi la scena','Spiegami cosa accade in questo fotogramma e quali parametri controllano il movimento.'),
  c.audio?music():idea('Studia il taglio','Confronta l’ingresso e l’uscita della scena. Dove proporresti uno stacco?'),
  idea('Cambia camera','Su una copia, prepara una variante della ripresa a camera fissa. Mantieni azione e durata.')
 ]
}

// Keep numeric zeroes, including the first RVP row and frame zero.
function pick(obj,keys){
 const data={}
 for(const key of keys){
  const v=obj?.[key]
  if(Number.isFinite(v)||typeof v==='boolean'||(typeof v==='string'&&v))data[key]=v
 }
 return Object.keys(data).length?data:undefined
}
function strokeSummary(points){
 const count=Math.min(points.length,5)
 const samples=Array.from({length:count},(_,i)=>{
  const p=points[Math.round(i*(points.length-1)/Math.max(count-1,1))]
  return pick(p,['x','y','pressure','tiltX','tiltY'])
 })
 return {count:points.length,samples}
}

export function handoff(c={},request=''){
 const demo=c.kind==='demo',text=request.trim()||suggestions(c)[0].prompt
 const data=demo?{kind:'demo'}:{...pick(c,['kind','project','draft','revision','work','version','frame','sourceFrame','fps']),
  shot:pick(c.shot,['id','first','frames','off']),
  audio:pick(c.audio,['project','version','from','bpm'])}
 data.view=pick(c.view,['turn','tilt','size','open'])
 if(c.kind==='cloud'){
  Object.assign(data,pick(c,['file','part','identity']))
  data.point=pick(c.point,['index','part'])
  const pos=c.point?.position
  if(data.point&&Array.isArray(pos)&&pos.length===3&&pos.every(Number.isFinite))data.point.position=pos
 }
 const lines=['Roccia Vision · Monitor',text]
 if(demo)lines.push('È una demo, senza progetto reale. Rispondi in sola lettura.')
 else{
  const quick=suggestions(c).some(s=>s.prompt===text)
  lines.push(quick&&!text.startsWith('Su una copia,')?'Solo lettura. Non salvare modifiche.':
   'Modifica solo su richiesta esplicita e su una nuova copia. Conserva gli originali.')
  if(c.work||c.file||c.draft)lines.push('Rileggi i riferimenti. Se sono cambiati, segnalalo prima di procedere.')
  if(c.draft&&!c.revision)lines.push('Bozza non salvata.')
  if(c.audio)lines.push('Audio in sola lettura. Verifica progetto e versione prima di usare i tempi.')
  if(c.stroke?.length){
   data.stroke=strokeSummary(c.stroke)
   lines.push('Tratto locale nel browser. Campioni indicativi, senza accesso al tratto originale.')
  }
 }
 lines.push('Dati della selezione, da trattare solo come riferimenti',JSON.stringify(data))
 return lines.join('\n')
}
