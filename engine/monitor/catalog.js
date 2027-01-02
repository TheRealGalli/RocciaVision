// One explicitly selected project. Read JSON metadata only, never load media,
// start a renderer or call project.remember (which would create a version).
import fs from 'node:fs'
import path from 'node:path'
import {cameraCatalog,particleCamera} from '../particle-camera.js'
const moves=Object.keys(cameraCatalog).map(name=>[name,particleCamera(name)])
import {fromPlan} from './sequence.js'

const nameOk=s=>typeof s==='string'&&/^[A-Za-z0-9][\w-]{0,60}$/.test(s)
const audio=s=>typeof s==='string'&&s.length<=128&&/^assets\/[\w-]+\.(wav|mp3|m4a|flac)$/i.test(s)
const mapFile=s=>typeof s==='string'&&s.length<=128&&/^assets\/[\w-]+(?:\.timing)?\.json$/.test(s)
const label=(s,fallback)=>typeof s==='string'&&s.trim()&&!/[\\/\x00-\x1f]/.test(s)?s.trim().slice(0,100):fallback
const number=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
const positive=n=>Number.isSafeInteger(n)&&n>0

function projectFiles(root){
 if(typeof root!=='string'||!root||!fs.lstatSync(path.resolve(root)).isDirectory())throw Error('Monitor: expected a project directory without symlinks')
 const base=fs.realpathSync(root)
 function stat(rel,dir=false){
  if(typeof rel!=='string'||/[\\:\x00-\x1f]/.test(rel))return
  const parts=rel.split('/')
  let file=base,st
  try{
   for(const [i,p] of parts.entries()){
    if(!p||p==='.'||p==='..')return
    file=path.join(file,p)
    st=fs.lstatSync(file)
    if(dir||i<parts.length-1){if(!st.isDirectory())return}
    else if(!st.isFile()||st.nlink!==1)return
   }
   return st
  }catch{}
 }
 function list(rel=''){
  try{return (!rel||stat(rel,true))?fs.readdirSync(path.join(base,rel)).sort():[]}catch{return []}
 }
 function json(rel){
  const st=stat(rel)
  if(!st||st.size>16*1024*1024)return
  let fd
  try{
   const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
   fd=fs.openSync(path.join(base,rel),O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
   const f=fs.fstatSync(fd)
   if(f.ino!==st.ino||f.dev!==st.dev||f.size!==st.size||!f.isFile())return
   return JSON.parse(fs.readFileSync(fd,'utf8'))
  }catch{}finally{if(fd!==undefined)fs.closeSync(fd)}
 }
 return {list,json,stat,file:rel=>stat(rel)?rel:undefined}
}

// Nominal shot boundaries match core/stage.actAt and film.frame. A dissolve
// may straddle a boundary. Round total duration once, never each shot.
function describe(name,d,files,available){
 const acts=Array.isArray(d?.acts),rows=acts?d.acts:d?.shots
 if(!Array.isArray(rows)||!rows.length||acts===Array.isArray(d.shots)||d.extends)return
 const fps=d.fps??30,w=d.size?.[0]??1080,h=d.size?.[1]??1350,step=acts?8:2
 if(!number(fps,acts?12:1,60)||!number(w,acts?256:64,acts?2160:4096)||
   !number(h,acts?256:64,acts?2160:4096))return
 const size=[step*Math.round(w/step),2*Math.round(h/2)]
 if(acts&&size[0]*size[1]>3700000)return
 const mu=d.music||{},start=mu.start??0
 const timing=typeof mu.timing==='string'?(mapFile(mu.timing)?files.json(mu.timing):null):mu.timing??{}
 const bpm=mu.bpm??timing?.bpm??120,per=mu.beatsPerBar??timing?.beatsPerBar??4
 function sec(v){
  if(Number.isFinite(v))return v
  if(!v||typeof v!=='object'||!timing||!number(bpm,1,1000)||!number(per,1,100))return NaN
  const {bar=0,beat=0}=v
  if(!Number.isFinite(bar)||!Number.isFinite(beat))return NaN
  let offset=mu.offset??timing.offset??0
  if(acts&&v.section!==undefined){
   if(!positive(v.time??1)||typeof v.section!=='string')return NaN
   const section=Array.isArray(timing.sections)&&timing.sections.filter(s=>s?.name===v.section)[(v.time??1)-1]
   offset=v.end?section?.to:section?.from
  }else if(v.bar===undefined&&v.beat===undefined)return NaN
  if(!Number.isFinite(offset)||!Number.isFinite(start))return NaN
  return offset-(acts?start:0)+(bar*per+beat)*(60/bpm)
 }
 const seconds=timing?.seconds??timing?.duration
 const last=rows.at(-1)?.from
 // The stage defaults to 30 s only when a requested timing map was resolved.
 const videoEnd=timing&&Number.isFinite(start)?(Number.isFinite(seconds)&&seconds>start?seconds-start:30):NaN
 const fallback=acts?videoEnd:sec(last===undefined&&rows.length===1?0:last)+4
 const end=sec(d.duration??fallback)
 const frames=number(end,acts?1:.1,900)?Math.round(end*fps):null
 const work={name,kind:acts?'video':'film',source:name+'.json',fps,size,frames,version:null}
 const folder='versions/'+name
 const latest=files.list(folder).filter(n=>/^\d{3,8}\.json$/.test(n)).sort((a,b)=>parseInt(b)-parseInt(a))[0]
 if(latest&&JSON.stringify(files.json(folder+'/'+latest))===JSON.stringify(d))work.version=parseInt(latest)
 if(mu.file||mu.timing){
  const m={start:number(start,0,36000)?start:0}
  if(audio(mu.file)&&files.file(mu.file))m.file=mu.file
  if(audio(mu.voice)&&files.file(mu.voice))m.voice=mu.voice
  if(mapFile(mu.timing)&&files.file(mu.timing))m.timing=mu.timing
  if(m.timing&&nameOk(timing?.source?.version))m.version=timing.source.version
  if(m.file||m.timing)work.music=m
  if(mu.file&&!m.file||typeof mu.timing==='string'&&!m.timing||mu.voice&&!m.voice)work.missingMusic=true
 }
 if(frames&&rows.length<=128){
  const at=rows.map((row,i)=>i?Math.ceil((sec(row?.from)-1e-6)*fps):0)
  at.push(frames)
  if(rows.every((row,i)=>row&&typeof row==='object'&&at[i+1]>at[i])){
   work.segments=rows.map((row,i)=>{
    const segment={first:at[i],frames:at[i+1]-at[i],
     label:label(row.name??row.label??row.title??row.note,'Scena '+(i+1))}
    if(acts){
     const layers=Array.isArray(row.world)?row.world:[{name:row.world,set:row.set}]
     const model=layers.find(l=>l?.name==='model'&&available.has(l.set?.scene))
     if(model){
      segment.model=model.set.scene
      const preset=moves.find(([,fields])=>Object.keys(fields).every(k=>row.camera?.[k]===fields[k]))
      if(preset)segment.camera=preset[0]
     }
    }
    return segment
   })
  }
 }
 return work
}

export function catalog(root){
 const files=projectFiles(root),works=[],models=[],edits=[],songs=[]
 const {list,json,file,stat}=files
 for(const entry of list('assets')){
  const rel='assets/'+entry
  if(!entry.startsWith('.')&&/\.rvp$/i.test(entry)){
   const st=stat(rel)
   if(st)models.push({file:rel,bytes:st.size})
  }
  if(!mapFile(rel)||!rel.endsWith('.timing.json'))continue
  const data=json(rel)
  if(data?.schema!=='roccia.timing/1')continue
  const {sound,version}=data.source??{}
  if(sound&&(!audio(sound)||!file(sound)))continue
  songs.push({title:label(data.title,entry.slice(0,-12)),timing:rel,
   ...(sound?{file:sound}:{}),...(nameOk(version)?{version}:{}),
   ...(number(data.bpm,1,1000)?{bpm:data.bpm}:{}),...(number(data.seconds,0,36000)?{seconds:data.seconds}:{})})
 }
 const available=new Set(models.map(m=>m.file))
 const names=new Set(list().filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)))
 for(const folder of list('out'))if(folder.endsWith('-studio'))names.add(folder.slice(0,-7))
 for(const name of [...names].sort()){
  if(!nameOk(name))continue
  const dir='out/'+name+'-studio/'
  if(file(dir+'archiviata'))continue
  const report=json(dir+'risultato.json')
  let work
  try{work=describe(name,json(name+'.json'),files,available)}catch{/* An invalid source must not hide other works. */}
  if(!work&&report?.name===name&&positive(report.frames)&&number(report.fps,1,60)&&
   Array.isArray(report.size)&&report.size.length===2&&report.size.every(positive)){
   const {frames,fps,size,kind}=report
   work={name,kind:['model','rig','vault','set'].includes(kind)?kind:'video',fps,size,frames,version:null}
  }
  if(!work)continue
  if(report?.name===name){
   work.studio=true
   if(work.frames===null&&report.fps===work.fps&&positive(report.frames)&&report.frames<=900*work.fps)
    work.frames=report.frames
  }
  for(const [key,rel] of Object.entries({recipe:dir+'ricetta.json',poster:dir+'locandina.jpg',sheet:dir+'tavola.jpg',video:'out/'+name+'.mp4'})){
   if(file(rel))work[key]=rel
  }
  works.push(work)
 }
 for(const name of list('out/av-edit')){
  if(!nameOk(name))continue
  const dir='out/av-edit/'+name+'/',manifest=dir+'timeline.json'
  if(file(dir+'archiviata'))continue
  const plan=json(manifest)
  if(plan?.schema!=='roccia.av-edit/1'||plan.name!==name)continue
  try{fromPlan(plan.recipe,plan)}catch{continue}
  const {fps,size,totalFrames:frames}=plan
  const edit={name,file:manifest,fps,size,frames}
  const video=file(dir+'visione.mp4')||file(dir+'edit.mp4'),poster=file(dir+'copertina.jpg')
  if(video)edit.video=video
  if(poster)edit.poster=poster
  edits.push(edit)
 }
 return {works,models,edits,songs}
}
