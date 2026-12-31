// A recording is the authority for appearance and timing. Contours are
// observations indexed by frame. They never select a mouth or paint teeth.
import {measureFrames} from './face-capture.js'
import {probe} from './clip.js'
import {ffmpegPath} from './shared.js'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync,realpathSync,statSync} from 'node:fs'
import path from 'node:path'

const groups=['eye1','eye2','brow1','brow2','inner','outer','contour','nose']
const round=x=>Math.round(x*100000)/100000

const check=(v,msg)=>{if(!v)throw new Error('performance: '+msg)}
const asset=/^assets\/[a-zA-Z0-9_ .()-]+\.(mov|mp4|m4v|webm|mkv)$/i
export function fingerprint(file){
  const s=statSync(file)
  return [s.size,Math.round(s.mtimeMs)]
}
// Express continuous measurements in eye-centre distances after unrolling
// the face. Keep the two sides separate. Never quantise to expression labels.
export function movement(f,w,h){
  const px=([x,y])=>[x*w,y*h]
  const mean=a=>a.reduce((s,p)=>[s[0]+p[0]/a.length,s[1]+p[1]/a.length],[0,0])
  const [left,right]=[f.eye1,f.eye2].map(g=>mean(g.map(px))).sort((a,b)=>a[0]-b[0])
  const dx=right[0]-left[0],dy=right[1]-left[1],d=dx*dx+dy*dy
  if(d<1)return null
  const local=g=>g.map(px).map(([x,y])=>[(dx*(x-left[0])+dy*(y-left[1]))/d,(dx*(y-left[1])-dy*(x-left[0]))/d])
  const bounds=g=>{
    const a=local(g).sort((a,b)=>a[0]-b[0]),ys=a.map(p=>p[1])
    return {lo:a[0],hi:a.at(-1),height:Math.max(...ys)-Math.min(...ys),mid:mean(a)}
  }
  const sides=(a,b)=>[bounds(a),bounds(b)].sort((a,b)=>a.mid[0]-b.mid[0])
  const ou=bounds(f.outer),inside=bounds(f.inner)
  return {roll:round(Math.atan2(dy,dx)),scale:round(Math.sqrt(d)/w),
    lipWidth:round(ou.hi[0]-ou.lo[0]),opening:round(inside.height),
    corners:[ou.lo,ou.hi].map(p=>round(inside.mid[1]-p[1])),
    lids:sides(f.eye1,f.eye2).map(p=>round(p.height)),
    brows:sides(f.brow1,f.brow2).map(p=>round(-p.mid[1])),
    chin:round(Math.max(...local(f.contour).map(p=>p[1])))}
}
export function framePoints(r,w,h){
  if(r.error)throw new Error('Vision: '+r.error)
  if(r.count!==1)return {lost:r.count===0?'missing':'multiple'}
  // Invert the square letterbox used by the local reader.
  const scale=640/Math.max(w,h)
  const sw=Math.round(w*scale),sh=Math.round(h*scale)
  const x0=Math.floor((640-sw)/2),y0=Math.floor((640-sh)/2)
  if(groups.some(g=>!r[g]?.length))return {lost:'incomplete'}
  const keys=groups.concat(['pupil1','pupil2','noseEdge','midline'].filter(k=>r[k]?.length))
  const f=Object.fromEntries(keys.map(g=>[g,r[g].map(([x,y])=>[round((640*x-x0)/sw),round((640*y-y0)/sh)])]))
  f.motion=movement(f,w,h)
  return f
}
export function cutList(cuts,fps,duration){
  check(Number.isInteger(fps)&&fps>=12&&fps<=30,'choose a whole rate from 12 to 30 fps')
  check(Array.isArray(cuts)&&cuts.length&&cuts.length<=12,'choose 1 to 12 source intervals')
  let count=0
  const list=cuts.map(pair=>{
    check(Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite),'cuts are [from,to] in seconds')
    const [from,to]=pair,n=Math.floor((to-from)*fps+1e-6)
    check(from>=0&&to<=duration+1e-4&&n>=1,'interval outside the recording or shorter than one frame')
    const first=count
    count+=n
    return {from,first,n}
  })
  check(count>=fps&&count<=900*fps,'the edit must last 1 to 900 seconds')
  return list
}
export async function measurePerformance(file,relative,cuts,fps=30){
  check(asset.test(relative),'import one video under assets/')
  const info=await probe(file)
  check(!info.hdr,'use the SDR copy made during import')
  const sections=cutList(cuts,fps,info.seconds),frames=[]
  const track={format:'roccia-performance-1',clip:relative,source:fingerprint(file),size:[info.w,info.h],fps,sections,frames}
  for(const s of sections){
    for(let i=0;i<s.n;i+=540){
      const n=Math.min(540,s.n-i)
      // Use the very same sampling boundaries as the render, even on VFR footage.
      const raw=await measureFrames(file,{fps,from:s.from+i/fps,seconds:(n-.001)/fps})
      check(raw.length===n,'the decoder ended early. Shorten this cut by one frame.')
      for(const row of raw)frames.push(framePoints(row,info.w,info.h))
    }
  }
  check(frames.some(f=>!f.lost),'no single face detected. Check the framing and lighting.')
  return track
}
export function review(track){
  const {fps,frames,sections}=track
  const gaps=[]
  let valid=0,best=-1,wide=-1,open=-1,widest=-1
  const range=(points,k)=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]))
  for(const [i,f] of frames.entries()){
    if(f.lost){
      const prev=gaps.at(-1)
      if(prev?.end===i&&prev.reason===f.lost)prev.end++
      else gaps.push({first:i,end:i+1,reason:f.lost})
      continue
    }
    valid++
    const span=Math.max(.001,range(f.contour,0))
    const width=f.motion?.lipWidth??range(f.outer,0)/span,height=f.motion?.opening??range(f.inner,1)/span
    if(width>wide){wide=width;widest=i}
    if(height>best){best=height;open=i}
  }
  return {fps,frames:frames.length,measured:valid,seconds:round(frames.length/fps),sections,
    inspectSeconds:{open:round(open/fps),widest:round(widest/fps)},
    gapCount:gaps.length,gaps:gaps.slice(0,30).map(g=>({from:round(g.first/fps),to:round(g.end/fps),reason:g.reason}))}
}

function local(base,relative){
  const root=realpathSync(base)+path.sep,full=realpathSync(path.resolve(base,relative))
  check(full.startsWith(root),'file outside project')
  return full
}
export function loadPerformance(s,c){
  check(asset.test(s.clip)&&/^assets\/[\w-]+\.performance\.json$/.test(s.performance),'expected clip and measured track under assets/')
  check(Object.keys(s).every(k=>['clip','performance','cell','at','note','plate'].includes(k)),'use only clip, performance, cell, at and note')
  const file=local(c.base,s.clip),track=JSON.parse(readFileSync(local(c.base,s.performance),'utf8'))
  check(track.format==='roccia-performance-1'&&track.clip===s.clip&&track.source?.[0]===fingerprint(file)[0]&&track.source?.[1]===fingerprint(file)[1],'recording changed. Measure it again.')
  const {sections,frames,fps,size}=track
  check(size?.length===2&&size.every(v=>Number.isSafeInteger(v)&&v>0)&&Array.isArray(frames)&&Array.isArray(sections),'invalid track')
  const list=cutList(sections.map(s=>[s.from,s.from+s.n/fps]),fps,1e6)
  check(list.every((v,i)=>v.first===sections[i].first&&v.n===sections[i].n)&&frames.length===list.at(-1).first+list.at(-1).n,'inconsistent section boundaries')
  check(!c.fps||c.fps===fps,'keep the same fps as the measured recording')
  check(s.at===undefined||Number.isFinite(s.at)&&s.at>=0,'at must be nonnegative seconds')
  check(s.plate===undefined||typeof s.plate==='boolean','plate must be a boolean')
  check(s.cell===undefined||Number.isInteger(s.cell)&&s.cell>=4&&s.cell<=16,'choose a cell width from 4 to 16')
  return {track,file}
}

// Decode sequentially with one in-flight frame. Backward seeks reopen just
// the relevant sample block. No temporary movies or interpolation.
export function videoFrames(file,track,W,H,exactRate=false){
  const {fps,sections,frames}=track
  let child,stream,rest,position=-1,block=-1,error='',buffer=Buffer.allocUnsafe(W*H*4)
  function close(){
    if(child){child.stdout.destroy();child.kill('SIGKILL');child=null}
    stream=null;rest=null;position=-1;block=-1
  }
  function start(s,base){
    close()
    const offset=base-s.first,from=s.from+offset/fps
    const vf='fps='+fps+',scale='+W+':'+H+':force_original_aspect_ratio=decrease,pad='+W+':'+H+':(ow-iw)/2:(oh-ih)/2,setsar=1'
    child=spawn(ffmpegPath(),['-nostdin','-v','error','-protocol_whitelist','file,pipe','-ss',String(from),'-i',file,
      '-an','-sn','-vf',vf,'-frames:v',String(Math.min(s.n-offset,540-offset%540)),'-pix_fmt','rgba','-f','rawvideo','pipe:1'],{stdio:['ignore','pipe','pipe']})
    error=''
    child.stderr.on('data',d=>{error=(error+d).slice(-600)})
    child.on('error',e=>{error=e.message})
    stream=child.stdout[Symbol.asyncIterator]()
    block=base;position=base-1
  }
  async function get(i){
    check(Number.isInteger(i)&&i>=0&&i<frames.length,'time outside the edit')
    const s=sections.findLast(s=>s.first<=i),base=s.first+540*Math.floor((i-s.first)/540)
    if(exactRate){
      if(!child || i<position || i>position+12 || block<base || block>=base+540)start(s,i)
    }else if(base!==block||i<position)start(s,base)
    while(position<i){
      let used=0
      while(used<buffer.length){
        if(!rest?.length){
          const {value,done}=await stream.next()
          check(!done,'recording ended early. '+error)
          rest=value
        }
        const n=Math.min(rest.length,buffer.length-used)
        rest.copy(buffer,used,0,n);used+=n;rest=rest.subarray(n)
      }
      position++
    }
    return buffer
  }
  return {get,close}
}

// Keep source sound optional. Multiple excerpts are joined on the same
// frame boundaries as the pictures. No new audio is generated.
export async function cutAudio(file,track,dest){
  const graph=track.sections.map(({from,n},j)=>'[0:a:0]atrim=start='+from+':duration='+(n/track.fps)+',asetpts=PTS-STARTPTS[a'+j+']')
  graph.push(track.sections.map((_,j)=>'[a'+j+']').join('')+'concat=n='+track.sections.length+':v=0:a=1[out]')
  const child=spawn(ffmpegPath(),['-v','error','-nostdin','-n','-i',file,'-filter_complex',graph.join(';'),'-map','[out]','-c:a','flac',dest],{stdio:['ignore','ignore','pipe']})
  let error=''
  child.stderr.on('data',d=>{error=(error+d).slice(-400)})
  const [code]=await once(child,'close')
  check(code===0,'audio trim failed. '+error)
}
