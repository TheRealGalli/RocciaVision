// Inputs are project files. Multimedia tools run without a shell or network protocols.
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {ffmpegPath,ffprobePath} from './shared.js'
import {inside} from './scenefile.js'
import {checkParticleRoute} from './shot-policy.js'

export const check=(ok,message)=>{if(!ok)throw Error('av_edit · '+message)}
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
export async function fingerprint(file){
 const h=createHash('sha256')
 for await(const data of fs.createReadStream(file,{highWaterMark:1024*1024}))h.update(data)
 return h.digest('hex')
}

export function local(root,name){
 check(typeof name==='string'&&name.length>0&&!path.isAbsolute(name)&&
   !/[\0\r\n\\:]/.test(name)&&!name.split('/').some(s=>s==='..'||s==='.'||!s),'percorso relativo al progetto richiesto')
 const file=inside(root,name,'av_edit')
 check(fs.existsSync(file)&&fs.statSync(file).isFile(),'file locale mancante '+name)
 return file
}
export function json(root,name){
 const file=local(root,name)
 check(fs.statSync(file).size<=32*1024*1024,'JSON oltre 32 MiB '+name)
 return JSON.parse(fs.readFileSync(file,'utf8'))
}
export const workName=s=>typeof s==='string'&&/^[A-Za-z0-9][\w-]{0,60}$/.test(s)

// Include dependencies of the current work only. Deliberately skip source.path in
// timing metadata, which describes provenance and is never read as an input.
export function dependencies(root,d){
 checkParticleRoute(d)
 check(!d.bust&&!Object.keys(d.worlds??{}).length&&!d.finish?.wgsl,'esportare prima gli shader personalizzati come clip')
 const files=new Set()
 const add=(name,scene=false)=>{
  if(typeof name!=='string')return
  if(scene&&!path.extname(name))name+='.json'
  if(files.has(name))return
  check(!/\.(html?|js|jsx|tsx|obj|m3u8?|ffconcat|sdp)$/i.test(name),'importare prima come clip o RVP '+name)
  local(root,name)
  files.add(name)
  if(scene&&name.endsWith('.json'))visit(json(root,name))
 }
 function visit(obj){
  if(!obj||typeof obj!=='object')return
  for(const [k,v] of Object.entries(obj)){
   if(k==='music'||(k==='ink'&&typeof v==='string'&&v.startsWith('#')))continue
   if(['scene','extends'].includes(k))add(v,true)
   else if(['midPose','photo','partMap','image','clip','performance','chain','ink','geometry'].includes(k))add(v)
   else if(k==='target'&&obj.scene!==undefined)add(v,true)
   else if(typeof v==='string'&&/\.(png|jpe?g|webp|gif|glb|rvp|mp4|mov|mkv|webm|wav|flac|mp3|m4a|svg|stl)$/i.test(v))add(v)
   else visit(v)
  }
 }
 for(const p of Object.values(d.pictures??{})){
  check(!p?.web&&!p?.library,'esportare prima i contenuti web come clip')
  add(p)
 }
 for(const s of d.shots??[]){
  check(!s.scene&&!s.behind,'usare particle_video per le scene 3D e clip per i pannelli')
 }
 if(d.photo)check(typeof d.photo==='string','photo richiede un file locale')
 for(const field of ['file','timing','voice'])add(d.music?.[field])
 visit(d)
 return [...files].sort()
}

// Bounded diagnostic capture. Await writes individually so one frame of RGBA is
// the only image in flight, even if encoding is slower than the GPU.
export async function processMedia(program,args,feed){
 const p=spawn(program,args,{stdio:[feed?'pipe':'ignore','pipe','pipe']})
 let out='',err='',startError
 p.stdout.on('data',data=>{if(out.length<2e6)out+=data})
 p.stderr.on('data',data=>err=(err+data).slice(-2000))
 p.on('error',e=>{startError=e})
 const closed=new Promise(resolve=>p.on('close',resolve))
 if(feed){
  p.stdin.on('error',()=>{})
  try{
   await feed(bytes=>new Promise((resolve,reject)=>p.stdin.write(bytes,e=>e?reject(e):resolve())))
   p.stdin.end()
  }catch(e){p.kill();await closed;throw startError??(err?Error(err):e)}
 }
 const code=await closed
 if(startError)throw startError
 check(code===0,path.basename(program)+' '+(err.trim()||'interrotto'))
 return out
}
export const ff=(args,feed)=>processMedia(ffmpegPath(),['-hide_banner','-nostdin','-v','error','-xerror','-n','-filter_threads','1',...args],feed)
export const input=['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi,wav,flac,mp3,aac,aiff,ogg,mpegts,mpeg,mp4,m4a,3gp,3g2,mj2']
export async function streams(file){
 return JSON.parse(await processMedia(ffprobePath(),['-v','error',...input,'-show_streams','-show_format','-of','json',file]))
}
export async function measure(file,kind){
 const info=await streams(file)
 const stream=info.streams.find(s=>s.codec_type===kind&&!s.disposition?.attached_pic)
 check(stream,'nessuna traccia '+kind+' in '+path.basename(file))
 const seconds=Number(stream.duration??info.format.duration)
 check(Number.isFinite(seconds)&&seconds>0,'durata non leggibile '+path.basename(file))
 check(!/2084|b67/.test(stream.color_transfer??''),'convertire prima il girato HDR in SDR')
 return {seconds,index:stream.index,codec:stream.codec_name}
}
