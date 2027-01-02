// Monitor is local and scoped to one project when opened by a tool.
// Only the unscoped launcher offers the project picker. No raw file endpoint.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import * as P from '../project.js'
import {avEdit} from '../av-edit.js'
import {catalog} from './catalog.js'
import {sampleCloud} from './points.js'
import {readDraft,saveDraft,listDrafts} from './store.js'
import {validateSequence,compile,fromPlan} from './sequence.js'
import {validateLink} from '../../live/monitor/audio.js'
import {audioFile,listAudio} from './audio.js'

const check=(ok,message='Richiesta non valida')=>{if(!ok)throw Error(message)}
const canonical=s=>typeof s==='string'&&/^[A-Za-z0-9][\w-]{0,60}$/.test(s)
const stat=p=>fs.lstatSync(p,{throwIfNoEntry:false})
function folder(project){
 check(canonical(project)&&stat(P.dir(project))?.isDirectory(),'Progetto Vision non disponibile')
 return fs.realpathSync(P.dir(project))
}
function source(root,file){
 const p=path.join(root,file)
 check(p.startsWith(root+path.sep)&&stat(p)?.isFile()&&fs.realpathSync(p)===p,'Sorgente non disponibile')
 return p
}
export async function monitorRequest(o){
 const {project,name,draft,revision}=o,root=folder(project)
 switch(o.do){
 case 'retouch':{
  check(typeof o.transform?.identity==='string'&&o.transform.identity.length>0,'Riapri il modello prima del ritocco.')
  const {retouch}=await import('./retouch.js')
  return {project,...retouch(root,o.transform)}
 }
 case 'list':return {project,drafts:listDrafts(root)}
 case 'read':{
  const value=readDraft(root,name,revision)
  check(value,'Bozza non trovata')
  validateSequence(value.draft)
  return {project,name,...value}
 }
 case 'save':return {project,name,...saveDraft(root,name,revision,validateSequence(draft))}
 case 'plan':{
  const recipe=compile(draft,name??'monitor')
  for(const s of recipe.shots)source(root,s.work+'.json')
  return {project,recipe,plan:await avEdit(root,recipe)}
 }
 default:throw Error('Operazione sconosciuta')
 }
}
const web=fs.realpathSync(fileURLToPath(new URL('../../live/monitor/',import.meta.url)))
const assets=new Map(['index.html','monitor.js','style.css','cloud.js','device.js','stage.js','audio.js','discover.js','player.js','example.js','transport.js',
 'fonts/anton.woff2','fonts/mono.woff2','fonts/manrope.woff2'].map(n=>[n,path.join(web,n.startsWith('fonts/')?'../../engine':'.',n)]))
assets.set('field.js',path.resolve(web,'../field.js'))
assets.set('sequence.js',path.resolve(web,'../../engine/monitor/sequence.js'))
const mime={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',woff2:'font/woff2',mp4:'video/mp4',jpg:'image/jpeg',png:'image/png',wav:'audio/wav',mp3:'audio/mpeg',flac:'audio/flac',m4a:'audio/mp4'}
function stream(req,res,file){
 const size=fs.statSync(file).size
 let start=0,end=size-1
 const range=req.headers.range
 if(range){
  const m=/^bytes=(\d*)-(\d*)$/.exec(range)
  if(m?.[1]){start=+m[1];if(m[2])end=Math.min(end,+m[2])}
  else if(m?.[2])start=Math.max(0,size-Number(m[2]))
  else start=size
  if(start>=size||end<start){res.writeHead(416,{'content-range':'bytes */'+size});return res.end()}
  res.setHeader('content-range','bytes '+start+'-'+end+'/'+size)
 }
 const type=mime[path.extname(file).slice(1).toLowerCase()]
 check(type,'Formato non disponibile')
 res.writeHead(range?206:200,{'content-type':type,'accept-ranges':'bytes','content-length':end-start+1})
 if(req.method==='HEAD'||!size)return res.end()
 const f=fs.createReadStream(file,{start,end})
 f.on('error',()=>res.destroy());res.once('close',()=>f.destroy());f.pipe(res)
}
async function body(req){
 check(req.headers['content-type']==='application/json')
 const chunks=[]
 let size=0
 for await(const buf of req){check((size+=buf.length)<600000);chunks.push(buf)}
 const o=JSON.parse(Buffer.concat(chunks).toString())
 check(o&&typeof o==='object'&&!Array.isArray(o))
 return o
}
const headers={'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
 'permissions-policy':'camera=(), microphone=(), midi=(self), geolocation=()',
 'cross-origin-resource-policy':'same-origin','cross-origin-opener-policy':'same-origin',
 'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; media-src 'self' blob:; img-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}
function createRoom(){
 const scopes=new Map()
 let host
 const server=http.createServer(async(req,res)=>{
  for(const [k,v] of Object.entries(headers))res.setHeader(k,v)
  function send(obj,status=200){res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(obj))}
  try{
   if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)return send({},403)
   const [,key,...parts]=req.url.split('?')[0].split('/')
   const session=scopes.get(key),route=parts.join('/')||'index.html'
   if(!session)return send({},404)
   const {focus,media}=session
   if(req.method==='GET'||req.method==='HEAD'){
    if(assets.has(route))return stream(req,res,assets.get(route))
    if(media.has(route)){
     const {root,rel}=media.get(route)
     return stream(req,res,source(root,rel))
    }
    if(/^mix\/[0-9a-f]{32}$/.test(route))return stream(req,res,audioFile(P,route.slice(4)))
    if(route==='init'){
     const projects=focus.project?[focus.project]:!stat(P.HOME)?[]:fs.readdirSync(P.HOME,{withFileTypes:true}).filter(e=>e.isDirectory()&&canonical(e.name)).map(e=>e.name).sort()
     return send({projects,focus})
    }
    if(route==='audio')return send(listAudio(P))
    return send({},404)
   }
   if(req.method!=='POST'||req.headers.origin!=='http://'+host||route!=='request')return send({},403)
   const o=await body(req)
   if(o.do==='example'&&!focus.project){
    const {createExample}=await import('./example.js')
    return send(await createExample(P))
   }
   check(!focus.project||focus.project===o.project)
   const root=folder(o.project)
   if(o.do==='catalog'){
    const c=catalog(root)
    const issue=rel=>{
     const id='media/'+Buffer.from(o.project+'/'+rel).toString('base64url')
     media.set(id,{root,rel})
     return id
    }
    for(const w of c.works)for(const k of ['video','poster','sheet'])if(w[k])w[k]=issue(w[k])
    for(const song of c.songs)if(song.file)song.url=issue(song.file)
    for(const w of c.works)if(w.music?.file)w.audioURL=issue(w.music.file)
    return send({...c,drafts:listDrafts(root)})
   }
   if(o.do==='edit'){
    const edit=catalog(root).edits.find(x=>x.name===o.name)
    check(edit,'Montaggio non compatibile')
    const plan=JSON.parse(fs.readFileSync(source(root,edit.file),'utf8'))
    return send(fromPlan(plan.recipe,plan))
   }
   if(o.do==='cloud')return send(sampleCloud(root,o.file))
   return send(await monitorRequest(o))
  }catch(e){
   if(res.headersSent)return res.destroy()
   const msg=e.code==='CONFLICT'?'Bozza aggiornata altrove. Riapri la revisione '+e.currentRevision+' oppure salva con un altro nome.':e.syscall?'Risorsa locale non disponibile':e.message
   send({error:msg},e.status===409?409:400)
  }
 })
 const ready=new Promise((resolve,reject)=>{
  server.once('error',reject)
  server.listen(0,'127.0.0.1',()=>{host='127.0.0.1:'+server.address().port;resolve()})
 })
 return {server,ready,open(focus){
  const key=randomBytes(24).toString('hex')
  scopes.set(key,{focus,media:new Map()})
  return {url:'http://'+host+'/'+key+'/',active:true}
 }}
}
let room
export function checkMonitor(){return {active:!!room?.server.listening}}
export async function openMonitor({project,work,edit,model,draft,frame}={},timing){
 const choice=[work,edit,model,draft].filter(x=>x!==undefined)
 check(choice.length<=1&&(!choice.length||project))
 if(project!==undefined)folder(project)
 if(work!==undefined)check(canonical(work))
 if(edit!==undefined)check(canonical(edit))
 if(model!==undefined)check(typeof model==='string'&&/^assets\/.+\.rvp$/i.test(model)&&!model.split('/').includes('..'))
 if(draft!==undefined)check(typeof draft==='string'&&/^[a-z0-9][\w-]{0,60}$/.test(draft))
 if(frame!==undefined)check(Number.isSafeInteger(frame)&&frame>=0)
 if(timing!==undefined){
  check(work||draft||edit,'Seleziona un lavoro o una bozza per aprire i tempi Audio.')
  timing=validateLink(timing)
 }
 const r=room??=createRoom()
 try{await r.ready}catch(e){if(room===r)room=undefined;throw e}
 return r.open({project,work,model,edit,draft,frame,timing})
}
export async function closeMonitor(){
 const r=room
 if(r){room=undefined;await r.ready;r.server.close();r.server.closeAllConnections()}
 return {active:false}
}
