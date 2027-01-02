// Final delivery from one numbered silent export and one explicitly chosen
// project recording. The input descriptors stay open until publication.
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {ffmpegPath,ffprobePath} from '../shared.js'
import {withHeavyJob} from '../heavy.js'
import {openStore} from './storage.js'
import {verifyFilm} from './mp4-check.js'

const rate=48000
const formats=new Map(Object.entries({
  wav:'wav',flac:'flac',aif:'aiff',aiff:'aiff',mp3:'mp3',m4a:'mov',ogg:'ogg'
}))
const stat=file=>fs.lstatSync(file,{bigint:true,throwIfNoEntry:false})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
const unchanged=(a,b)=>same(a,b)&&a.ctimeNs===b.ctimeNs&&a.size===b.size&&b.nlink===1n
function check(value,error){
  if(!value)throw Error('soundtrack: '+error)
}

function audioFormat(file){
  check(typeof file==='string' && file.length<=512,'expected project audio')
  const parts=file.split('/')
  check(parts.length>=2 && parts.length<=17 && ['assets','audio'].includes(parts[0]) &&
    parts.every(p=>p.trim()===p && /^[^.~][^\\:\x00-\x1f\x7f]*$/u.test(p) &&
      !/[\\:\x00-\x1f\x7f]/.test(p)), 'use a local file in assets/ or audio/')
  const format=formats.get(path.posix.extname(file).slice(1).toLowerCase())
  check(format,'unsupported audio format')
  return format
}

function pin(dir){
  const before=stat(dir)
  check(before?.isDirectory(),'unsafe or missing directory')
  return ()=>check(same(before,stat(dir)),'directory changed')
}
function input(root,relative){
  let file=root
  const pins=[]
  const parts=relative.split('/')
  for(const [i,name] of parts.entries()){
    check(fs.readdirSync(file).includes(name),'missing file or incorrect case')
    file=path.join(file,name)
    if(i<parts.length-1)pins.push(pin(file))
  }
  const before=stat(file)
  check(before?.isFile() && before.nlink===1n && before.size>0n && before.size<=BigInt(Number.MAX_SAFE_INTEGER),
    'expected a nonempty regular file without links')
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
  const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
  const verify=()=>{
    for(const test of pins)test()
    check(unchanged(before,fs.fstatSync(fd,{bigint:true})) && unchanged(before,stat(file)),'media changed')
  }
  try{
    verify()
    return {fd,verify,bytes:Number(before.size),mtimeNs:String(before.mtimeNs)}
  }catch(error){fs.closeSync(fd);throw error}
}

// Pinned seekable descriptors, explicit demuxer and protocol. The demuxers
// cannot follow a playlist URL, probe a remote source or reopen the path.
function source(format,number){
  return ['-protocol_whitelist','fd','-f',format,'-fd',String(number),'-i','fd:']
}
async function run(command,args,cwd,files,signal){
  signal?.throwIfAborted()
  const child=spawn(command,args,{cwd,stdio:['ignore','pipe','pipe',...files],windowsHide:true})
  let output='',tail='',failure
  function stop(error){
    failure??=error
    if(child.pid && child.exitCode===null && child.signalCode===null)child.kill('SIGKILL')
  }
  const cancel=()=>stop(signal.reason)
  const timeout=setTimeout(()=>stop(Error('soundtrack: media command timed out')),300000)
  signal?.addEventListener('abort',cancel,{once:true})
  child.stdout.setEncoding('utf8').on('data',data=>{
    if(output.length+data.length>65536)stop(Error('soundtrack: unexpected probe output'))
    else output+=data
  })
  child.stderr.setEncoding('utf8').on('data',data=>{tail=(tail+data).slice(-600)})
  for(const emitter of [child,child.stdout,child.stderr])emitter.on('error',stop)
  try{
    const code=await new Promise(resolve=>child.once('close',resolve))
    signal?.throwIfAborted()
    if(failure)throw failure
    check(code===0,'media command failed (requires FFmpeg and ffprobe with fd support). '+tail.trim())
    return output
  }finally{
    clearTimeout(timeout)
    signal?.removeEventListener('abort',cancel)
  }
}

async function validate(probe,tmp,fd,video,samples,signal){
  const raw=await run(probe,['-v','error','-show_entries',
    'stream=codec_type,codec_name,duration_ts,time_base,nb_frames,width,height,sample_rate,start_pts',
    '-of','json',...source('mov',3)],tmp,[fd],signal)
  const {streams}=JSON.parse(raw)
  check(streams?.length===2,'expected one video and one audio stream')
  const [v,a]=streams
  const [num,den]=String(v.time_base).split('/').map(Number)
  check(v.codec_type==='video' && v.codec_name==='h264' && v.start_pts===0 &&
    v.width===video.width && v.height===video.height && Number(v.nb_frames)===video.frames &&
    Math.abs(v.duration_ts*num/den-video.seconds)<1e-8,'video clock or frame count changed')
  check(a.codec_type==='audio' && a.codec_name==='aac' && a.start_pts===0 &&
    Number(a.sample_rate)===rate && a.time_base==='1/'+rate && a.duration_ts===samples,
    'audio is too short or duration differs. Choose a longer recording or an earlier startSeconds')
}

// Use exclusive links, publishing the MP4 last so that a newly visible film
// already has its technical record. Existing films and orphaned records count.
function publish(folder,tmp,result,details,verify){
  const prefix=details.name+'-av-v'
  let last=0
  for(const entry of fs.readdirSync(folder)){
    const code=entry.slice(prefix.length)
    if(entry.startsWith(prefix) && /^\d{6}\.(mp4|json)$/.test(code))last=Math.max(last,Number(code.slice(0,6)))
  }
  check(last<999999,'numbering limit')
  const base=prefix+String(last+1).padStart(6,'0')
  const film=path.join(folder,base+'.mp4'),side=path.join(folder,base+'.json')
  const info=path.join(tmp,'record.json')
  const delivery={...result,file:'film/'+base+'.mp4',sidecar:'film/'+base+'.json'}
  verify()
  fs.writeFileSync(info,JSON.stringify({...details,delivery},null,2)+'\n',{mode:0o600,flag:'wx'})
  const identity=stat(info)
  try{
    verify()
    fs.linkSync(info,side)
    try{
      verify()
      fs.linkSync(path.join(tmp,'mix.mp4'),film)
    }catch(error){
      if(same(identity,stat(side)))fs.unlinkSync(side)
      throw error
    }
    return delivery
  }finally{
    if(same(identity,stat(info)))fs.unlinkSync(info)
  }
}

export async function soundtrack({project,name,exportNumber,audio,startSeconds=0},{signal}={}){
  check(Number.isSafeInteger(exportNumber)&&exportNumber>0&&exportNumber<=999999,'choose a numbered film receipt')
  check(Number.isFinite(startSeconds)&&startSeconds>=0&&startSeconds<=86400,'invalid startSeconds')
  const format=audioFormat(audio)
  const store=openStore(project,name)
  const root=store.dir,home=pin(path.dirname(root)),projectPin=pin(root)
  const record=await store.exportRecord(exportNumber)
  check(record.op==='film','choose a silent film receipt')
  const {revision,result}=record
  return withHeavyJob('soundtrack '+project,async()=>{
    signal?.throwIfAborted()
    home();projectPin()
    const codec=ffmpegPath(),probe=ffprobePath()
    const film=input(root,result.file)
    let sound,tmp,scratch,folderPin,out,identity
    try{
      check(film.bytes===result.bytes,'film size differs from receipt')
      const video=verifyFilm(film.fd,result)
      const samples=Math.round(video.seconds*rate),startSample=Math.round(startSeconds*rate)
      sound=input(root,audio)
      const folder=path.join(root,'film')
      if(!stat(folder))fs.mkdirSync(folder,{mode:0o700})
      folderPin=pin(folder)
      check(fs.readdirSync(root).includes('film'),'check film directory case')
      tmp=fs.mkdtempSync(path.join(folder,'.solid-'))
      scratch=pin(tmp)
      const test=()=>{home();projectPin();folderPin();scratch()}
      const verify=()=>{
        signal?.throwIfAborted()
        test();film.verify();sound.verify();out?.verify()
      }
      verify()
      const filter='aresample='+rate+',atrim=start_sample='+startSample+':end_sample='+(startSample+samples)+',asetpts=N/SR/TB'
      const file=path.join(tmp,'mix.mp4')
      try{
        await run(codec,['-nostdin','-v','error','-xerror','-n',...source('mov',3),...source(format,4),
          '-map','0:v:0','-map','1:a:0','-map_metadata','-1','-map_chapters','-1','-c:v','copy',
          '-filter_threads','1','-af',filter,'-c:a','aac','-b:a','256k','-ar',String(rate),'-ac','2',
          '-movie_timescale',String(rate),'-movflags','+faststart','-f','mp4','mix.mp4'],tmp,[film.fd,sound.fd],signal)
      }finally{test();identity=stat(file)}
      verify()
      out=input(tmp,'mix.mp4')
      await validate(probe,tmp,out.fd,video,samples,signal)
      verify()
      check(JSON.stringify(await store.exportRecord(exportNumber))===JSON.stringify(record),'receipt changed')
      const delivery={op:'soundtrack',revision,exportNumber,...video,fps:result.fps,bytes:out.bytes,
        audio,startSample,samples,sampleRate:rate,videoCopy:true}
      return publish(folder,tmp,delivery,{schema:'roccia.solids.soundtrack/1',name,sceneSha256:record.sceneSha256,
        video:{file:result.file,bytes:film.bytes,mtimeNs:film.mtimeNs},audio:{file:audio,bytes:sound.bytes,
          mtimeNs:sound.mtimeNs,startSeconds,codec:'aac',channels:2}},verify)
    }finally{
      for(const src of [out,sound,film])if(src)fs.closeSync(src.fd)
      if(scratch){
        home();projectPin();folderPin();scratch()
        const file=path.join(tmp,'mix.mp4')
        if(identity?.isFile() && same(identity,stat(file)))fs.unlinkSync(file)
        try{fs.rmdirSync(tmp)}catch(error){if(error.code!=='ENOTEMPTY')throw error}
      }
    }
  },{signal})
}
