import {checkStorage} from './rvp-codec.js'
// One editable take, with one clock for the geometry, score and edit.
// Never overwrite a take, even across different MCP clients.
import fs from 'node:fs'
import path from 'node:path'
import {vault} from './vault.js'
import {particleCatalog,inspectPack} from './particles.js'
import {writeParticleVideo} from '../mcp/particles.js'
import {inspectQuality} from '../mcp/quality.js'
import {proof} from './bozza.js'
import {publishExclusive} from './particle-pack.js'
import {inside} from './scenefile.js'
import {inspectDelivery} from './delivery.js'
import {visionDir} from './shared.js'

const num={type:'number'},str={type:'string'},obj={type:'object'}
export const takeSchema={type:'object',additionalProperties:false,required:['name'],properties:{
 name:{...str,description:'New take ID, 1..36 letters, numbers, - or _'},
 kind:{...str,enum:['vault','rig','set','model']},mode:{...str,enum:['plan','proof','render']},
 recipe:{...obj,description:'Optional generator arguments for vault, motion_rig or scene_set. Model takes require file.'},
 file:{...str,description:'Project RVP for kind model'},forms:obj,
 duration:num,fps:num,count:num,size:{type:'array',minItems:2,maxItems:2,items:num},
 music:{...obj,properties:{timing:str,file:str,start:num,version:str},required:['timing','version'],additionalProperties:false},
 cue:{...str,description:'Opening on a named section in range, or auto for strongest kick after a rest'},
 shot:{...obj,description:'Override shot controls camera, motion, set, light, marks, bindings, curves or environment.'},
 score:{type:'boolean',description:'Save new AV timeline with versioned musical input, default true when music is set.'},
 maxFrames:num
}}
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const safe=(ok,msg)=>{if(!ok)throw Error('Studio • '+msg)}
function only(o,allowed){
 safe(o&&typeof o==='object'&&!Array.isArray(o),'atteso oggetto')
 for(const k of Object.keys(o))safe(allowed.includes(k),'campo sconosciuto '+k)
}
function clock(root,o,duration,fps){
 const {music,cue='auto'}=o
 if(!music){
  safe(cue==='auto'&&!o.score,'serve una partitura per questo segnale')
  return {at:duration*.5,frame:Math.round(duration*.5*fps),source:'metà scena'}
 }
 only(music,['timing','file','start','version'])
 const {timing,file,start=0,version}=music
 safe(typeof timing==='string'&&/^assets\/[\w.-]+\.json$/.test(timing),'scegli un timing in assets')
 safe(typeof version==='string'&&version.length>0&&Number.isFinite(start)&&start>=0,'verifica versione e inizio')
 if(o.score!==false)safe(/^v[1-9]\d*$/.test(version),'la partitura richiede una versione vN')
 const src=inside(root,timing)
 safe(fs.statSync(src).size<=16e6,'partitura troppo grande')
 const t=json(src)
 safe(t.schema==='roccia.timing/1'&&t.source?.version===version,'versione della partitura diversa dal mix selezionato')
 if(file){
  safe(/^assets\/[\w .-]+\.(wav|flac|mp3|m4a|aac|ogg|aiff?)$/i.test(file)&&fs.statSync(inside(root,file)).isFile(),'audio non trovato')
  if(t.source.sound)safe(file===t.source.sound,'il file non corrisponde alla sorgente della partitura')
 }
 safe(Number.isFinite(t.seconds)&&start+duration<=t.seconds+1e-8,'il brano termina prima del video')
 let at,source
 if(cue==='auto'){
  let best=-1,previous=start
  for(const entry of t.hits?.kick||[]){
   const time=Array.isArray(entry)?entry[0]:entry
   if(time<start)continue
   const x=(time-start)/duration,weight=(time-previous)*(1-Math.abs(x-.5))
   if(x>.16&&x<.84&&weight>best){at=time-start;best=weight}
   previous=time
  }
  source=at===undefined?'metà scena':'rientro della cassa'
  at??=duration*.5
 }else{
  const section=t.sections?.find(s=>s.name===cue&&s.from>start&&s.from<start+duration)
  safe(section,'sezione assente nel tratto scelto')
  at=section.from-start
  source=cue
 }
 const frame=Math.round(at*fps)
 safe(frame>0&&frame<Math.round(duration*fps),'scegli un accento interno alla scena')
 return {at,frame,source,bpm:t.bpm,offset:start,version,inputs:Object.keys(t.hits||{}),music:{start,timing,...(file?{file}:{})}}
}
function direct(kind,base,clock,duration,shot={},framing){
 only(shot,['camera','motion','environment','ambient','share','layers','light','marks','mark','set','bindings','curves','name','effect','material','colors','background'])
 const pct=clock.at/duration,open=pct+.32*(1-pct)
 const D=(key,keys)=>({target:'camera.'+key,easing:'pchip',keys})
 const iris=kind==='vault'
 const authored=shot.camera||shot.motion
 const curves=iris?[{target:'set.morph',keys:[[0,0],[pct*.75,.04],[pct,.1],[open,1],[1,1]]},
  ...(!authored?[
    D('turn',[[0,-42],[pct,-7],[open,3],[1,0]]),
    D('distance',[[0,1950],[pct*.7,1530],[pct,1660],[open,1400],[1,310]]),
    D('lens',[[0,1360],[pct,1300],[open,990],[1,720]]),
    D('tilt',[[0,13],[pct,-7],[open,0],[1,-3]]),
    D('y',[[0,0],[open,-50],[1,-45]])]:[])]:[]
 const custom=new Set((shot.curves||[]).map(k=>k.target))
 return {...base,...(kind==='rig'&&!authored?{camera:'locked',motion:framing}:kind==='rig'&&!shot.camera?{camera:'locked'}:{}),...(iris?{camera:'locked',environment:'fog',ambient:{density:.46,y:-330},share:.14}:{}),...shot,
  set:{...base.set,...shot.set},
  light:{exposure:1.05,glow:.21,whiteGlow:.025,tone:.88,...base.light,...shot.light},
  curves:[...[...(base.curves||[]).filter(c=>!authored||!c.target.startsWith('camera.')),...curves].filter(c=>!custom.has(c.target)),...shot.curves||[]],
  bindings:shot.bindings??base.bindings??(clock.music?[{target:'light.exposure',signal:'kick',amp:.28}]:[])}
}
export function plan(root,o){
 only(o,Object.keys(takeSchema.properties))
 const {name,kind='vault',mode='proof',size=[576,720],duration=6,fps=24,count=65536,maxFrames=3600}=o
 safe(typeof name==='string'&&/^[a-zA-Z0-9][\w-]{0,35}$/.test(name),'nome breve senza spazi')
 safe(['vault','rig','set','model'].includes(kind)&&['proof','render','plan'].includes(mode),'verifica tipo e modalità')
 safe(Array.isArray(size)&&size.length===2&&size.every(v=>Number.isSafeInteger(v)&&v>=256&&v<=2160)&&size[0]%8===0&&size[1]%2===0&&size[0]*size[1]<=3.7e6,'dimensioni 256..2160, larghezza multipla di 8, altezza pari')
 safe(Number.isInteger(fps)&&fps>=12&&fps<=60&&Number.isFinite(duration)&&duration>=1&&duration<=900,'verifica fps e durata')
 safe(Number.isInteger(count)&&count>=1024&&count<=1000000,'da 1024 a 1000000 particelle')
 if(kind==='rig')safe(count<=262144,'rig fino a 262144 punti')
 if(kind==='set')safe(count<=524288&&Math.max(...size)<=1280&&Math.round(duration*fps)<=900,'set fino a 524288 punti, lato 1280 e 900 frame')
 const frames=Math.round(duration*fps)
 safe(Number.isSafeInteger(maxFrames)&&frames<=maxFrames,'budget di fotogrammi superato')
 if(o.shot?.camera)safe(Object.hasOwn(particleCatalog(path.dirname(root),{kind:'camera'}).camera,o.shot.camera),'camera sconosciuta')
 const clockData=clock(root,o,duration,fps)
 if(o.recipe)only(o.recipe,kind==='vault'?['bays','power','accent','storage']:Object.keys(o.recipe))
 if(o.recipe?.storage!==undefined)checkStorage(o.recipe.storage)
 if(kind==='model'){
  safe(!o.recipe&&typeof o.file==='string'&&/^assets\/[\w.-]+\.rvp$/i.test(o.file),'scegli un file RVP per model')
  safe(inspectPack(root,o.file).count>=count,'riduci count al numero di particelle disponibili')
 }else safe(!o.file,'file si usa solo con model')
 const bytes=count*48*(kind==='vault'?2:1)
 return {name,kind,mode,size,duration,fps,count,frames,clock:clockData,geometryBytes:bytes,framePixels:size[0]*size[1],local:true}
}
export async function buildTake(home,root,o,spec,assetRoot=root){
  const {name,kind,size,duration,fps,count,clock:beat}=spec
  const recipe=type=>o.recipe??json(path.join(visionDir(),'examples',type+'.json'))
  let built
  if(kind==='vault')built=await vault(home,root,{...o.recipe,name,count})
  else if(kind==='rig')built=await (await import('./motion-rig.js')).motionRig(root,{...recipe('motion-rig'),name,count},{size})
  else if(kind==='set'){
   const cfg=structuredClone(recipe('scene-set')),last=(cfg.frames??spec.frames)-1
   const frame=v=>Math.round(v*(spec.frames-1)/Math.max(1,last))
   if(cfg.camera)cfg.camera.forEach(k=>k.frame=frame(k.frame))
   if(cfg.controls)cfg.controls.frames=[...new Set(cfg.controls.frames.map(frame))]
   built=await (await import('./scene-set.js')).sceneSet(root,{...cfg,name,count,fps,frames:spec.frames,width:size[0],height:size[1]},{assetRoot})
  }
  else built={file:o.file,shot:{source:o.file,count,camera:'orbit',effect:'resonance'}}
  const pack=inspectPack(root,built.file,{limit:8})
  const camera=particleCatalog(home,{kind:'camera'})
  const shot=direct(kind,built.shot,beat,duration,o.shot,built.diagnostics?.framing)
  if(shot.camera)safe(Object.hasOwn(camera.camera,shot.camera),'camera sconosciuta')
  const video={size,duration,fps,marks:{cell:[4,6]},hold:0,...(beat.music?{music:beat.music}:{})}
  return {built,pack,shot,video}
}
export async function studioTake(P,project,o,progress=()=>{}){
 const root=P.inside(project,'.'),spec=plan(root,o)
 if(spec.mode==='plan')return spec
 const {name,kind,mode,size,duration,fps,count,clock:beat}=spec
 const data=fs.statfsSync(root)
 const minimum=spec.geometryBytes+(mode==='render'?Math.ceil(spec.framePixels*spec.frames*.18):0)+128e6
 safe(data.bavail*data.bsize>minimum,'spazio su disco insufficiente per questa presa')
 for(const d of ['assets','out','versions']){
  const dir=inside(root,d)
  safe(fs.lstatSync(dir).isDirectory(),d+' deve essere una cartella locale')
 }
 const folder=inside(root,'out/'+name+'-studio')
 for(const f of [name+'.json','out/'+name+'.mp4','assets/'+name+'.rvp','av/'+name,'versions/'+name,'assets/'+name+'-seme.rvp','assets/'+name+'-volta.rvp'])
  safe(!fs.lstatSync(path.join(root,f),{throwIfNoEntry:false}),'nome già usato, scegli un’altra presa')
 safe(!fs.existsSync(folder),'presa esistente, cambia nome')
 fs.mkdirSync(folder)
 const put=(f,v)=>publishExclusive(path.join(folder,f),fd=>fs.writeFileSync(fd,Buffer.isBuffer(v)?v:JSON.stringify(v,null,2)))
 put('ricetta.json',o)
 try{
  progress('Geometria',.08)
  const {built,pack,shot,video}=await buildTake(P.HOME,root,o,spec)
  progress('Regia e partitura',.24)
  const args={name,project,video,direction:'manual',shots:[shot]}
  put('regia.json',args)
  const report=await writeParticleVideo(P,args)
  const study=o.forms??built.forms
  const quality=await inspectQuality(P,{project,name,direction:'manual',forms:study})
  put('qualita.json',{study,quality,report})
  const out={...spec,model:built.file,parts:pack.totalParts,work:name+'.json',folder:'out/'+name+'-studio',
   geometryBytes:report.modelBytes,quality:quality.status,warnings:[...report.warnings||[],...quality.issues.map(i=>i.message??String(i))],diagnostics:built.diagnostics}
  if(kind==='set')out.set={folder:built.folder,blend:built.blend,manifest:built.manifest,instances:built.instances,references:built.references,controls:built.controls}
  if(beat.music&&o.score!==false){
   const {avScore}=await import('./av-score.js')
   const state=await avScore(root,{name,action:'init',actor:'studio',role:'director',expectedRevision:0,
    timing:beat.music.timing,version:beat.version,start:beat.offset,duration,fps,
    clips:[{id:name,from:0,to:duration,artifact:name+'.json'}],
    events:[{id:name==='apertura'?'accento':'apertura',at:beat.at,label:beat.source}]})
   out.revision=state.revision
  }
  progress('Provino GPU',.33)
  const times=[0,beat.at*.65,beat.at,beat.at+(duration-beat.at)*.23,beat.at+(duration-beat.at)*.55,duration-1/fps]
  const strip=await proof(P,{project,name,side:512,times,poster:mode==='render'?1:undefined})
  if(strip.poster){put('locandina.jpg',strip.poster);out.poster=out.folder+'/locandina.jpg'}
  put('tavola.jpg',strip.canvas.toBuffer('image/jpeg',92))
  out.sheet=out.folder+'/tavola.jpg'
  if(mode==='render'){
   progress('Render',.45)
   const result=await P.output(project,name,{as:'film',onProgress:t=>progress('Render',.45+.45*t)})
   out.video=result.files[0]
   if(result.instagram)out.instagram=result.instagram
   if(result.warning)out.warnings.push(result.warning)
   progress('Verifica MP4',.92)
   out.delivery=await inspectDelivery(inside(root,out.video),{size:[result.width,result.height],fps:result.fps,duration:result.seconds,audio:!!beat.music?.file})
  }
  put('risultato.json',out)
  progress('Completata',1)
  return out
 }catch(e){put('errore.json',{message:e.message});throw e}
}
