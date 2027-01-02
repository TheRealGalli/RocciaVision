import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {startSolidJob} from '../project.js'
import {withHeavyJob} from '../heavy.js'
import {filmFrames} from './frame-count.js'
import {normalizeScene} from './schema.js'
import {checkCameraSamples} from './camera-check.js'
import {inspectScene} from './contacts.js'
import {applyEdit,editImpact} from './edit.js'
import {openStore} from './storage.js'
import {catalogExtensions,expandExtension,saveTemplate} from './extensions.js'
import {validatePhoto} from './photo.js'
import {render} from './render.js'
import {archiveLabel,labelMedia} from './archive.js'

const check=(condition,message)=>{if(!condition)throw Error('solid_studio: '+message)}
function range(v,lo,hi,label,integer=false){
  check(Number.isFinite(v)&&v>=lo&&v<=hi&&(!integer||Number.isInteger(v)),label+' must be '+(integer?'an integer ':'')+lo+'..'+hi)
  return v
}
const source='scene build example extension params edit layer'
const renderFields='backend grade temporal shutter'
const fields={
  inventory:'',library:'action extension',soundtrack:'exportNumber audio startSeconds',
  preflight:source+' seconds temporal shutter backend cacheMiB',
  detail:source+' seconds backend region testSamples testSeed temporal shutter testSeconds testTemporal',
  compare:'seconds backend grade against cameraMode',
  validate:source+' seconds temporal shutter',inspect:source+' steps occlusion sweep',preview:source+' seconds '+renderFields,
  save:source,list:'',read:'',receipt:'exportNumber',extensions:'extension compact',template:'template',label:'file label',model:'seconds points label',
  photo:'seconds label '+renderFields,film:'cacheMiB label '+renderFields
}
const digest=scene=>createHash('sha256').update(JSON.stringify(scene)).digest('hex')
const exportsToDisk=['photo','film','model']
function validateArgs(a){
  check(a&&typeof a.op==='string'&&Object.hasOwn(fields,a.op),'unknown operation')
  for(const key of ['project','name'])if(a[key]!==undefined)
    check(typeof a[key]==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(a[key]),'invalid '+key)
  if(['library','inventory'].includes(a.op))check(a.name===undefined&&a.revision===undefined,'project-level operation')
  if(a.op==='soundtrack')check(a.revision===undefined,'soundtrack needs exportNumber, not revision')
  if(a.layer!==undefined)check(a.project&&a.edit===undefined&&a.layer&&typeof a.layer==='object'&&!Array.isArray(a.layer),'layer requires project and a scene source other than edit')
  if(a.op==='label')check(a.name===undefined&&a.revision===undefined,'label accepts project, file and label')
  if(a.occlusion!==undefined)check(typeof a.occlusion==='boolean','occlusion must be boolean')
  const allowed=new Set(('op project name revision '+fields[a.op]).split(' '))
  for(const key of Object.keys(a))check(allowed.has(key),'unexpected field '+key+' for '+a.op)
  const count=['scene','example','extension','build','edit'].filter(k=>a[k]!==undefined).length
  check(count<=1,'choose one scene, build, example, extension or edit')
  check(!count||a.revision===undefined,'cannot mix a new source with a revision')
  if(a.layer!==undefined)check(count===1,'layer needs a new scene source')
  if(a.op==='validate' && a.seconds!==undefined)check(a.edit!==undefined,'validate seconds requires edit')
  check(a.params===undefined||a.extension!==undefined,'params require extension')
  if(a.op==='save')check(count===1,'save requires scene, build, example, extension or edit')
  if(a.revision!==undefined){
    check(!['save','list','extensions','receipt'].includes(a.op),'unexpected revision')
    range(a.revision,1,999999,'revision',true)
  }
}
function settings(scene,a){
  const {op,name,revision,backend='auto',temporal=1,shutter=.5,cacheMiB=256,seconds=0,points=30000}=a
  const [w,h]=scene.size
  check(['auto','cpu','gpu'].includes(backend),'backend must be auto, cpu or gpu')
  if(op==='film')check(w%2===0&&h%2===0,'film needs even dimensions')
  if(op==='model')range(points,Math.max(100,scene.objects.length),1000000,'points',true)
  range(seconds,0,scene.duration,'seconds')
  range(temporal,1,8,'temporal',true)
  range(shutter,0,1,'shutter')
  range(cacheMiB,0,1024,'cacheMiB',true)
  const grade=validatePhoto(a.grade)
  const label=a.label===undefined?undefined:archiveLabel(a.label)
  return {op,name,revision,backend,grade,seconds,points,temporal,shutter,cacheMiB,...(label?{label}:{})}
}
async function publish(scene,options,store){
  const result=await render(scene,options,store)
  if(options.label){
    try{result.label=labelMedia(store.dir,result.file,options.label,{newExport:true}).label}
    catch{
      result.warnings=[...(result.warnings??[]),'Export complete. Archive title not saved. Check studio-archive.json and retry with op label.']
    }
  }
  const {name,op,grade,seconds,points,temporal,shutter,revision}=options
  const renderSettings=op==='model'?{points,seconds}:{grade,temporal,shutter,...(op==='photo'?{seconds}:{})}
  try{
    result.receipt=await store.receipt({op,name,revision,sceneSha256:digest(scene),renderSettings,result})
  }catch{
    result.warnings=[...(result.warnings??[]),'Export complete. Receipt could not be saved']
  }
  return result
}
export async function runSolidJob(project,name,options){
  const store=openStore(project,name)
  const scene=normalizeScene(await store.load(options.revision))
  if(options.sceneSha256)check(digest(scene)===options.sceneSha256,'saved scene changed while waiting')
  return publish(scene,{...settings(scene,{...options,name}),signal:options.signal,onProgress:options.onProgress},store)
}
export async function solid(a,{background=false,signal}={}){
  validateArgs(a)
  const {op,project,name}=a
  if(op==='inventory')return (await import('./inventory.js')).inventory(project)
  if(op==='library')return (await import('./library.js')).library({action:a.action,project,extension:a.extension})
  if(op==='soundtrack')return (await import('./soundtrack.js')).soundtrack({project,name,exportNumber:a.exportNumber,audio:a.audio,startSeconds:a.startSeconds},{signal})
  if(op==='label')return labelMedia(openStore(project,'catalog').dir,a.file,a.label)
  if(op==='extensions')return catalogExtensions(openStore(project,'catalog').dir,a)
  if(op==='receipt')return openStore(project,name).exportRecord(a.exportNumber)
  if(op==='list')return name===undefined?openStore(project,'catalog').catalog():openStore(project,name).list()
  let scene,revision=a.revision,store,idMap,buildWarnings,change,av
  if(a.edit!==undefined){
    store=openStore(project,name)
    change=await applyEdit(store,a.edit)
    scene=change.scene
  }else if(a.build!==undefined){
    const {build}=await import('./build.js')
    let spec=a.build
    if(spec?.sync?.local!==undefined){
      const {local,...sync}=spec.sync
      check(local===true && !Object.hasOwn(sync,'score') && !Object.hasOwn(sync,'timing'),
        'use sync.local:true instead of inline score and timing')
      const {verification,version}=sync
      const {score,timing,timingSha256}=openStore(project,'catalog').syncFiles(verification,version)
      spec={...spec,sync:{...sync,score,timing}}
      av={name:verification.name,revision:verification.revision,version,sha256:verification.sha256,timingSha256}
    }
    ;({scene,idMap,warnings:buildWarnings}=await build(spec))
  }else if(a.example!==undefined){
    check(a.example==='orbit','example must be orbit')
    scene=normalizeScene(JSON.parse(fs.readFileSync(new URL('../../examples/solid-orbit.json',import.meta.url))))
  }else if(a.scene!==undefined)scene=normalizeScene(a.scene)
  else if(a.extension!==undefined)scene=expandExtension(openStore(project,'catalog').dir,a.extension,a.params)
  else {
    store=openStore(project,name)
    if(revision===undefined)revision=(await store.list())[0]?.revision
    check(revision!==undefined,'no saved scene. Use save first')
    scene=normalizeScene(await store.load(revision))
  }
  const notes=change?{basedOn:change.basedOn,unchanged:change.unchanged}:buildWarnings?.length?{warnings:buildWarnings}:{}
  if(av)notes.av=av
  if(a.layer!==undefined){
    const {particleLayer}=await import('./particle-layer.js')
    const result=await particleLayer(project,scene,a.layer)
    scene=normalizeScene(result.scene)
    notes.layer=result.report
  }
  if(op==='preflight'){
    const {preflight}=await import('./preflight.js')
    const options=settings(scene,{...a,revision})
    if(project)options.projectDir=openStore(project,'catalog').dir
    const report=await preflight(scene,{...options,signal})
    if(revision!==undefined){
      const {backend,temporal,shutter,seconds}=options
      const common={project,name,revision,backend,temporal,shutter}
      report.next={}
      if(!report.photo.blockers.length)report.next.photo={op:'photo',...common,seconds}
      if(!report.film.blockers.length)report.next.film={op:'film',...common,cacheMiB:report.film.cache.suggestedMiB}
    }
    return {...report,...notes,revision}
  }
  if(op==='save'&&change?.unchanged)return {revision:change.basedOn,...notes}
  if(op==='save')return {...await (store??openStore(project,name)).save(scene),...(idMap?{idMap}:{}),...notes}
  if(op==='read')return {revision,scene}
  if(op==='template')return {revision,name,...saveTemplate(store,scene,a.template)}
  if(op==='inspect')return {...inspectScene(scene,{steps:a.steps,occlusion:a.occlusion,sweep:a.sweep}),...notes}
  const [w,h]=scene.size
  if(op==='validate')return {schema:scene.schema,cameraSamples:checkCameraSamples(scene,{...a,signal}),...notes,...(idMap?{idMap}:{}),revision,size:scene.size,objects:scene.objects.length,
    fps:scene.fps,frames:filmFrames(scene),samples:scene.samples,tracks:scene.tracks.length,
    evenForFilm:w%2===0&&h%2===0,...(change?{impact:editImpact(change,a)}:{})}
  const options=settings(scene,{...a,revision})
  if(op==='detail'){
    const {detail}=await import('./detail.js')
    const result=await detail(scene,{...options,signal,region:a.region,testSamples:a.testSamples,testSeed:a.testSeed,
      testSeconds:a.testSeconds,testTemporal:a.testTemporal})
    return {...result,...notes}
  }
  if(op==='compare'){
    const {compare}=await import('./comparison.js')
    return compare(scene,{...options,signal,project,against:a.against,cameraMode:a.cameraMode},previewSize)
  }
  if(op==='preview'){
    const size=previewSize(scene.size)
    const small={...scene,size,samples:Math.min(2,scene.samples)}
    const preview=await render(small,{...options,signal,temporal:Math.min(options.temporal,2)})
    if(notes.warnings)preview.warnings=[...(preview.warnings??[]),...notes.warnings]
    if(av)preview.av=av
    if(notes.layer)preview.layer=notes.layer
    return change?{...preview,...notes}:preview
  }
  check(exportsToDisk.includes(op),'not an export')
  if(background)return startSolidJob(project,name,{...options,sceneSha256:digest(scene)})
  return withHeavyJob('solids '+project,()=>publish(scene,{...options,signal},store),{signal})
}

function previewSize([w,h]){
  const scale=Math.min(1,384/Math.max(w,h))
  let size=[w,h].map(v=>Math.max(1,Math.round(v*scale)))
  // Keep normal previews at full resolution. For very thin images rounding
  // 1.5 pixels up to 2 can change the camera's horizontal field by a third.
  const a=size[0]*h,b=size[1]*w
  if(Math.abs(a-b)>.01*Math.min(a,b)){
    const short=Math.min(w,h),long=Math.max(w,h)
    const across=Math.max(1,Math.floor(short*scale))
    const along=Math.min(384,Math.round(across*long/short))
    size=w<h?[across,along]:[along,across]
  }
  return size
}
