// Timeline compilation. Every edit decision has one integral, exclusive end.
import fs from 'node:fs'
import path from 'node:path'
import {openVideo} from './video.js'
import {openFilm} from './film.js'
import {cameraCatalog} from './particle-camera.js'
import {connectCameras,direct} from './av-edit-camera.js'
import {check,workName,local,json,dependencies,measure} from './av-edit-media.js'
import {avScore} from './av-score.js'
import {defaultCacheBytes,maxCacheBytes} from './av-edit-cache.js'
import {exportEdit} from './av-edit-render.js'

const text={type:'string',minLength:1},number={type:'number'},positive={type:'integer',minimum:1},time={type:'number',minimum:0}
const pair={type:'array',minItems:2,maxItems:2,items:{type:'integer',minimum:0}}
const fields=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const until=fields({event:text,hit:text,index:{type:'integer',minimum:0},section:text,time:positive,end:{type:'boolean'},bar:number,beat:number})
const shot=fields({
 work:text,clip:text,start:time,frames:positive,until,speed:{type:'number',minimum:0.125,maximum:8},
 fit:{type:'string',enum:['cover','contain']},camera:{type:'string',enum:[...Object.keys(cameraCatalog),'path','continue']},
 motion:{type:'object'},path:{type:'array',minItems:2,maxItems:8,items:{type:'object'}},
 bindings:{type:'array',maxItems:32,items:{type:'object'}}
})
export const avEditSchema=fields({
 name:text,review:{type:'boolean',description:'Render a viewing copy, poster, flash check and cut report'},mode:{type:'string',enum:['plan','render','remotion']},size:pair,
 cacheBytes:{type:'integer',minimum:0,maximum:maxCacheBytes,default:defaultCacheBytes,description:'Budget della cache video per progetto, 0 la disattiva'},
 fps:{type:'integer',minimum:12,maximum:60},range:pair,
 score:fields({name:text,revision:positive},['name','revision']),
 music:fields({file:text,timing:text,version:text,start:time,voice:text}),
 shots:{type:'array',minItems:1,maxItems:128,items:shot}
},['name','size','fps','shots'])

function keys(data,schema,label){
 check(data&&typeof data==='object'&&!Array.isArray(data),label+' richiede un oggetto')
 for(const k of Object.keys(data))check(Object.hasOwn(schema.properties,k),label+' · campo inatteso '+k)
}
const inRange=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
const integer=(x,a,b)=>Number.isInteger(x)&&inRange(x,a,b)
const timingOf=(root,m)=>typeof m?.timing==='string'?json(root,m.timing):m?.timing??{}

function eventTime(c,timing,music,score){
 keys(c,until,'until')
 const {time=1,beat=0,bar=0}=c
 check(integer(time,1,1e6)&&Number.isFinite(beat)&&Number.isFinite(bar),'until.time, bar o beat non valido')
 if(c.event!==undefined){
  const event=score?.events.find(e=>e.id===c.event)
  check(Object.keys(c).length===1&&event,'evento assente dalla revisione av_score')
  return event.songTime
 }
 if(c.hit!==undefined){
  check(Object.keys(c).every(k=>k==='hit'||k==='index')&&typeof c.hit==='string'&&integer(c.index??0,0,1e7),'until.hit ammette solo index')
  const h=Object.hasOwn(timing.hits??{},c.hit)?timing.hits[c.hit][c.index??0]:undefined
  const at=Array.isArray(h)?h[0]:h
  check(Number.isFinite(at),'attacco mancante '+c.hit+' index '+(c.index??0))
  return at
 }
 check(!('index' in c),'index richiede hit')
 let at=music.offset??timing.offset??0
 if(c.section!==undefined){
  check(typeof c.section==='string'&&(c.end===undefined||typeof c.end==='boolean'),'until.section o end non valido')
  const s=timing.sections?.filter(s=>s.name===c.section)[time-1]
  check(s,'sezione mancante '+c.section+' n. '+time)
  at=c.end?s.to:s.from
 }else check((c.bar!==undefined||c.beat!==undefined)&&!('time' in c||'end' in c),'until richiede hit, section, bar o beat')
 check(Number.isFinite(at),'tempo della sezione non valido')
 if(c.bar===undefined&&c.beat===undefined)return at
 const bpm=music.bpm??timing.bpm,per=music.beatsPerBar??timing.beatsPerBar??4
 check(inRange(bpm,1,1000)&&inRange(per,1,64),'bar e beat richiedono un BPM in music.timing')
 return at+(bar*per+beat)*60/bpm
}

export async function avEdit(root,o){
 check(typeof root==='string'&&path.isAbsolute(root)&&fs.lstatSync(root).isDirectory(),'serve una cartella progetto locale assoluta')
 root=fs.realpathSync(root)
 keys(o,avEditSchema,'ricetta')
 const {name,mode='plan',fps,size,shots:raw,cacheBytes=defaultCacheBytes}=o
 check(integer(cacheBytes,0,maxCacheBytes),'cacheBytes tra 0 e 64 GiB')
 check(o.review===undefined||typeof o.review==='boolean'&&(!o.review||mode==='render'),'review richiede mode render')
 check(workName(name)&&['plan','render','remotion'].includes(mode),'nome o modalità non validi')
 check(Array.isArray(size)&&size.length===2&&size.every(v=>integer(v,64,4096)&&!(v%2))&&size[0]*size[1]<=8_294_400,'size richiede due lati pari, 64..4096, massimo UHD')
 check(integer(fps,12,60),'fps intero da 12 a 60')
 check(Array.isArray(raw)&&integer(raw.length,1,128),'da 1 a 128 inquadrature')
 const works=new Map(),clips=new Map(),warnings=[],shots=[]
 for(const value of raw){
  keys(value,shot,'inquadratura')
  const s={...value},previous=shots.at(-1)
  if(s.camera==='continue'){
   check(previous?.work&&previous.camera,'continue richiede prima una camera 3D esplicita')
   if(!('work' in s))s.work=previous.work
   if(s.work===previous.work&&s.bindings===undefined)s.bindings=previous.bindings
  }
  shots.push(s)
  check(('work' in s)!==('clip' in s),'scegliere work o clip')
  if('work' in s){
   check(workName(s.work)&&s.fit===undefined&&s.speed===undefined,'work richiede un nome Vision, senza fit o speed')
   if('camera' in s)check(shot.properties.camera.enum.includes(s.camera),'camera non valida')
   check((!('motion' in s)||Boolean(s.camera))&&('path' in s)===(s.camera==='path'),'motion richiede camera, path richiede camera path')
   if(!works.has(s.work)){
    const d=json(root,s.work+'.json')
    check((Array.isArray(d?.acts)!==Array.isArray(d?.shots))&&!d.extends,'work richiede un video o film Vision. Comporre i modelli con particle_video')
    works.set(s.work,d)
   }
  }else{
   check(!['motion','camera','path','bindings'].some(k=>k in s),'per una camera 3D usare work')
   check(['cover','contain'].includes(s.fit??'cover')&&inRange(s.speed??1,.125,8),'clip richiede fit cover o contain, speed da 0.125 a 8')
   if(!clips.has(s.clip))clips.set(s.clip,await measure(local(root,s.clip),'video'))
  }
 }
 if(o.music!==undefined){
  keys(o.music,avEditSchema.properties.music,'music')
  check(['timing','file'].some(k=>o.music[k])&&['file','voice','timing','version'].every(k=>!(k in o.music)||typeof o.music[k]==='string'&&o.music[k].length),'attesi music.file o music.timing nel progetto')
 }
 let score
 if(o.score!==undefined){
  keys(o.score,avEditSchema.properties.score,'score')
  check(!o.music&&workName(o.score.name)&&integer(o.score.revision,1,1e8),'score richiede name e revision al posto di music')
  score=await avScore(root,{...o.score,action:'read'})
  check(score.clock.fps===fps,'fps diverso dalla partitura av_score')
  const verified=await avScore(root,{...o.score,action:'verify'})
  check(verified.ok&&verified.sha256===score.sha256,'av_score, revisione o file modificati. Verificare con av_score verify')
 }
 const linked=[...works.values()].map(d=>d.music).filter(Boolean)
 const music=score?.music??o.music??linked.find(m=>m.file)??linked.find(m=>m.timing)??{}
 const timing=timingOf(root,music),zero=music.start??0,version=score?.version??timing.source?.version
 check(inRange(zero,0,36000),'music.start non valido')
 check(music.version===undefined||music.version===version,'music.version diversa da timing.source.version')
 if(music.voice)local(root,music.voice)
 if(music.file&&timing.source?.sound)check(music.file===timing.source.sound,'music.file diverso dalla copia associata in timing.source.sound')
 const audio=music.file?await measure(local(root,music.file),'audio'):null
 if(!audio)warnings.push('Montaggio muto. Il suono delle clip è escluso.')
 const prepared=[],timeline=[]
 let cursor=0
 for(const [i,s] of shots.entries()){
  try{
   check(('frames' in s)!==('until' in s),'indicare frames o until')
   const from=cursor,event='until' in s?eventTime(s.until,timing,music,score):undefined
   const frames=event===undefined?s.frames:Math.round((event-zero)*fps)-from
   check(integer(frames,1,900*fps-from),'stacco fuori ordine o durata oltre 900 secondi')
   const to=cursor=from+frames
   timeline.push({from,to,frames,...(event===undefined?{}:{event,driftMs:+((zero+to/fps-event)*1000).toFixed(4)})})
  }catch(e){throw Error('shots['+i+'] · '+e.message)}
 }
 const tracks=connectCameras(shots,timeline)
 for(const [i,s] of shots.entries()){
  try{
   const item=timeline[i],{from,frames}=item,now=zero+from/fps
   const previous=timeline[i-1]
   const contiguous=s.camera==='continue'&&s.work===previous.work
   let start=s.start??(contiguous?previous.start+previous.frames/fps:0)
   if(s.work){
    const original=works.get(s.work),d={...original},mu=d.music??{}
    d.fps=fps;d.size=size
    if(mu.file){
     check(!music.file||music.file===mu.file,'work associato a un altro mix')
     const expected=(zero-(mu.start??0))+from/fps
     if(s.start===undefined)start=Math.max(0,expected)
     check(Math.abs(start-expected)<=1/48000,'work fuori sincrono con music.start, controllare start o ometterlo')
     const prior=timingOf(root,mu)
     check(version===undefined||prior.source?.version===undefined||prior.source.version===version,'versione della partitura del work diversa dal montaggio')
    }
    if(contiguous)check(Math.abs(start-previous.start-previous.frames/fps)<1/48000,'continue richiede continuità del tempo sorgente')
    check(inRange(start,0,900),'start del work non valido')
    if(d.acts&&(music.file||music.timing)){
     check(now-start>=-1e-8,'il work richiede musica prima del suo inizio')
     const {version:_v,gain:_g,fadeIn:_i,fadeOut:_o,hits:_h,...native}=music
     d.music={...mu,...native,start:contiguous?prepared[i-1].d.music.start:Math.max(0,now-start)}
    }
    if(d.shots&&music.file&&!mu.file)warnings.push('Film '+s.work+' conserva i segnali originali. Audio dal montaggio.')
    direct(d,s,start,frames,fps,tracks[i])
    const files=dependencies(root,d)
    const stage=d.acts?await openVideo(d,root,{plan:true}):await openFilm(d,root)
    check(stage.W===size[0]&&stage.H===size[1],'la larghezza per particle_video deve essere multipla di 8')
    check(start+(frames-1)/fps<stage.end-1e-9,'work troppo breve per il taglio')
    Object.assign(item,{work:s.work,start,...(s.camera?{camera:s.camera}:{}),worlds:stage.worlds})
    prepared.push({item,d,files})
   }else{
    const media=clips.get(s.clip),speed=s.speed??1
    check(inRange(start,0,media.seconds)&&start+(frames-1)*speed/fps<media.seconds-1e-9,'clip troppo breve per il taglio')
    Object.assign(item,{clip:s.clip,start,speed,fit:s.fit??'cover'})
    prepared.push({item,files:[s.clip],index:media.index})
   }
  }catch(e){throw Error('shots['+i+'] · '+e.message)}
 }
 const range=o.range??[0,cursor]
 check(Array.isArray(range)&&range.length===2&&integer(range[0],0,cursor-1)&&integer(range[1],range[0]+1,cursor),'range richiede [primo, fine esclusa] sulla timeline')
 if(score)check(cursor<=score.clock.frames,'stacco oltre la durata av_score')
 if(audio)check(zero+cursor/fps<=audio.seconds+1/48000,'audio troppo breve per la timeline')
 const frames=range[1]-range[0]
 const result={mode,name,size,fps,cacheBytes,frames,totalFrames:cursor,seconds:frames/fps,range,timeline,warnings,
  ...(score?{score:{...o.score,sha256:score.sha256}}:{}),
  music:{file:music.file,timing:typeof music.timing==='string'?music.timing:undefined,version,start:zero,audioStart:zero+range[0]/fps}}
 if(mode==='plan')return result
 return exportEdit(root,o,result,prepared,audio)
}
