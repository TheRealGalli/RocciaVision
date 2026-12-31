// Local-first reference discovery. No pixels, audio, video frames or scene code
// enter a reply. Explicit remote mode only fetches a public category catalogue.
import fs from 'node:fs'
import path from 'node:path'
import {expressionBank} from './core/expression-bank.js'

const projectName=/^[a-zA-Z0-9][\w-]{0,60}$/
const fileName=/^[\p{L}\p{N}_][\p{L}\p{N}_. ()-]{0,119}$/u
const remoteTypes=['hdris','models','textures']
export const kinds=['geometry','image','video','model','performance','gesture','animal','environment','character','detail','scene','parts','anatomy']
const map=new Map()
for(const synonyms of ['sorriso smile smiling','denti dentatura teeth tooth smalto','volto viso face faccia','sguardo occhio occhi gaze eyes','bocca labbra lips mouth','capelli hair','animale animali animal animals','cane cani dog dogs','gatto gatti cat cats','cavallo cavalli horse horses','luna moon','pianeta pianeti planet planets','stelle astri stars star','montagna montagne mountain mountains','roccia rock rocks','notte notturno night','bosco foresta forest woods','cielo sky','occhiali glasses','personaggio character','ambiente ambienti environment','maschera mask','pelle skin','seta silk','razzo lanciatore rocket','galassia galaxy','mare sea ocean','film video videoclip']){
 const terms=synonyms.split(' ')
 for(const k of terms)map.set(k,terms[0])
}
function terms(s){
 return [...new Set((s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z0-9]+/g)||[]).map(k=>map.get(k)||k))]
}
function score(need,text){
 const have=new Set(terms(text))
 return need.every(t=>have.has(t))?1:0
}
function type(name){
 if(name.endsWith('.geo.json'))return 'geometry'
 if(name.endsWith('.anatomy.json'))return 'anatomy'
 if(name.endsWith('.contours.json'))return 'detail'
 if(name.endsWith('.parts.json'))return 'parts'
 if(name.endsWith('.detail.json'))return 'detail'
 if(name.endsWith('.expression.json'))return 'gesture'
 if(name.endsWith('.performance.json'))return 'performance'
 if(/\.(png|jpe?g|webp|heic|tiff?|avif|svg)$/i.test(name))return 'image'
 if(/\.(mov|mp4|webm|m4v|mkv)$/i.test(name))return 'video'
 if(/\.(obj|glb|stl|ply|rvp|gltf|usdz|r3d)$/i.test(name))return 'model'
}
function safeStat(f,dir=false){
 try{const s=fs.lstatSync(f);if(dir?s.isDirectory():s.isFile()&&s.size>0)return s}catch{}
}
function card(file){
 const stat=safeStat(file)
 if(!stat||stat.size>65536)return {}
 try{
  const c=JSON.parse(fs.readFileSync(file,'utf8'))
  return c?.format==='vision-references-1'&&Array.isArray(c.items)?c:{}
 }catch{return {}}
}
function projectsAt(home,project){
 if(project!==undefined&&!projectName.test(project))throw Error('Use a project name')
 const names=project?[project]:fs.existsSync(home)?fs.readdirSync(home):[]
 return names.filter(p=>projectName.test(p)&&safeStat(path.join(home,p),true))
}
function catalogue(home,project){
 const rows=[]
 for(const p of projectsAt(home,project)){
  const base=path.join(home,p),folder=path.join(base,'assets')
  const files=new Map()
  if(safeStat(folder,true))for(const f of fs.readdirSync(folder)){
   const k=type(f)
   if(k&&fileName.test(f))files.set('assets/'+f,{kind:k})
  }
  const meta=safeStat(path.join(base,'references'),true)?card(path.join(base,'references','index.json')):{}
  for(const item of meta.items||[]){
   if(!item||!kinds.includes(item.kind)||typeof item.file!=='string')continue
   const parts=item.file.split('/')
   if(parts.length>2||!fileName.test(parts.at(-1))||parts.length===2&&!['assets','out'].includes(parts[0]))continue
   if(!/\.(json|png|jpe?g|webp|heic|tiff?|avif|svg|mov|mp4|webm|m4v|mkv|obj|glb|stl|ply|rvp|gltf|usdz|r3d)$/i.test(item.file))continue
   files.set(item.file,item)
  }
  for(const [file,row] of files){
   const f=path.join(base,file)
   if(!safeStat(path.dirname(f),true)||!safeStat(f))continue
   let labels=''
   if(row.kind==='geometry'){
     const fd=fs.openSync(f,'r'),header=Buffer.alloc(112)
     try{fs.readSync(fd,header,0,header.length,0)}finally{fs.closeSync(fd)}
     const kind=header.toString().match(/^\{"format":"vision-geometry-1","kind":"([a-z_]+)"/)?.[1]
     labels={trace_outline:'contorno profilo outline',terrain_mesh:'montagna terreno terrain',branch_growth:'albero rami tree branches',solve_chain:'articolazioni joint chain'}[kind]||''
   }
   if(row.kind==='anatomy'&&fs.statSync(f).size<512*1024){
     try{
       const d=JSON.parse(fs.readFileSync(f,'utf8'))
       if(d.format!=='vision-anatomy-1'||!/^assets\/[\w.-]+$/.test(d.source))continue
       const stat=safeStat(path.join(base,d.source)),stamp=JSON.parse(d.key)[1]
       if(!stat||stamp[0]!==stat.size||stamp[1]!==Math.floor(stat.mtimeMs))continue
       labels=d.tags.join(' ')
     }catch{continue}
   }
   if(row.kind==='parts' && fs.statSync(f).size<=512*1024){
     try{
       const layer=JSON.parse(fs.readFileSync(f,'utf8'))
       if(layer.format==='vision-parts-1')labels=layer.materials.slice(0,64).flatMap(m=>[m.name,...(Array.isArray(m.tags)?m.tags.slice(0,16):[])]).join(' ').slice(0,4096)
     }catch{}
   }
   const tags=Array.isArray(row.tags)?row.tags.filter(t=>typeof t==='string').slice(0,20).join(' ').slice(0,350):''
   const extra=Array.isArray(row.roles)?row.roles.filter(k=>kinds.includes(k)&&k!=='performance'&&k!=='gesture'&&k!=='detail'&&k!=='parts'):[]
   const roles=[...new Set([row.kind,...extra])]
   rows.push({project:p,file,kind:row.kind,roles,tags:tags+' '+labels,primary:row.primary===true})
  }
 }
 return rows
}
const memo=new Map()
function measure(base,file){
 const f=path.join(base,file),s=fs.statSync(f)
 const stamp=[s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':')
 if(memo.get(f)?.stamp===stamp)return memo.get(f).result
 if(s.size>32*1024*1024)return {status:'split long take first'}
 const track=JSON.parse(fs.readFileSync(f,'utf8'))
 if(track.format!=='roccia-performance-1'||!/^assets\/[\w .()-]+\.(mp4|mov|webm|mkv|m4v)$/i.test(track.clip))throw Error('track')
 if(!(track.fps>0&&track.fps<=240)||!Array.isArray(track.frames)||track.frames.length>20000)throw Error('track')
 const bank=expressionBank(track),best={}
 for(let i=0;i<track.frames.length;i++){
  const frame=track.frames[i]
  if(!frame?.motion||frame.lost)continue
  const pose=bank.at(i/track.fps),mean=(pose.smileLeft+pose.smileRight)*.5
  const metrics={smile:mean+.18*pose.width-.18*pose.opening,open:pose.opening,closed:1-pose.opening}
  for(const [k,v] of Object.entries(metrics)){
   if(v<({smile:.16,open:.23,closed:.96})[k])continue
   if(!best[k]||best[k].v<v)best[k]={v,i}
  }
 }
 const result={clip:track.clip,source:track.source,fps:track.fps,frames:track.frames.length,
   candidatesSec:Object.fromEntries(Object.entries(best).map(([k,b])=>[k,+(b.i/track.fps).toFixed(3)]))}
 if(memo.size>=16)memo.delete(memo.keys().next().value)
 memo.set(f,{stamp,result})
 return result
}
function inspect(home,row){
 const base=path.join(home,row.project)
 try{
  const {clip,source,...summary}=measure(base,row.file)
  if(!clip)return summary
  const st=safeStat(path.join(base,clip))
  if(!st||source?.[0]!==st.size||source?.[1]!==Math.round(st.mtimeMs))return {status:'missing or changed clip',next:'performance'}
  return {clip,...summary}
 }catch{return {status:'unreadable track'}}
}

async function fetchMetadata(url,load){
 const response=await load(url,{
   headers:{'User-Agent':'RocciaVision/0.1 (https://rocciamcp.com; reference metadata)',Accept:'application/json'},
   redirect:'error',signal:AbortSignal.timeout(9000)})
 if(!response.ok||!response.body)throw Error('catalogue unavailable')
 let size=0;const chunks=[]
 for await(const part of response.body){
  size+=part.length
  if(size>10*1024*1024)throw Error('catalogue too large')
  chunks.push(part)
 }
 return JSON.parse(Buffer.concat(chunks).toString())
}
const categoryCache=new Map()
async function commons(category,load){
 const old=categoryCache.get(category)
 if(old?.until>Date.now())return old.rows
 const params=new URLSearchParams({action:'query',format:'json',formatversion:2,
  generator:'categorymembers',gcmtitle:'Category:'+category,gcmtype:'file',gcmlimit:20,
  prop:'imageinfo',iiprop:'url|extmetadata|mime',iiextmetadatafilter:'LicenseShortName'})
 const data=await fetchMetadata('https://commons.wikimedia.org/w/api.php?'+params,load)
 if(data.error)throw Error('category unavailable')
 const rows=[]
 for(const item of data.query?.pages||[]){
  const info=item.imageinfo?.[0]
  if(item.ns!==6||!/^image\/(jpeg|png|webp)$/.test(info?.mime)||!Number.isSafeInteger(item.pageid))continue
  const label=info.extmetadata?.LicenseShortName?.value
  if(typeof label!=='string'||!/^(Public domain|CC0|CC BY(-SA)? [0-9.]+)$/.test(label))continue
  const name=String(item.title).replace(/^File:/,'').slice(0,100)
  rows.push({name,license:label,url:'https://commons.wikimedia.org/wiki/Special:Redirect/page/'+item.pageid})
 }
 if(categoryCache.size>=12)categoryCache.delete(categoryCache.keys().next().value)
 categoryCache.set(category,{until:Date.now()+3600000,rows})
 return rows
}
const remoteCache=new Map()
async function poly(type,load){
 const old=remoteCache.get(type)
 if(old?.until>Date.now())return old.rows
 const entries=await fetchMetadata('https://api.polyhaven.com/assets?type='+type,load)
 const rows=[]
 for(const [id,m] of Object.entries(entries)){
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(id)||typeof m?.name!=='string')continue
  const name=m.name.slice(0,100)
  const tags=[m.category,...(Array.isArray(m.tags)?m.tags:[])].join(' ').slice(0,650)
  rows.push({id,name,tags})
 }
 remoteCache.set(type,{until:Date.now()+3600000,rows})
 return rows
}
export async function references(home,{query,project,kind,limit=3,online,commonsCategory,inspectTake=false},load=fetch){
 if(typeof query!=='string'||query.length>100||!terms(query).length)throw Error('Use 1–100 characters of keywords')
 if(kind!==undefined&&!kinds.includes(kind))throw Error('Unknown kind')
 if(commonsCategory!==undefined&&(online!==undefined||typeof commonsCategory!=='string'||!/^([\p{L}\p{N}][\p{L}\p{N} ._()'-]{0,89})$/u.test(commonsCategory)))throw Error('Choose a single public Commons category without the prefix, or Poly Haven')
 if(online!==undefined&&!remoteTypes.includes(online))throw Error('Unknown library')
 if(!Number.isInteger(limit)||limit<1||limit>5)throw Error('limit must be 1–5')
 const need=terms(query),rows=catalogue(home,project)
 if(project!==undefined&&!projectsAt(home,project).length)throw Error('Project not found')
 const ranked=[]
 for(const row of rows){
  if(kind&&!row.roles.includes(kind))continue
  const name=row.file.split('/').at(-1)
  if(!score(need,[row.project,name,...row.roles,row.tags].join(' ')))continue
  const rank=Number(row.primary)*4+score(need,name)*2+score(need,row.tags)
  ranked.push({...row,rank})
 }
 ranked.sort((a,b)=>b.rank-a.rank||a.file.localeCompare(b.file)||a.project.localeCompare(b.project))
 if(ranked.length){
  const hits=ranked.slice(0,limit).map(({project,file,kind,roles})=>({project,file,kind,...(roles.length>1?{roles}:{})}))
  if(inspectTake){
   const take=hits.find(x=>x.kind==='performance')
   if(take)Object.assign(take,inspect(home,take))
  }
  return {source:'local',hits,more:ranked.length-hits.length}
 }
 const miss={source:'none',hits:[],next:'Use an authorized reference or create an original study with the host if requested. See guide references.'}
 if(commonsCategory){
  try{
   const candidates=await commons(commonsCategory,load)
   const priority=r=>score(need,r.name)*4+Number(['Public domain','CC0'].includes(r.license))
   const hits=candidates.sort((a,b)=>priority(b)-priority(a)).slice(0,limit)
   return hits.length?{source:'Wikimedia Commons',category:commonsCategory,hits,next:'Category candidates. Check subject, credit and terms on each file page.'}:miss
  }catch{return {...miss,source:'unavailable',next:'Commons unavailable. Retry later or use an authorized reference.'}}
 }
 if(!online)return miss
 try{
  const remote=await poly(online,load)
  const hits=remote.filter(r=>score(need,r.name+' '+r.id+' '+r.tags))
   .sort((a,b)=>score(need,b.name)-score(need,a.name)||a.id.localeCompare(b.id))
   .slice(0,limit).map(({name,id})=>({name,url:'https://polyhaven.com/a/'+id}))
  return hits.length?{source:'Poly Haven',license:'CC0 assets',collection:online,hits}:miss
 }catch{return {...miss,source:'unavailable',next:'Poly Haven unavailable. Retry later or use an authorized local reference.'}}
}
