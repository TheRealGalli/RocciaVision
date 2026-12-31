// Optional local reader. A portable set of coordinates goes to the same
// calibration and expression code as hand-marked reference frames.
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {once} from 'node:events'
import {ffmpegPath} from './shared.js'
import {analyzeFaceReference} from './face-reference.js'
import {avatarRig} from './core/avatar-rig.js'

const avg=a=>[0,1].map(j=>a.reduce((s,p)=>s+p[j],0)/a.length)
const minBy=(a,f)=>a.reduce((p,q)=>f(q)<f(p)?q:p)
const x=p=>p[0],negX=p=>-x(p)
const round=t=>Math.round(t*100000)/100000
function points(r,size){
  if(r.error)throw new Error('Vision: '+r.error)
  if(r.count!==1)return null
  const [w,h]=size,side=Math.max(w,h)
  const region=k=>r[k].map(([x,y])=>[round(x*side+(w-side)/2),round(y*side+(h-side)/2)])
  const groups=['eye1','eye2','brow1','brow2','inner','outer','contour','nose'].map(region)
  if(groups.some(g=>g.length<2))return null
  const [a,b,c,d,inner,outer,contour,nose]=groups
  const [left,right]=[a,b].sort((a,b)=>x(avg(a))-x(avg(b)))
  const eyes=[minBy(left,x),minBy(right,negX)]
  const slope=(eyes[1][1]-eyes[0][1])/(x(eyes[1])-x(eyes[0]))
  if(!Number.isFinite(slope)||Math.abs(slope)>.4)return null
  const y=p=>p[1]-slope*x(p)
  // Intersect the contour at its centre so a tilted or asymmetrically lit
  // lip does not pull the seam towards a far corner.
  const gap=g=>{
    const mid=(x(minBy(g,x))+x(minBy(g,negX)))/2
    const cross=[]
    for(const [j,p] of g.entries()){
      const q=g[(j+1)%g.length]
      if((x(p)>mid)!==(x(q)>mid))cross.push([mid,round(p[1]+(q[1]-p[1])*(mid-x(p))/(x(q)-x(p)))])
    }
    const cut=cross.length>=2?cross:g
    return [minBy(cut,y),minBy(cut,p=>-y(p))]
  }
  const brows=[avg(c),avg(d)].sort((a,b)=>x(a)-x(b))
  const mouth=[minBy(outer,x),minBy(outer,negX),...gap(inner)]
  const neutral={eyes,lids:[...gap(left),...gap(right)],brows,mouth}
  return {size,neutral,chin:minBy(contour,p=>-y(p)),nose:avg(nose.slice(-2))}
}

export function fitCapture(raw,{size,fps=15,neutralAt=0}={}){
  if(size){
    const avatar=points(raw[0]??{},size)
    if(!avatar)throw new Error('face: one clear frontal face needed in the photo')
    avatarRig(avatar,...size)
    return {scene:{landmarks:avatar},face:{},warnings:['Estimated anchors. Inspect the lip seam, lids and nose before animation. Set glasses manually for frames.']}
  }
  const frames=[],missing=[]
  for(const [j,r] of raw.entries()){
    if(r.count>1)throw new Error('face: more than one face at '+round(j/fps)+' s. Crop to one performer.')
    const p=points(r,[640,640]),t=round(j/fps)
    if(p)frames.push({...p.neutral,t})
    else missing.push(t)
  }
  if(frames.length<2 || missing.length>raw.length*.15)throw new Error('face: too few clear frontal samples. Use a closer, steady shot.')
  if(neutralAt>=raw.length/fps)throw new Error('face: neutralAt is outside the clip')
  const {t,...neutral}=minBy(frames,f=>Math.abs(f.t-neutralAt))
  if(Math.abs(t-neutralAt)>1/fps)throw new Error('face: choose a visible neutral frame')
  const fit=analyzeFaceReference({neutral,frames,end:raw.length/fps})
  const warnings=[...fit.warnings.slice(0,3),'Review mouth contacts against the audio. The first neutral pose should have open eyes and closed lips.']
  if(missing.length)warnings.push('Missing samples are bridged. Check their times before rendering.')
  return {face:fit.face,warnings,capture:{seconds:round(raw.length/fps),fps,neutralAt:t,accepted:frames.length,missing}}
}

export async function captureFace(file,options={},size){
  return fitCapture(await measureFrames(file,options,size),{...options,size})
}

// Preserve the measured contours for recorded performances before any pose fitting.
export async function measureFrames(file,{from=0,seconds=4,fps=15,neutralAt=0}={},size){
  if(process.platform!=='darwin')throw new Error('face: local Vision capture requires macOS. Use reference for measured points.')
  if(![from,seconds,fps,neutralAt].every(Number.isFinite)||from<0||from>36000||seconds<=0||fps<5||fps>30||
     !Number.isInteger(fps)||Math.ceil(seconds*fps)>600||neutralAt<0||neutralAt>=seconds)
    throw new Error('face: use 5..30 fps, up to 600 samples and a neutralAt inside this excerpt')
  const tool=ffmpegPath(),folder=await mkdtemp(join(tmpdir(),'roccia-face-')),helper=join(folder,'landmarks')
  try{
    await promisify(execFile)('/usr/bin/clang',['-fobjc-arc','-framework','Foundation','-framework','Vision','-framework','CoreGraphics',
      fileURLToPath(new URL('./face-capture.m',import.meta.url)),'-o',helper],{timeout:30000})
    const scale='scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2'
    const args=['-nostdin','-v','error','-protocol_whitelist','file,pipe',...(size?[]:['-ss',String(from)]),'-i',file,
      '-an','-sn','-vf',size?scale:'fps='+fps+','+scale,'-frames:v',size?'1':String(Math.ceil(seconds*fps)),'-f','rawvideo','-pix_fmt','rgba','pipe:1']
    const reader=spawn(helper,[],{timeout:120000}),decoder=spawn(tool,args,{timeout:120000})
    let data='',message=''
    for(const child of [reader,decoder])child.stderr.on('data',d=>{message=(message+d).slice(-600)})
    reader.stdout.on('data',d=>{data+=d})
    try{
      const [[a],[b]]=await Promise.all([once(reader,'close'),once(decoder,'close'),pipeline(decoder.stdout,reader.stdin)])
      if(a!==0||b!==0)throw new Error('face: failed to decode or measure clip. '+message)
      return data.trim().split('\n').filter(Boolean).map(s=>JSON.parse(s))
    }finally{reader.kill();decoder.kill()}
  }finally{await rm(folder,{recursive:true,force:true})}
}
