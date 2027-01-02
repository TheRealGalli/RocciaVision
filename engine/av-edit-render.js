// Closed, intra-only H.264 frames make every cached interval independently
// editable. The final assembly only copies packets, including at a partial cut.
import fs from 'node:fs'
import {checkpoint} from './studio-preview.js'
import {loadImage} from '@napi-rs/canvas'
import path from 'node:path'
import {rendererSignature,editCache} from './av-edit-cache.js'
import {openVideo} from './video.js'
import {openFilm} from './film.js'
import {aac} from './sound.js'
import {check,digest,fingerprint,local,ff,input,streams} from './av-edit-media.js'

function directory(parent,name){
 const dir=path.join(parent,name)
 try{fs.mkdirSync(dir)}catch(e){if(e.code!=='EEXIST')throw e}
 check(fs.lstatSync(dir).isDirectory(),'cartella non sicura '+name)
 return dir
}
const write=(file,data)=>fs.writeFileSync(file,data,{flag:'wx'})
const save=(file,data)=>write(file,JSON.stringify(data,null,2)+'\n')

async function verify(file,n,{fps,size:[w,h]},audio=false){
 const info=await streams(file),v=info.streams.find(s=>s.codec_type==='video'),a=info.streams.find(s=>s.codec_type==='audio')
 check(v?.codec_name==='h264'&&v.width===w&&v.height===h&&+v.nb_frames===n&&
   +v.start_time===0&&Math.abs(+v.duration-n/fps)<.00001&&v.avg_frame_rate===fps+'/1',
  'durata o frame inattesi in '+path.basename(file)+' · attesi '+n+' a '+fps+' fps, ottenuti '+v?.nb_frames+' a '+v?.avg_frame_rate)
 check(!!a===audio,'traccia audio inattesa o assente')
 if(a)check(+a.start_time===0&&+a.sample_rate===48000&&Math.abs(+a.duration-n/fps)<.001,
   'durata o avvio inattesi dopo la codifica audio ('+a.start_time+', '+a.duration+' s)')
 return {frames:+v.nb_frames,videoSeconds:+v.duration,...(a?{audioSeconds:+a.duration,audioCodec:a.codec_name}:{})}
}

async function encode(file,source,a,b,plan,getStage,root,live){
 const {fps,size:[w,h]}=plan,{item:s}=source
 const finish=['-an','-map_metadata','-1','-frames:v',String(b-a),'-pix_fmt','yuv420p',
  '-c:v','libx264','-preset','veryfast','-threads','2','-g','1','-qp','16',
  '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
  '-video_track_timescale',String(fps*1000),file]
 if(s.clip){
  // Normalize to the shot's fixed time base *before* selecting its local
  // range. Seeking to a nearby keyframe must never change cadence on a VFR clip.
  const crop=s.fit==='cover',fit=crop?'crop='+w+':'+h:'pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2:black'
  const vf=['settb=1/'+(fps*48000),'setpts=round((PTS-STARTPTS-'+s.start+'/TB)/'+s.speed+')',
   'fps='+fps+':start_time=0:round=up:eof_action=pass','trim=start_frame='+a+':end_frame='+b,
   'setpts=N/('+fps+'*TB)','scale='+w+':'+h+':force_original_aspect_ratio='+(crop?'increase':'decrease')+
    ':force_divisible_by=2:flags=lanczos:out_color_matrix=bt709:out_range=tv',fit,'setsar=1']
  await ff([...input,'-threads','2','-i',local(root,s.clip),'-map','0:'+source.index,'-vf',vf.join(','),...finish])
 }else{
  const stage=await getStage()
  await ff(['-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-framerate',String(fps),'-i','pipe:0',
   '-vf','scale=out_range=tv:out_color_matrix=bt709,format=yuv420p',...finish],async push=>{
    for(let i=a;i<b;i++){
     const t=s.start+i/fps
     const bytes=stage.pixels?await stage.pixels(t):(await stage.frame(t)).data()
     check(bytes.byteLength===w*h*4,'formato del fotogramma Vision non valido')
     live?.show(s.from+i-plan.range[0]+1,bytes,w,h)
     await push(bytes)
    }
   })
 }
 await verify(file,b-a,plan)
}

// The filename includes both the source key (directory) and the digest of
// the encoded content. Never trust a stale, incomplete or modified cache hit.
async function shotPieces(source,a,b,env){
 const {root,work,plan,cache,engine}=env,{item:s,d}=source
 const hashesHere=[]
 for(const file of source.files)hashesHere.push([file,await env.hash(file)])
 const renderer=!d?engine.clip:d.acts?engine.video:engine.film
 const key=digest([renderer,plan.size,plan.fps,d,hashesHere,s.start,s.speed,s.fit])
 const available=cache.find(key,a,b)
 available.sort((x,y)=>y.b-x.b||x.a-y.a||x.file.localeCompare(y.file))
 let stage=null
 const getStage=async()=>stage??=await (d.acts?openVideo(d,root):openFilm(d,root))
 try{
  let cursor=a
  while(cursor<b){
   const hit=available.find(r=>r.a<=cursor&&r.b>cursor)
   if(hit&&!await cache.use(hit)){
    available.splice(available.indexOf(hit),1)
    plan.warnings.push('Blocco cache alterato, ricalcolato dal sorgente.')
    continue
   }
   const end=hit?Math.min(b,hit.b):Math.min(b,cursor+plan.fps*10,...available.filter(r=>r.a>cursor).map(r=>r.a))
   const name='part-'+env.parts.length+'.mp4',out=path.join(work,name),n=end-cursor
   if(hit){
    if(cursor===hit.a&&end===hit.b)fs.copyFileSync(hit.file,out,fs.constants.COPYFILE_FICLONE|fs.constants.COPYFILE_EXCL)
    else{
     await ff([...input,'-ss',String((cursor-hit.a)/plan.fps),'-i',hit.file,'-frames:v',String(n),
      '-c:v','copy','-video_track_timescale',String(plan.fps*1000),out])
     await verify(out,n,plan)
    }
    plan.cache.reusedFrames+=n
   }else{
    await encode(out,source,cursor,end,plan,getStage,root,env.live)
    await cache.add(key,cursor,end,out)
    plan.cache.renderedFrames+=n
   }
   // Reused and imported clips bypass the Vision pixel stream. Sample
   // the last completed frame directly from the verified intra-only chunk.
   const frame=s.from+end-plan.range[0]
   if((hit||s.clip)&&env.live?.due(frame)){
    const jpg=path.join(work,name+'.jpg')
    try{
     await ff([...input,'-ss',String((n-1)/plan.fps),'-i',out,'-frames:v','1',
      '-vf','scale=768:768:force_original_aspect_ratio=decrease','-q:v','2',jpg])
     env.live.show(frame,await loadImage(fs.readFileSync(jpg)))
    }catch{} // A missed still must not prevent a verified edit from publishing.
   }
   env.parts.push({name,from:s.from+cursor,frames:n,key,reused:!!hit})
   cursor=end
  }
 }finally{await stage?.free?.()}
}

function audioArgs(root,plan,audio){
 if(!audio)return []
 const first=Math.round(plan.music.audioStart*48000),end=first+Math.round(plan.seconds*48000)
 return [...input,'-i',local(root,plan.music.file),'-map','1:'+audio.index,'-af',
  'aresample=48000,atrim=start_sample='+first+':end_sample='+end+',asetpts=N/SR/TB','-ac','2','-ar','48000']
}
async function remotion(env,product,sound){
 const {work,parts,plan}=env
 const assets=directory(product,'public')
 for(const p of parts)fs.copyFileSync(path.join(work,p.name),path.join(assets,p.name),fs.constants.COPYFILE_FICLONE|fs.constants.COPYFILE_EXCL)
 if(sound.length){
  const args=sound.slice(),map=args.indexOf('-map')+1
  args[map]=args[map].replace(/^1:/,'0:')
  const file=path.join(assets,'mix.wav')
  await ff([...args,'-c:a','pcm_s24le',file])
  check(Math.abs(+(await streams(file)).streams[0].duration-plan.seconds)<.00003,'durata del mix PCM inattesa')
 }
 const data=parts.map(p=>({src:p.name,from:p.from-plan.range[0],frames:p.frames}))
 // Only generated media names and integers go into executable source.
 const code=[
  "import React from 'react'",
  "import {AbsoluteFill, Audio, Composition, OffthreadVideo, Sequence, registerRoot, staticFile} from 'remotion'",
  'const clips = '+JSON.stringify(data,null,2),
  'export function VisionEdit() {',
  '  return <AbsoluteFill style={{backgroundColor:"black"}}>',
  '    {clips.map(c => <Sequence key={c.src} from={c.from} durationInFrames={c.frames}>',
  '      <OffthreadVideo muted src={staticFile(c.src)} />',
  '    </Sequence>)}',
  ...(sound.length?['    <Audio src={staticFile("mix.wav")} />']:[]),
  '  </AbsoluteFill>',
  '}',
  'const Root = () => <Composition id="VisionEdit" component={VisionEdit} fps={'+plan.fps+'} width={'+plan.size[0]+'} height={'+plan.size[1]+'} durationInFrames={'+plan.frames+'} />',
  'registerRoot(Root)',''
 ].join('\n')
 write(path.join(product,'index.jsx'),code)
}

async function mux(env,product,sound){
 const {work,parts,plan}=env,file=path.join(product,'edit.mp4')
 const list=path.join(work,'list.ffconcat')
 // AudioToolbox flushes complete AAC packets. Discard only packets wholly
 // beyond the presentation end and set the last displayed packet duration.
 const samples=Math.round(plan.seconds*48000)
 const trim="noise=drop='gte(pts,"+samples+")',setts=duration='min(DURATION,"+samples+"-PTS)'"
 // The concat demuxer works in microseconds. Round absolute boundaries
 // before subtraction to prevent a long run of short cuts accumulating drift.
 const micros=frame=>Math.round((frame-plan.range[0])*1e6/plan.fps)
 write(list,'ffconcat version 1.0\n'+parts.map(p=>{
  const us=micros(p.from+p.frames)-micros(p.from)
  return 'file '+p.name+'\nduration '+(us/1e6).toFixed(6)+'\n'
 }).join(''))
 await ff(['-protocol_whitelist','file','-f','concat','-safe','1','-i',list,
  ...sound,'-map','0:v:0','-c:v','copy',...(sound.length?[...aac(320),'-bsf:a',trim]:['-an']),
  '-map_metadata','-1','-movie_timescale','48000','-video_track_timescale',String(plan.fps*1000),
  '-movflags','+faststart',file])
 plan.verified=await verify(file,plan.frames,plan,!!sound.length)
}

// CLI and MCP share a cross-process render lock. Direct library users may
// still submit multiple projects to one process. Serialize each project.
const running=new Map()
export async function exportEdit(root,recipe,plan,prepared,audio){
 const previous=running.get(root)??Promise.resolve()
 const job=previous.catch(()=>{}).then(()=>publishEdit(root,recipe,plan,prepared,audio))
 running.set(root,job)
 try{return await job}finally{if(running.get(root)===job)running.delete(root)}
}
async function publishEdit(root,recipe,plan,prepared,audio){
 const out=directory(root,'out'),base=directory(out,'av-edit'),dest=path.join(base,plan.name)
 check(!fs.existsSync(dest),'nome già usato, scegliere un altro name')
 const work=fs.mkdtempSync(path.join(out,'.av-work-'))
 const live=plan.mode==='remotion'?null:checkpoint(root,plan.name,{
  frames:plan.range[1]-plan.range[0],fps:plan.fps,final:'out/av-edit/'+plan.name+'/edit.mp4'
 })
 try{
  const product=directory(work,'result')
  const [a,b]=plan.range
  const active=prepared.filter(({item})=>item.from<b&&item.to>a)
  // Mux, review, UI, recipes and cache policy do not change a silent frame.
  const encoder=digest([String(encode),String(ff),input,await ff(['-version']),process.version,process.arch,process.platform])
  const engine={clip:encoder}
  for(const kind of ['video','film'])if(active.some(p=>kind==='video'?p.d?.acts:p.d?.shots))
   engine[kind]=digest([encoder,rendererSignature(kind)])
  const cache=editCache(out,plan.cacheBytes,plan.warnings)
  plan.cacheStorage=cache.report
  const hashes=new Map(),sources=new Map()
  const stamp=file=>{
   const s=fs.statSync(local(root,file),{bigint:true})
   return [s.dev,s.ino,s.ctimeNs,s.size].join('/')
  }
  async function hash(file){
   if(!hashes.has(file)){
    sources.set(file,stamp(file))
    hashes.set(file,await fingerprint(local(root,file)))
   }
   return hashes.get(file)
  }
  const env={root,work,plan,engine,cache,hash,live,parts:[]}
  for(const file of [plan.music.file,plan.music.timing,...plan.timeline.filter(s=>s.work).map(s=>s.work+'.json')].filter(Boolean))
   await hash(file)
  plan.cache={renderedFrames:0,reusedFrames:0}
  for(const source of active){
   const {from,to}=source.item
   await shotPieces(source,Math.max(a,from)-from,Math.min(b,to)-from,env)
  }
  check(plan.cache.renderedFrames+plan.cache.reusedFrames===b-a,'intervallo incompleto')
  const sound=audioArgs(root,plan,audio)
  if(plan.mode==='remotion')await remotion(env,product,sound)
  else await mux(env,product,sound)
  const prefix='out/av-edit/'+plan.name+'/'
  if(recipe.review){
   const {reviewEdit}=await import('./av-review.js')
   const review=await reviewEdit(product,plan)
   plan.warnings.push(...review.notes)
   plan.review={video:prefix+'visione.mp4',poster:prefix+'copertina.jpg',report:prefix+'verifica.json',status:review.delivery.status}
  }
  for(const [file,before] of sources)
   check(before===stamp(file),'sorgente cambiata durante il render '+file)
  await cache.commit(new Set([...sources.keys()].map(file=>fs.realpathSync(local(root,file)))))
  plan.file=prefix+(plan.mode==='remotion'?'index.jsx':'edit.mp4')
  plan.manifest=prefix+'timeline.json'
  save(path.join(product,'timeline.json'),{schema:'roccia.av-edit/1',...plan,recipe,engine:digest(engine),renderers:engine,inputs:Object.fromEntries(hashes),parts:env.parts})
  // Exclusive mkdir also rejects a dangling symlink or another concurrent writer.
  fs.mkdirSync(dest)
  for(const entry of fs.readdirSync(product))fs.renameSync(path.join(product,entry),path.join(dest,entry))
  live?.finish(true)
  return plan
 }catch(error){live?.finish(false);throw error}
 finally{fs.rmSync(work,{force:true,recursive:true})}
}
