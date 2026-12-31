// One immutable clock per score. Revisions and timing snapshots are ordinary JSON,
// published by a no-replace link shared by the independent Python and Node writers.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { goodName } from './formula.js'

const roles = ['director','visual','music','review']
const choices = ['accepted','declined','question']
const actions = ['init','publish','request','reply','read','timeline','history','verify']
const id = { type:'string', pattern:'^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$' }
const num = { type:'number' }, str = { type:'string' }, uint = { type:'integer', minimum:0 }
const obj = (properties,required=[]) => ({type:'object',properties,required,additionalProperties:false})
const pos = { anyOf:[num,obj({frame:uint,sample:uint,songTime:num,bar:num,beat:num,section:str,
  time:{type:'integer',minimum:1},end:{type:'boolean'},hit:str,index:uint,shift:num})] }
const entry = {id,label:str,artifact:str}
const common = {type:'array',maxItems:256}
export const avScoreSchema = obj({
  action:{type:'string',enum:actions}, name:{...id,default:'main'}, revision:uint, expectedRevision:uint,
  actor:id,role:{type:'string',enum:roles},version:{type:'string',pattern:'^v[1-9][0-9]*$'},
  timing:{anyOf:[str,{type:'object'}]}, fps:num,sampleRate:uint,start:num,duration:num,
  budget:obj({maxFrames:uint,maxEvents:uint,maxBytes:uint}),
  clips:{...common,items:obj({...entry,from:pos,to:pos,lane:id},['id','from','to'])},
  events:{...common,items:obj({...entry,at:pos},['id','at'])},
  request:obj({id,to:{enum:roles,type:'string'},at:pos,until:pos,message:str,artifact:str},['id','to','at','message']),
  reply:obj({id,decision:{enum:choices,type:'string'},message:str,artifact:str},['id','decision','message']),
  offset:uint,limit:uint,from:num,to:num,signal:str,kind:{type:'string',enum:['hit','section','moment','event','clip','request']},
  at:pos
},['action'])

const check = (v,msg) => { if (!v) throw new Error('av_score · ' + msg) }
const object = v => !!v && typeof v === 'object' && !Array.isArray(v)
function fields(v,keys) {
  check(object(v),'oggetto richiesto')
  for (const k of Object.keys(v)) check(keys.includes(k),'campo inatteso ' + k)
}
function number(v,lo,hi,label,integer=false) {
  check(Number.isFinite(v) && (!integer || Number.isSafeInteger(v)) && v>=lo && v<=hi,label+' fuori intervallo')
  return v
}
const integer = (v,lo,hi,label) => number(v,lo,hi,label,true)
const identifier = v => {check(typeof v==='string' && new RegExp(id.pattern).test(v),'identificatore non valido');return v}
const short = (v,n=500) => {check(typeof v==='string' && v.trim() && v.length<=n && !v.includes('\0'),'testo non valido');return v}
const round = x => +x.toFixed(9)
const digest = data => createHash('sha256').update(data).digest('hex')
const fileOf = rev => String(rev).padStart(8,'0')+'.json'
const limitJSON = 4*1024*1024, limitTiming = 32*1024*1024

function folder(parent,name,create=false) {
  const d=path.join(parent,name)
  if (create) try { fs.mkdirSync(d) } catch (e) { if(e.code!=='EEXIST') throw e }
  check(fs.lstatSync(d).isDirectory(),'cartella non valida o collegamento ' + name)
  return d
}
function local(root,rel) {
  const parts=short(rel,512).split('/')
  check(parts.every(p=>p && !p.startsWith('.') && !/[\\:\x00-\x1f]/.test(p)), 'percorso relativo non sicuro')
  const base=parts.pop()
  for (const p of parts) root=folder(root,p)
  const f=path.join(root,base)
  check(fs.lstatSync(f).isFile(), 'file non valido o collegamento ' + rel)
  return f
}
function bytes(file,max) {
  const st=fs.lstatSync(file)
  check(st.isFile() && st.size<=max,'file non valido o troppo grande')
  return fs.readFileSync(file)
}
function hashFile(root,rel,remaining) {
  const file=local(root,rel), fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0))
  try {
    const stat=fs.fstatSync(fd)
    check(stat.size<=remaining,'budget maxBytes superato')
    const h=createHash('sha256'),buf=Buffer.allocUnsafe(256*1024)
    for (let n=0;n<stat.size;) {
      const got=fs.readSync(fd,buf,0,Math.min(stat.size-n,buf.length),n)
      check(got>0,'file modificato durante la lettura')
      h.update(buf.subarray(0,got)); n+=got
    }
    const now=fs.fstatSync(fd)
    check(now.size===stat.size && now.mtimeMs===stat.mtimeMs,'file modificato durante la lettura')
    return {path:rel,bytes:stat.size,sha256:h.digest('hex')}
  } finally { fs.closeSync(fd) }
}
function commit(dir,name,data,reuse=false) {
  const dest=path.join(dir,name),temp=path.join(dir,'.'+randomUUID()+'.tmp')
  const fd=fs.openSync(temp,'wx',0o600)
  try {
    try { fs.writeFileSync(fd,data); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    try { fs.linkSync(temp,dest) }
    catch (e) {
      if(e.code!=='EEXIST') throw e
      check(reuse && bytes(dest,limitTiming).equals(data),'conflitto di revisione, rileggi prima di riprovare')
    }
  } finally { fs.unlinkSync(temp) }
}

function timingData(raw,version) {
  const t=JSON.parse(raw)
  check((t?.schema??t?.format)==='roccia.timing/1','serve roccia.timing/1')
  check(typeof version==='string' && /^v[1-9]\d*$/.test(version),'indica la versione musicale vN')
  check(!t.source?.version || t.source.version===version,'versione musicale diversa dalla mappa')
  number(t.bpm,30,300,'bpm'); integer(t.beatsPerBar??4,1,12,'beatsPerBar')
  number(t.offset??0,-36000,36000,'offset'); number(t.seconds??t.duration,.001,36000,'seconds')
  check(object(t.hits??{}) && object(t.signals??{}) && Array.isArray(t.sections??[]) && Array.isArray(t.moments??[]),'mappa non valida')
  for (const [k,hits] of Object.entries(t.hits??{})) {
    goodName(k,'hits')
    check(Array.isArray(hits),'lista di attacchi richiesta')
    let last=-Infinity
    for (const h of hits) {
      const [when,level=1]=Array.isArray(h)?h:[h]
      last=number(when,Math.max(-36000,last),36000,'attacchi ordinati')
      number(level,0,1e6,'intensità')
    }
  }
  for (const [k,c] of Object.entries(t.signals??{})) {
    goodName(k,'signals')
    number(c?.fps,.01,96000,'fps del segnale')
    check(Array.isArray(c.values) && c.values.length && c.values.every(Number.isFinite),'curva non valida')
  }
  for (const s of t.sections??[]) {
    short(s.name,128); number(s.from,-36000,36000,'sezione')
    check(number(s.to,s.from,36000,'sezione')>s.from,'sezione vuota')
  }
  for (const m of t.moments??[]) number(m.second,-36000,36000,'momento')
  return t
}

function clock(o,t) {
  const start=number(o.start??0,0,36000,'start'), seconds=t.seconds??t.duration
  const duration=number(o.duration??round(seconds-start),.001,Math.min(36000,seconds-start+1e-8),'duration')
  const fps=number(o.fps??30,1,240,'fps'), sampleRate=integer(o.sampleRate??48000,8000,384000,'sampleRate')
  const frames=Math.round(duration*fps)
  check(frames>0,'durata inferiore a un fotogramma')
  return {fps,sampleRate,start,duration,frames,samples:Math.round(duration*sampleRate),bpm:t.bpm,
    beatsPerBar:t.beatsPerBar??4,offset:t.offset??0}
}

// Numeric times are local seconds. Hits/sections already carry the song offset.
function seconds(v,c,t) {
  if(typeof v==='number') return number(v,0,c.duration,'tempo')
  fields(v,Object.keys(pos.anyOf[1].properties))
  const grid=v.bar!==undefined || v.beat!==undefined || v.section!==undefined
  check([grid,...['frame','sample','songTime','hit'].map(k=>v[k]!==undefined)].filter(Boolean).length===1,
    'scegli una coordinata temporale')
  check((v.index===undefined || v.hit!==undefined) && (v.section!==undefined || (v.time===undefined && v.end===undefined)),'indice senza riferimento')
  let x
  if (v.frame!==undefined) x=integer(v.frame,0,c.frames,'frame')===c.frames ? c.duration : v.frame/c.fps
  else if (v.sample!==undefined) x=integer(v.sample,0,c.samples,'sample')===c.samples ? c.duration : v.sample/c.sampleRate
  else if (v.songTime!==undefined) x=number(v.songTime,0,36000,'songTime')-c.start
  else if (v.hit!==undefined) {
    const h=t.hits?.[goodName(v.hit)]?.[integer(v.index??0,0,1e7,'index')]
    check(h!==undefined,'attacco assente ' + v.hit)
    x=(Array.isArray(h)?h[0]:h)-c.start
  } else {
    let base=c.offset
    if(v.section!==undefined) {
      const s=(t.sections??[]).filter(s=>s.name===v.section)[integer(v.time??1,1,1e6,'time')-1]
      check(s && (v.end===undefined || typeof v.end==='boolean'),'sezione assente o end non valido')
      base=v.end?s.to:s.from
    }
    x=base-c.start+(number(v.bar??0,-1e6,1e6,'bar')*c.beatsPerBar+number(v.beat??0,-1e6,1e6,'beat'))*60/c.bpm
  }
  return number(round(x+number(v.shift??0,-36000,36000,'shift')),0,c.duration,'tempo')
}
// A written sample time and the cut can each be rounded to nine decimals.
// Only break ties on the sample grid. Authored sub-sample times keep their own rounding.
function editFrame(at,sample,songTime,c) {
  const rate=c.sampleRate,ticks=sample*c.fps,base=Math.floor(ticks/rate)
  if(Math.abs(ticks-(base+.5)*rate)<=Number.EPSILON*ticks) {
    const start=Math.round(c.start*rate)
    if(at===sample/rate || at===round(sample/rate) ||
      ((c.start===start/rate || c.start===round(start/rate)) &&
       songTime===round((start+sample)/rate) && at===round(songTime-c.start))) return base+1
  }
  return Math.round(at*c.fps)
}
function mark(at,c,end=false) {
  const songTime=round(c.start+at),sample=Math.round(at*c.sampleRate)
  const frame=Math.min(c.frames-(end?0:1),editFrame(at,sample,songTime,c))
  return {at,frame,sample:Math.min(c.samples-(end?0:1),sample),
    songTime,songSample:Math.round(songTime*c.sampleRate),bar:round((songTime-c.offset)*c.bpm/60/c.beatsPerBar),
    frameErrorMs:round((frame/c.fps-at)*1000)}
}
function span(a,b,c) {
  check(b>a,'intervallo vuoto')
  const end=mark(b,c,true)
  return {...mark(a,c),from:a,to:b,end}
}
function* musical(t,c) {
  for (const [signal,hits] of Object.entries(t.hits??{})) for (const [index,h] of hits.entries()) {
    const [when,level=1]=Array.isArray(h)?h:[h],at=round(when-c.start)
    if (at>=0 && at<c.duration) yield {kind:'hit',signal,index,level,...mark(at,c)}
  }
  for(const s of t.sections??[]) {
    const a=Math.max(0,round(s.from-c.start)),b=Math.min(c.duration,round(s.to-c.start))
    if (a<b) yield {kind:'section',name:s.name,...span(a,b,c)}
  }
  for(const m of t.moments??[]) {
    const at=round(m.second-c.start)
    if (at>=0 && at<c.duration) yield {kind:'moment',label:String(m.what??'').slice(0,128),...mark(at,c)}
  }
}

function initialise(root,o,name) {
  check(o.role==='director','solo director può inizializzare')
  const raw=typeof o.timing==='string' ? bytes(local(root,o.timing),limitTiming) :
    Buffer.from(JSON.stringify(o.timing??{}))
  check(raw.length<=limitTiming,'timing oltre 32 MiB')
  const t=timingData(raw,o.version),c=clock(o,t),key=digest(raw)
  fields(o.budget??{},['maxEvents','maxBytes','maxFrames'])
  const budget={maxFrames:integer(o.budget?.maxFrames??54000,1,1e7,'maxFrames'),
    maxEvents:integer(o.budget?.maxEvents??50000,1,200000,'maxEvents'),
    maxBytes:integer(o.budget?.maxBytes??2**30,1,2**40,'maxBytes')}
  check(c.frames<=budget.maxFrames,'budget maxFrames superato')
  const music={timing:'av/'+name+'/timing-'+key+'.json',start:c.start}
  if(t.source?.sound) music.file=short(t.source.sound,512)
  const score={schema:'roccia.av/1',name,version:o.version,clock:c,music,timingSha256:key,
    budget,clips:[],events:[],requests:[],artifacts:[],usage:{frames:c.frames,events:0,bytes:raw.length}}
  for(const _ of musical(t,c)) check(++score.usage.events<=budget.maxEvents,'budget maxEvents superato')
  return {score,raw,t}
}

function append(root,s,t,o) {
  const {actor,role,action}=o,author={actor:identifier(actor),role}
  check(roles.includes(role),'ruolo non valido')
  const c=s.clock, seen=new Set([...s.clips,...s.events,...s.requests].map(r=>r.id))
  function consume() { check(++s.usage.events<=s.budget.maxEvents,'budget maxEvents superato') }
  function artifact(file) {
    if(file===undefined) return {}
    const previous=s.artifacts.find(a=>a.path===file)
    const a=hashFile(root,file,previous?.bytes??s.budget.maxBytes-s.usage.bytes)
    if(previous) check(a.sha256===previous.sha256,'artefatto modificato, usa un nome nuovo')
    else {s.artifacts.push(a);s.usage.bytes+=a.bytes}
    return {artifact:file}
  }
  if(action==='init' && s.music.file) artifact(s.music.file)
  check(s.usage.bytes<=s.budget.maxBytes,'budget maxBytes superato')
  function base(row) {
    const id=identifier(row.id)
    check(!seen.has(id),'id già usato ' + id);seen.add(id);consume()
    return {id,...author,...artifact(row.artifact),...(row.label===undefined?{}:{label:short(row.label,128)})}
  }
  function point(v) {
    const at=seconds(v,c,t)
    check(at<c.duration,'il punto cade oltre l’ultimo fotogramma')
    return at
  }
  if(action==='publish' || action==='init') {
    check(role!=='review','review può solo richiedere o rispondere')
    check(action==='init' || o.clips?.length || o.events?.length,'nessun nuovo contributo')
    for(const k of ['clips','events']) {
      const rows=o[k]??[]
      check(Array.isArray(rows) && rows.length<=256,'massimo 256 elementi per lista')
      for(const row of rows) {
        fields(row,Object.keys(avScoreSchema.properties[k].items.properties))
        const data=base(row)
        if(k==='clips') {
          const timing=span(point(row.from),seconds(row.to,c,t),c)
          check(timing.frame<timing.end.frame,'clip senza fotogrammi')
          s.clips.push({...data,lane:identifier(row.lane??role),...timing})
        } else s.events.push({...data,...mark(point(row.at),c)})
      }
    }
  } else if(action==='request') {
    const r=o.request
    fields(r,Object.keys(avScoreSchema.properties.request.properties))
    check(roles.includes(r.to) && r.to!==role,'specifica un altro ruolo come destinatario')
    const at=point(r.at)
    const timing=r.until===undefined?mark(at,c):span(at,seconds(r.until,c,t),c)
    s.requests.push({...base(r),...timing,to:r.to,message:short(r.message),status:'open',replies:[]})
  } else {
    const r=o.reply
    fields(r,Object.keys(avScoreSchema.properties.reply.properties))
    const q=s.requests.find(q=>q.id===identifier(r.id))
    check(q && q.status==='open' && q.to===role,'richiesta assente, chiusa o per un altro ruolo')
    check(choices.includes(r.decision),'decisione non valida')
    consume()
    q.replies.push({...author,decision:r.decision,message:short(r.message),revision:s.revision,...artifact(r.artifact)})
    if(r.decision!=='question') q.status=r.decision
  }
  s.change={action,...author,date:new Date().toISOString()}
}

function timeline(s,t,o) {
  const c=s.clock,a=number(o.from??0,0,c.duration,'from'),b=number(o.to??c.duration,a,c.duration,'to')
  const rows=[...musical(t,c),...s.clips.map(x=>({kind:'clip',...x})),...s.events.map(x=>({kind:'event',...x})),
    ...s.requests.map(x=>({kind:'request',...x}))]
    .filter(x=>(x.to!==undefined && typeof x.to==='number'?x.to>a:x.end?x.end.at>a:x.at>=a) &&
      x.at<b && (!o.kind || o.kind===x.kind) && (!o.signal || o.signal===x.signal)).sort((x,y)=>x.at-y.at)
  const offset=integer(o.offset??0,0,1e7,'offset'), limit=integer(o.limit??100,1,500,'limit')
  const result={schema:s.schema,name:s.name,version:s.version,revision:s.revision,clock:c,
    total:rows.length,offset,rows:rows.slice(offset,offset+limit)}
  if(o.at!==undefined) {
    const at=seconds(o.at,c,t)
    check(at<c.duration,'tempo escluso')
    const signals=Object.entries(t.signals??{}).map(([k,{fps,values}])=>{
      const x=Math.min(values.length-1,(at+c.start)*fps),i=Math.floor(x)
      return [k,values[i]+((values[i+1]??values[i])-values[i])*(x-i)]
    })
    result.probe={...mark(at,c),signals:Object.fromEntries(signals),clips:s.clips.filter(r=>r.from<=at && at<r.to).map(r=>r.id)}
  }
  return result
}

function loadRevision(dir,name,revision) {
  const raw=bytes(path.join(dir,fileOf(revision)),limitJSON),score=JSON.parse(raw)
  check(score?.schema==='roccia.av/1' && score.revision===revision && score.name===name,'revisione non valida')
  check(score.music?.timing==='av/'+name+'/timing-'+score.timingSha256+'.json','percorso timing non coerente')
  return {score,sha256:digest(raw)}
}
const args={
  init:['timing','version','fps','sampleRate','start','duration','budget','clips','events'],
  publish:['clips','events'], request:['request'], reply:['reply'],read:[],verify:[],
  timeline:['from','to','at','signal','kind','offset','limit'],history:['offset','limit']
}
export async function avScore(root,o) {
  check(typeof root==='string' && path.isAbsolute(root) && fs.lstatSync(root).isDirectory(),'serve una cartella progetto assoluta')
  const action=o?.action,name=identifier(o?.name??'main')
  check(actions.includes(action),'azione sconosciuta')
  const init=action==='init', write=['init','publish','request','reply'].includes(action)
  fields(o,['action','name',...(write?['actor','role','expectedRevision']:['revision']),...args[action]])
  const dir=folder(folder(root,'av',init),name,init)
  const revs=fs.readdirSync(dir).filter(f=>/^\d{8}\.json$/.test(f)).sort()
  const latest=revs.length
  check(!latest || revs.at(-1)===fileOf(latest),'cronologia incompleta')
  if(write) {
    check(o.expectedRevision===latest,'conflitto di revisione, attuale '+latest)
    check(init===!latest,init?'partitura già esistente':'inizializza prima la partitura')
  }
  const revision=init?0:integer(o.revision??latest,1,latest,'revision')
  if(action==='history') {
    const offset=integer(o.offset??0,0,1e7,'offset'),limit=integer(o.limit??50,1,100,'limit'),rows=[]
    for(let i=revision-offset;i>=1 && rows.length<limit;i--) {
      const {score,sha256}=loadRevision(dir,name,i)
      rows.push({revision:i,...score.change,sha256})
    }
    return {name,revision,offset,rows}
  }
  const state=init ? initialise(root,o,name) : loadRevision(dir,name,revision)
  const s=state.score
  const raw=state.raw??bytes(local(root,s.music.timing),limitTiming)
  check(digest(raw)===s.timingSha256,'impronta timing diversa')
  const t=state.t??timingData(raw,s.version)
  if(action==='timeline') return timeline(s,t,o)
  if(action==='verify') {
    let prev=null
    for(let i=1;i<=revision;i++) {
      const {score,sha256}=loadRevision(dir,name,i)
      check(score.parentSha256===prev && score.timingSha256===s.timingSha256 && score.version===s.version,
        'catena delle revisioni interrotta alla revisione '+i)
      prev=sha256
    }
    const issues=[]
    for (const a of s.artifacts) {
      try { check(hashFile(root,a.path,a.bytes).sha256===a.sha256,'impronta diversa') }
      catch(e) { issues.push({path:a.path,reason:e.message}) }
    }
    return {ok:issues.length===0,name,revision,version:s.version,sha256:prev,issues,usage:s.usage}
  }
  if(write) {
    s.revision=revision+1;s.parentSha256=state.sha256??null
    append(root,s,t,o)
    const data=Buffer.from(JSON.stringify(s))
    check(data.length<=limitJSON,'revisione oltre 4 MiB')
    if(init) commit(dir,path.basename(s.music.timing),raw,true)
    commit(dir,fileOf(s.revision),data)
    state.sha256=digest(data)
  }
  return {...s,sha256:state.sha256,file:'av/'+name+'/'+fileOf(s.revision)}
}
