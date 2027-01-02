import {intent} from './direct.js'
import {machine} from './adaptive.js'

// This is a plan for the connected model, never a request to render or modify footage.
export function strategy(brief,d,input){
 const {active,yes}=intent(brief)
 const test=re=>re.test(active)
 const t=(it,en)=>d.language==='it'?it:en
 const editing=test(/\b(?:monta|montare|montami|accorcia\w*|shorten|taglia\w*|ritaglia\w*|edita\w*|edit\w*|trim|cut|splice|montaggio|girato|footage|filmato|sovrappon\w*|overlay)\b/)||
   test(/\b(?:video|foto|clip|immagine|photo|image)\b/)&&test(/\b(?:existing|esistent[ei]|sorgente|allegat[ao])\b/)
 const over=test(/\b(?:aggiung\w*|add|applica\w*|put)\b.*\b(?:a[l]?|alla|sul|sulla|onto|over|on|to|in)\b.*\b(?:video|foto|clip|immagine|photo|image|film)\b/)
 const grade=test(/\b(?:color grading|grade|grading|corregg\w*|correzione|desatura\w*|saturazion\w*|contrasto|contrast|exposure|esposizione|white balance|ricolora\w*)\b/)
 const voice=yes('original')
 const effect=(yes('particles')||input.mode==='particles'||input.mode==='hybrid')&&!d.constraints.excludeParticles
 const overlay=effect||over||test(/\b(?:vfx|overlay|sovrappon\w*|effetti speciali|visual effects)\b/)
 const conversion=yes('film')&&yes('image')
 const existing=d.objective!=='model'&&(input.source?input.source!=='new':(editing||over||conversion||grade&&(yes('image')||yes('film'))))
 const jewelry=test(/\b(?:gioiell[oi]|anell[oi]|jewell?ery|rings?|pendant|pendente|braccial[ei]|bracelet)\b/)
 const gesture=test(/\b(?:violoncell\w*|violino|cello|violin|strument[oi]|instrument\w*|pianoforte|guitar|chitarra|piano keys|dita|fingers?|mano|hand|presa|grasp)\b/)
 const human=test(/\b(?:volt[oi]|espression\w*|face|facial|persona|person|people|human|corpo|body|attore|actor)\b/)
 const crowd=test(/\b(?:storm[oi]|orda|folla|sciame|swarm|crowd|flock|horde|flotta|fleet|frattal\w*|fractal\w*)\b/)
 const optical=yes('glass')||yes('optics')
 const dense=d.constraints.points>100000||d.constraints.backend==='gpu'
 let tool=d.mode==='particles'?'particle_video':optical||d.objective==='model'||dense?
    d.compositing.strategy==='solid-to-rvp'?'particle_video':'solid_studio':'vision_studio'
 if(d.objective==='model'&&tool==='particle_video')tool='particles'
 let path=tool==='solid_studio'?'analytic':tool==='vision_studio'?'shared-depth':'point-cloud'
 const phases=[]
 if(d.status!=='planned')return {route:{tool:'clarify',guide:'studio11'},path:'clarify',phases,existing,host:machine()}
 if(existing){
   tool=overlay||grade||voice||input.source==='photo'||d.objective==='image'?'write':'av_edit'
   path=grade&&!effect?'grade':overlay?'overlay':voice?'sync-sound':conversion?'convert':'edit'
   phases.push(t('Importa la sorgente autorizzata con asset. Verifica durata, tagli, colore e suono. Conserva l’originale.',
    'Import the authorized source with asset. Check duration, edits, colour and sound. Keep the original.'))
   if(overlay&&!effect&&!grade)phases.push(t('Componi con pictures e over. Verifica opacità, maschere e ordine dei livelli.','Compose with pictures and over. Verify opacity, masks and layer order.'))
   if(d.objective==='image'&&(yes('film')||input.source==='video'))phases.push(t('Seleziona il tempo della clip con watch, poi esporta il fotogramma con render as frame.','Pick the clip time with watch, then use render as frame.'))
   else if(tool==='write'&&!overlay&&!grade&&!voice)phases.push(t('Usa pictures con la foto come livello di partenza.','Use pictures with the photograph as the source layer.'))
   if(tool==='av_edit')phases.push(t('Controlla start e frames con av_edit in mode plan e prova gli stacchi con range. Il mix è separato.',
    'Check start and frames using av_edit in plan mode, then inspect cuts with range. Mix separately.'))
   if(grade)phases.push(t('Usa pictures e look sulla clip per light, contrast e colour. Confronta neri e alte luci.',
    'Use pictures and clip look for light, contrast and colour. Compare shadows and highlights.'))
   if(effect)phases.push(t('Consulta particle_catalog. Usa il girato come background.picture, limita gli effetti agli intervalli necessari. Verifica maschere, profondità e tracking separatamente.',
    'Check particle_catalog. Use the source as background.picture and restrict effects to affected intervals. Verify masks, depth and tracking separately.'))
   if(voice)phases.push(t('Per il parlato usa film con clean e sound sulla clip. Con effetti o colore prepara il passaggio visivo separatamente e verifica il sincronismo.',
    'For dialogue use film with clean and sound on the clip. When grading or adding effects, separate the visual pass and check sync.'))
 }else{
   if(d.constraints.audio)phases.push(t('Parti da audio autorizzato. Verifica la mappa AV sulla stessa revisione. Per Studio esporta il film muto e sincronizza il mix con av_edit. Per le nuvole usa particle_video con i segnali del progetto.',
     'Use authorized audio. Verify the AV map against this revision. For Studio export a silent film and sync the mix with av_edit. Use particle_video and project signals for clouds.'))
   if(jewelry)phases.push(t('Studia il profilo nel primo piano. Per ripetizioni o dissolvenze campiona la curva in punti RVP. Verifica continuità del bordo e riflessi. Per rifrazione scegli solid_studio.',
    'Study the closest silhouette. For repeats or dissolves sample the curve into RVP points. Check edge continuity and reflections. For refraction use solid_studio.'))
   if(gesture)phases.push(t('Misura le parti e i vincoli. Collega gli eventi ai punti di contatto con fingering, performance, grasp e rig. Controlla prima, durante e dopo ogni attacco.',
    'Measure parts and constraints. Map events to contact using fingering, performance, grasp and rig. Inspect before, at and after each attack.'))
   if(human)phases.push(t('Servono anatomia, pose e riferimenti per il viso. Verifica ogni contatto. Un rig articolato da solo non genera recitazione fotorealistica.',
    'Supply anatomy, poses and facial references. Verify contacts. A joint rig alone cannot produce photoreal acting.'))
   if((crowd||yes('product'))&&tool==='vision_studio')phases.push(d.reuse.enabled?t('Prova un elemento, poi usa pattern o imports. Misura il dettaglio necessario per distanza con lod. Controlla la posa più densa.',
    'Test one part, then use pattern or imports. Inspect distance detail with lod. Check the densest pose.'):t('Costruisci da zero rispettando il vincolo di riuso.','Build from scratch as requested.'))
   if(crowd&&tool==='particle_video')phases.push(t('Crea gruppi RVP e varia istante, scala e moto. Controlla la densità proiettata nelle pose affollate.','Use RVP groups with phase, scale and motion offsets. Check projected density on crowded frames.'))
   if(d.scientific||test(/\b(?:nuclear\w*|centrale|edificio|casa|building|house|plant)\b/))phases.push(t('Uso visivo. I risultati non convalidano calcoli, impianti o progetti costruttivi.',
    'Visual use only. Results do not validate calculations, plants or construction designs.'))
 }
 const guide=({write:effect||grade||!voice?'marks':'film',av_edit:'av-edit',particles:'particles',particle_video:'particles',solid_studio:'solids'})[tool]??'studio11'
 return {route:{tool,guide},path,phases,existing,host:machine()}
}
