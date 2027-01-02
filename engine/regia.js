// A capability URL for one local operator. The browser never supplies a path.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {visionDir} from './shared.js'
import {runStudio} from '../mcp/studio-tools.js'
import {withHeavyJob} from './heavy.js'

const check=(ok,message='Richiesta non valida')=>{if(!ok)throw Error(message)}
const slug=s=>/^[\w-]{1,61}$/.test(s)
const list=f=>{try{return fs.readdirSync(f)}catch{return []}}
const info=f=>fs.lstatSync(f,{throwIfNoEntry:false})
function local(root,rel){
 let f=root
 check(info(f)?.isDirectory())
 for(const part of rel.split('/')){
  check(/^[\w. -]+$/.test(part)&&!['.','..'].includes(part))
  f=path.join(f,part)
  check(!info(f)?.isSymbolicLink())
 }
 return f
}
const read=(dir,f)=>{
 const p=local(dir,f)
 check(info(p)?.isFile()&&info(p).size<16e6)
 return JSON.parse(fs.readFileSync(p,'utf8'))
}
function library(P){
 const files=new Map(),songs=[],takes=[],imports=[],templates=[]
 const file=(root,rel)=>{
  const p=local(root,rel)
  check(info(p)?.isFile())
  const id='media/'+files.size+'/'+path.basename(p)
  files.set(id,p)
  return id
 }
 const optional=(root,rel)=>info(local(root,rel))?.isFile()?file(root,rel):undefined
 for(const project of list(P.HOME).filter(n=>/^regia-[a-f0-9]{12}$/.test(n)||n==='studio-06')){
  const root=P.dir(project)
  if(!info(root)?.isDirectory())continue
  for(const name of list(path.join(root,'assets')).filter(n=>/^[\w-]+\.timing\.json$/.test(n)))try{
   const timing='assets/'+name,t=read(root,timing),v=t.source.version,wav=t.source.sound
   if(!v||t.schema!=='roccia.timing/1'||!/^assets\/[\w-]+\.(wav|mp3|flac|m4a)$/i.test(wav))continue
   const url=file(root,wav),id=project+'/'+name
   songs.push({id,project,title:t.title,version:v,bpm:t.bpm,seconds:t.seconds,sections:t.sections,
    kick:t.hits?.kick||[],snare:t.hits?.snare||[],timing,file:wav,url})
  }catch{}
  for(const folder of list(path.join(root,'out')).filter(k=>slug(k)&&k.endsWith('-studio')))try{
   const dir='out/'+folder+'/',name=folder.slice(0,-7)
   if(!slug(name)||info(local(root,dir+'archiviata')))continue
   const recipe=read(root,dir+'ricetta.json')
   // A previous run may have stopped before producing its report. Keep its
   // recipe visible, but do not assume there is a playable or editable take.
   if(!info(local(root,dir+'risultato.json'))){
    if(recipe.name!==name)continue
    takes.push({project,name,kind:'recipe',recipe:file(root,dir+'ricetta.json'),
     missing:'Risultato assente. Controlla la ricetta e le sorgenti prima di creare una nuova presa.',
     time:info(path.join(root,dir,'ricetta.json')).mtimeMs})
    continue
   }
   const o=read(root,dir+'risultato.json')
   if(o.name!==name)continue
   const t={project,name,kind:o.kind,frames:o.frames,clock:o.clock,size:o.size,fps:o.fps,count:o.count,
    duration:o.duration,quality:o.quality,delivery:o.delivery?.status,revision:o.revision,
    sheet:optional(root,dir+'tavola.jpg'),recipe:file(root,dir+'ricetta.json'),report:file(root,dir+'risultato.json'),
    time:info(path.join(root,dir,'risultato.json')).mtimeMs,
    note:o.warnings?.join(' · '),preset:recipe.recipe,shot:recipe.shot}
   if(o.kind==='model')t.source=recipe.file
   if(info(local(root,dir+'locandina.jpg')))t.poster=file(root,dir+'locandina.jpg')
   if(o.video)t.video=optional(root,'out/'+name+'.mp4')
   const missing=[]
   if(!t.sheet)missing.push('provino')
   if(o.video&&!t.video)missing.push('video')
   if(o.set){
    if(info(local(root,'out/'+name+'/riferimenti.zip')))t.kit=file(root,'out/'+name+'/riferimenti.zip')
    t.blend=optional(root,'out/'+name+'/set.blend')
    if(!t.blend)missing.push('file Blender')
    t.passes=(o.set.controls||[]).flatMap(k=>Object.entries(k.files).map(([key,f])=>{
     check(new RegExp('^out/'+name+'/(rgb|depth|normal|mask)-[0-9]+[.]png$').test(f))
     const url=optional(root,f)
     if(!url&&!missing.includes('passaggi'))missing.push('passaggi')
     return url?{title:key+' · '+k.frame,url}:null
    })).filter(Boolean)
   }
   if(missing.length)t.missing='Ricetta disponibile. Mancano questi file · '+missing.join(', ')+'.'
   takes.push(t)
  }catch{}
  for(const name of list(path.join(root,'out/av-edit')).filter(slug))try{
   const dir='out/av-edit/'+name+'/',plan=read(root,dir+'timeline.json')
   if(plan.schema!=='roccia.av-edit/1'||plan.mode!=='render')continue
   if(info(local(root,dir+'archiviata')))continue
   const watched=info(local(root,dir+'verifica.json'))?.isFile()
   const review=watched?read(root,dir+'verifica.json'):null
   const cover=takes.find(t=>t.project===project&&t.name===plan.timeline[0].work)
   const poster=watched?optional(root,dir+'copertina.jpg'):cover?.poster
   const master=optional(root,dir+'edit.mp4'),reviewVideo=watched?optional(root,dir+'visione.mp4'):undefined
   const missing=[]
   if(!master)missing.push('master')
   if(watched&&!reviewVideo)missing.push('video di verifica')
   if(watched&&!poster)missing.push('copertina')
   takes.push({project,name,kind:'edit',fps:plan.fps,frames:plan.frames,size:plan.size,duration:plan.seconds,
    sheet:watched?poster:cover?.sheet,poster,clockEdit:cover?.clock,video:reviewVideo||master,report:file(root,dir+'timeline.json'),
    missing:missing.length?'Montaggio disponibile. Mancano questi file · '+missing.join(', ')+'.':undefined,
    master:reviewVideo?master:undefined,review:watched?file(root,dir+'verifica.json'):undefined,note:review?.notes?.join(' '),
    time:info(path.join(root,dir,'timeline.json')).mtimeMs})
  }catch{}
 }
 for(const [id,title,kind] of [['studio-take','Soglia','vault'],['motion-rig-presa','Presa','rig'],['motion-rig','Tensione','rig'],['scene-set','Meridiana','set'],['scene-set-orbita','Orbita','set']]){
  try{const x=read(visionDir(),'examples/'+id+'.json')
   templates.push({id,kind,title,recipe:kind==='vault'?x.recipe:x})}catch{}
 }
 try{
  for(const s of P.songs())for(const version of s.ready||[]){
   if(slug(s.name)&&slug(version))imports.push({title:s.title||s.name,version,id:s.name+'/'+version,folder:s.folder})
  }
 }catch{}
 takes.sort((a,b)=>b.time-a.time)
 songs.sort((a,b)=>Number(b.id==='studio-06/goccia.timing.json')-Number(a.id==='studio-06/goccia.timing.json'))
 templates.push({id:'asset',title:'Importa modello 3D',kind:'model',recipe:{}})
 return {files,songs,takes,templates,imports}
}
function serveFile(req,res,p){
 const size=fs.statSync(p).size
 const type={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.zip':'application/zip','.mp4':'video/mp4','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4','.flac':'audio/flac','.jpg':'image/jpeg','.png':'image/png','.json':'application/json'}[path.extname(p)]||'application/octet-stream'
 let start=0,end=size-1
 const range=req.headers.range
 if(range){
  const m=/^bytes=(\d*)-(\d*)$/.exec(range)
  if(m&&m[1]){start=+m[1];if(m[2])end=Math.min(end,+m[2])}
  else if(m&&m[2])start=Math.max(0,size-Number(m[2]))
  else start=size
  if(start>=size||end<start){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
 }
 res.writeHead(range?206:200,{'Content-Length':end-start+1,'Content-Type':type,'Accept-Ranges':'bytes'})
 if(req.method==='HEAD')return res.end()
 const stream=fs.createReadStream(p,{start,end})
 stream.on('error',()=>res.destroy());res.once('close',()=>stream.destroy());stream.pipe(res)
}

export async function startRegia(P){
 const base='/'+randomBytes(24).toString('hex')+'/'
 let origin,state,status={busy:false}
 // Keep issued URLs stable while a previous take is playing.
 const urls=new Map()
 function refresh(){
  state=library(P)
  function map(v){
   if(typeof v==='string'&&state.files.has(v)){
    const p=state.files.get(v)
    const key='media/'+Buffer.from(path.relative(P.HOME,p)).toString('base64url')+'/'+path.basename(p)
    urls.set(key,p);return key
   }
   if(v&&typeof v==='object')for(const k of Object.keys(v))v[k]=map(v[k])
   return v
  }
  map(state.takes);map(state.songs)
 }
 refresh()
 const fresh=()=>{const p='regia-'+randomBytes(6).toString('hex');P.create(p,'Roccia Vision · Regia');return p}
 async function execute(o,model){
  const progress=(label,fraction)=>Object.assign(status,{label,fraction})
  const name='r'+Date.now().toString(36)+randomBytes(2).toString('hex')
  if(o.action==='import'){
   const song=state.imports.find(i=>i.id===o.id)
   check(song,'Mix assente')
   const project=fresh()
   progress('Lettura della partitura',.1)
   await withHeavyJob('song',()=>P.song(project,song.folder,{version:song.version,as:'mix'}))
   return {project,imported:true}
  }
  if(o.action==='edit'){
   check(Array.isArray(o.cuts)&&o.cuts.length>0&&o.cuts.length<=32)
   let lead,last=0
   const shots=o.cuts.map(({project,work,end,camera})=>{
    const t=state.takes.find(t=>t.project===project&&t.name===work&&t.kind!=='edit'&&t.clock)
    check(t&&Number.isInteger(end)&&end>last,'Controlla ordine e durata degli stacchi')
    lead??=t
    check(t.project===lead.project&&t.clock.offset===lead.clock.offset&&t.clock.music?.file===lead.clock.music?.file,'Usa prese dello stesso estratto')
    check(end<=Math.round(t.duration*lead.fps)&&end<=lead.frames,'Taglio oltre la fine della presa')
    const shot={work,frames:end-last,...(!t.clock.music?{start:last/lead.fps}:{}),...(camera?{camera}:{})}
    last=end
    return shot
   })
   const {project,fps,size,revision}=lead
   progress('Montaggio e verifica',.15)
   await runStudio(P,'av_edit',project,{name,mode:'render',review:true,fps,size,shots,...(revision?{score:{name:lead.name,revision}}:{})})
   return {name,project}
  }
  const template=state.templates.find(t=>t.id===o.template)
  check(template&&o.action==='take'&&['proof','render'].includes(o.mode))
  const song=state.songs.find(s=>s.id===o.song)
  check(!o.song||song,'Seleziona un brano disponibile')
  check(o.duration<=60&&[16384,65536,131072,262144].includes(o.count)&&[24,25,30].includes(o.fps))
  const project=song?.project||state.takes.find(t=>t.kind!=='edit'&&t.clock&&!t.clock.music&&t.project.startsWith('regia-'))?.project||fresh()
  const {kind}=template
  const shot=kind==='set'?{mark:'letters'}:{mark:'letters',marks:{size:.55,pixels:.87,gain:2.4}}
  if(template.id==='scene-set-orbita')shot.set={bright:.78}
  if(o.camera)shot.camera=o.camera
  if(o.exposure!==undefined){
   check(Number.isFinite(o.exposure)&&o.exposure>=.2&&o.exposure<=2)
   shot.light={exposure:o.exposure}
  }
  const args={name,kind,mode:o.mode,count:o.count,size:o.size,duration:o.duration,fps:o.fps,cue:o.cue,shot,recipe:o.recipe??template.recipe}
  if(kind==='model'){
   delete args.recipe
   const source=state.takes.find(t=>t.project===project&&t.name===o.reuse&&t.kind==='model')
   if(model){
    const type=model.name.match(/[.](glb|stl|ply|rvp)$/i)?.[1]?.toLowerCase()
    check(type&&model.size<=32000000,'Scegli un GLB, STL, PLY o RVP fino a 32 MB')
    progress('Campionamento 3D',.05)
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'regia-'))
    try{
     const input=path.join(tmp,'modello.'+type)
     fs.writeFileSync(input,Buffer.from(await model.arrayBuffer()),{flag:'wx'})
     const asset=await withHeavyJob('asset',()=>P.importAsset(project,input,'modello-'+name,{count:args.count}))
     args.file=asset.file
     args.count=Math.min(asset.count,args.count)
    }finally{fs.rmSync(tmp,{recursive:true,force:true})}
   }else{
    check(source,'Scegli il modello 3D da importare')
    args.file=source.source
   }
  }
  if(song)args.music={timing:song.timing,file:song.file,start:o.start,version:song.version}
  await runStudio(P,'studio_take',project,args,progress)
  return {project,name}
 }
 let monitor,opening=false
 async function review(request){
  check(request&&typeof request==='object'&&!Array.isArray(request))
  const target={}
  if(Object.keys(request).length){
   const {project,work,edit}=request
   check(Object.keys(request).length===2&&typeof project==='string'&&
    (typeof work==='string'||typeof edit==='string'))
   const t=state.takes.find(t=>t.project===project&&t.name===(t.kind==='edit'?edit:work))
   check(t,'Seleziona una presa disponibile in Regia.')
   target.project=t.project
   if(t.kind==='edit')target.edit=t.name
   else if(info(local(P.dir(t.project),t.name+'.json'))?.isFile())target.work=t.name
  }
  check(!opening,'Apertura del Monitor già in corso.')
  opening=true
  try{
   monitor??=await import('./monitor/server.js')
   check(server.listening,'Sessione terminata.')
   const {url}=await monitor.openMonitor(target)
   return {url}
  }finally{opening=false}
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  const json=(data,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
  if('http://'+req.headers.host!==origin||!req.url.startsWith(base)||req.headers.origin&&req.headers.origin!==origin)return json({},403)
  const route=req.url.slice(base.length)
  try{
   if(['GET','HEAD'].includes(req.method)){
    if(['','app.js','style.css'].includes(route))return serveFile(req,res,path.join(visionDir(),'engine/regia',route||'index.html'))
    if(route==='status')return json(status)
    if(route==='library'){
     if(!status.busy)refresh()
     const {takes,songs,templates,imports}=state
     return json({takes,songs,templates,imports:imports.map(({folder,...s})=>s)})
    }
    if(urls.has(route))return serveFile(req,res,urls.get(route))
    return json({},404)
   }
   const type=req.headers['content-type']||'',upload=type.startsWith('multipart/form-data;')
   check(req.method==='POST'&&req.headers.origin===origin&&['monitor','jobs'].includes(route)&&
    (type==='application/json'||route==='jobs'&&upload))
   let bytes=0,body=[]
   for await(const chunk of req){check((bytes+=chunk.length)<=(upload?32200000:131072));body.push(chunk)}
   const packet=Buffer.concat(body)
   const form=upload?await new Response(packet,{headers:{'Content-Type':type}}).formData():null
   const request=JSON.parse(upload?form.get('request'):packet)
   if(route==='monitor')return json(await review(request))
   if(status.busy)return json({error:'Una presa è già in lavorazione'},409)
   status={busy:true,label:'In coda',fraction:0}
   json(status,202)
   setImmediate(async()=>{
    try{const result=await execute(request,form?.get('model'));refresh();status={busy:false,label:'Completato',fraction:1,...result}}
    catch(e){status={busy:false,error:e.message}}
    finally{await P.freeClips()}
   })
  }catch(e){if(!res.headersSent)json({error:e.message},400);else res.destroy()}
 })
 server.once('close',()=>{if(monitor)monitor.closeMonitor().catch(e=>console.error(e.message))})
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 origin='http://127.0.0.1:'+server.address().port
 return {server,url:origin+base}
}
export async function launch(P,o){
 const {server,url}=await startRegia(P)
 console.log('Roccia Vision · Regia locale\n'+url+'\nCtrl+C per chiudere.')
 if(o.open&&process.platform==='darwin')spawn('open',[url],{stdio:'ignore'}).on('error',()=>{})
 await once(server,'close')
}
