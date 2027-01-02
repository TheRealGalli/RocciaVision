// Encode directly from scene pixels. The only other encode is an in-pipe stress test.
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {pipeline} from 'node:stream/promises'
import {createHash} from 'node:crypto'
import {ffmpegPath} from './shared.js'
import {aac} from './sound.js'
import {reference,visibility,reviewReasons} from './point-visibility.js'

export function isReel({W,H,fps,frames},{quality='standard',from,to,instagram='auto'}={}){
  if(![true,false,'auto','on','off'].includes(instagram))throw Error('Use --instagram on or off')
  if(instagram===false||instagram==='off'||quality==='draft'||from!==undefined||to!==undefined)return false
  const allowed=W*16===H*9&&W>=720&&fps>=23&&fps<=60&&frames>=3*fps&&frames<=900*fps
  if(instagram===true||instagram==='on'){
    if(!allowed)throw Error('Instagram requires a complete vertical 9:16 film, width >=720, 23–60 fps, 3–900 seconds')
    return true
  }
  return allowed&&quality==='standard'
}

// A sequential, single-use queue. Each record is one count followed by signed
// marks in exactly the order sampled. The last RAM page doubles as the I/O buffer
// if a very long film exceeds the budget. The file lives in the export scratch dir.
export function referenceQueue(file,{words=65536,pages=32}={}){
  if(!Number.isInteger(words)||words<577||!Number.isInteger(pages)||pages<1)throw Error('Invalid reference page size')
  const memory=[],sizes=[]
  let page,used=0,fd,length=0,sealed=false
  function spill(){
    fd??=fs.openSync(file,'wx+',0o600)
    const bytes=Buffer.from(page.buffer,0,used*4)
    for(let i=0;i<bytes.length;){
      const n=fs.writeSync(fd,bytes,i,bytes.length-i)
      if(!n)throw Error('Incomplete reference write')
      i+=n
    }
    sizes.push(used)
  }
  function push(marks){
    if(sealed||marks.length>576)throw Error('Invalid Instagram reference')
    if(!page)page=new Int32Array(words)
    if(used+1+marks.length>words){
      if(memory.length<pages-1){
        memory.push(page.subarray(0,used))
        page=new Int32Array(words)
      }else spill()
      used=0
    }
    page[used++]=marks.length
    page.set(marks,used)
    used+=marks.length
    length++
  }
  function* blocks(){
    for(let i=0;i<memory.length;i++){
      yield memory[i]
      memory[i]=null
    }
    if(!page)return
    if(fd===undefined){yield page.subarray(0,used);return}
    spill()
    let offset=0
    for(const size of sizes){
      const bytes=Buffer.from(page.buffer,0,size*4)
      for(let i=0;i<bytes.length;){
        const n=fs.readSync(fd,bytes,i,bytes.length-i,offset+i)
        if(!n)throw Error('Incomplete reference read')
        i+=n
      }
      offset+=bytes.length
      yield page.subarray(0,size)
    }
  }
  function close(){
    sealed=true
    page=null
    memory.length=sizes.length=0
    if(fd!==undefined){fs.closeSync(fd);fd=undefined}
  }
  function* read(){
    if(sealed)throw Error('Instagram references already consumed')
    sealed=true
    try{
      for(const block of blocks()){
        for(let i=0;i<block.length;){
          const n=block[i++]
          if(n<0||n>576||i+n>block.length)throw Error('Invalid reference data')
          yield block.subarray(i,i+n)
          i+=n
        }
      }
    }finally{close()}
  }
  return {push,close,get length(){return length},[Symbol.iterator]:read}
}

function ff(args,signal){
  const child=spawn(ffmpegPath(),['-hide_banner','-v','error','-nostdin','-xerror','-filter_threads','1',...args],
    {stdio:['pipe','pipe','pipe'],signal})
  let log=''
  child.stderr.on('data',data=>{log=(log+data).slice(-2000)})
  // AbortSignal may emit error before the OS closes the process and its pipes.
  child.closed=new Promise(resolve=>child.once('close',resolve))
  child.done=new Promise((resolve,reject)=>{
    child.once('error',reject)
    child.once('close',code=>code===0?resolve():reject(Error('Instagram / ffmpeg: '+(log||code))))
  })
  return child
}

export async function inspectCompression(file,refs,{signal,onProgress}={}){
  signal?.throwIfAborted()
  const iterator=refs[Symbol.iterator]()
  const source=ff(['-protocol_whitelist','file','-threads','2','-f','mov','-i',file,'-map','0:V:0',
    '-vf','scale=720:1280:flags=lanczos,format=yuv420p','-fps_mode','passthrough',
    '-c:v','libx264','-preset','veryfast','-threads','2','-g','60','-b:v','2500k',
    '-maxrate','2500k','-minrate','2500k','-bufsize','2500k','-x264-params','nal-hrd=cbr:force-cfr=1',
    '-f','h264','pipe:1'],signal)
  source.stdin.end()
  const dec=ff(['-threads','1','-f','h264','-i','pipe:0','-an','-vf','scale=in_range=tv:out_range=full,format=gray',
    '-fps_mode','passthrough','-threads','1','-f','rawvideo','pipe:1'],signal)
  const audit=visibility(),frame=Buffer.allocUnsafe(720*1280)
  async function read(){
    let i=0,pos=0
    for await(const buf of dec.stdout){
      for(let j=0;j<buf.length;){
        const n=buf.copy(frame,pos,j,j+frame.length-pos)
        j+=n;pos+=n
        if(pos===frame.length){
          signal?.throwIfAborted()
          const {value,done}=iterator.next()
          if(done)throw Error('Extra frame after compression')
          audit.add(value,frame)
          i++
          pos=0
          onProgress?.(i/refs.length)
        }
      }
    }
    signal?.throwIfAborted()
    if(pos||i!==refs.length||!i||!iterator.next().done)throw Error('Incomplete compression check: '+i+'/'+refs.length)
  }
  const jobs=[source.done,dec.done,pipeline(source.stdout,dec.stdin),read()]
  try{
    await Promise.all(jobs)
    signal?.throwIfAborted()
    return audit.finish()
  }finally{
    if(!source.killed)source.kill()
    if(!dec.killed)dec.kill()
    dec.stdout.destroy()
    await Promise.allSettled([...jobs,source.closed,dec.closed])
    iterator.return?.()
  }
}

export async function renderInstagram(out,{W,H,fps,frames,pixels,onPixels,audio=[],copyAAC=false,onProgress,signal}){
  isReel({W,H,fps,frames},{instagram:true})
  const count=Math.round(frames*30/fps),seconds=count/30
  signal?.throwIfAborted()
  const sample=reference(W,H)
  const sound=audio.length?[...audio,...(copyAAC?['-c:a','copy','-bsf:a','setts=duration=min(DURATION\\,'+(count*1600)+'-PTS)']:[...aac(128),'-ar','48000','-ac','2'])]:['-an']
  const previous=fs.lstatSync(out+'.instagram.json',{throwIfNoEntry:false})
  if(previous&&!previous.isFile())throw Error('Invalid Instagram report destination')
  const folder=fs.mkdtempSync(path.join(path.dirname(out),'.reel-'))
  const refs=referenceQueue(path.join(folder,'points.tmp'))
  const video=path.join(folder,'film.mp4'),json=path.join(folder,'report.json')
  try{
    const child=ff(['-f','rawvideo','-pix_fmt','rgba','-s',W+'x'+H,'-framerate','30','-i','pipe:0',
      ...sound,'-vf','scale=1080:1920:flags=lanczos:out_range=tv:out_color_matrix=bt709,setsar=1,format=yuv420p',
      '-c:v','libx264','-profile:v','high','-threads','2','-preset','veryfast','-crf','16',
      '-maxrate','11500k','-bufsize','18000k','-g','60','-color_range','tv',
      '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-tag:v','avc1',
      '-t',String(seconds),'-movflags','+faststart',video],signal)
    async function* input(){
      for(let i=0;i<count;i++){
        signal?.throwIfAborted()
        const rgba=await pixels(i/30,i)
        onPixels?.(i+1,rgba,W,H)
        sample(rgba,refs)
        // Canvas / GPU storage can be reused as soon as the next frame is requested.
        yield Buffer.from(rgba)
        onProgress?.(.75*(i+1)/count)
      }
    }
    try{await Promise.all([child.done,pipeline(input(),child.stdin)])}
    finally{if(!child.killed)child.kill();await child.closed}
    const report=await inspectCompression(video,refs,{signal,onProgress:t=>onProgress?.(.75+.25*t)})
    const sha256=await fingerprint(video,signal)
    signal?.throwIfAborted()
    const instagram={schema:'roccia.instagram/1',...report,sha256,profile:'1080x1920/30 H.264 High SDR BT.709',
      report:path.basename(out)+'.instagram.json',source:{width:W,height:H,fps,frames}}
    fs.writeFileSync(json,JSON.stringify(instagram,null,2)+'\n')
    fs.renameSync(video,out)
    fs.renameSync(json,out+'.instagram.json')
    return {file:out,width:1080,height:1920,fps:30,seconds,frames:count,instagram}
  }finally{
    try{refs.close()}finally{fs.rmSync(folder,{recursive:true,force:true})}
  }
}

export function reelWarning(r){
  const q=r.instagram
  if(!q||q.status==='pass')return ''
  const times=q.ranges.map(x=>x.from+'–'+x.to+' s').join(', ')
  return 'Instagram · verifica visiva richiesta. '+(times?'Punti attenuati o persi a '+times+'. ':'')+q.advice
}

async function fingerprint(file,signal){
  const hash=createHash('sha256')
  for await(const part of fs.createReadStream(file,{signal}))hash.update(part)
  return hash.digest('hex')
}

// Delivery accepts external MP4s too. Only return bounded numeric fields from
// adjacent reports and recompute the decision instead of trusting arbitrary text.
export async function instagramCheck(file,frames){
  try{
    const name=file+'.instagram.json',stat=fs.lstatSync(name,{throwIfNoEntry:false})
    if(!stat)return
    if(!stat.isFile()||stat.size>32768)throw Error()
    const q=JSON.parse(fs.readFileSync(name,'utf8'))
    const {measured,probes,lost,faded,weakFrames}=q
    if(q.schema!=='roccia.instagram/1'||q.frames!==frames||
      ![measured,probes,lost,faded,weakFrames].every(n=>Number.isSafeInteger(n)&&n>=0)||
      measured>frames||weakFrames>measured||probes<measured||probes>measured*576||lost+faded>probes||
      !Array.isArray(q.ranges)||q.ranges.length>8||!!weakFrames!==!!q.ranges.length||
      q.sha256!==await fingerprint(file))throw Error()
    const ranges=q.ranges.map(({from,to})=>{
      if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to<=from||to>frames/30+.001)throw Error()
      return {from,to}
    })
    const reasons=reviewReasons(q),status=reasons.length?'review':'pass'
    if(status!==q.status)throw Error()
    const {localizedFrames,matchedContrastRatio}=q
    const result={status,reasons,frames,measured,probes,lost,faded,weakFrames,ranges}
    if(Number.isSafeInteger(localizedFrames)&&localizedFrames>=0&&localizedFrames<=weakFrames)
      result.localizedFrames=localizedFrames
    if(matchedContrastRatio===null||Number.isFinite(matchedContrastRatio)&&matchedContrastRatio>=0&&matchedContrastRatio<=1)
      result.matchedContrastRatio=matchedContrastRatio
    return result
  }catch{return {status:'review',reasons:['instagram-report-mismatch'],ranges:[]}}
}
