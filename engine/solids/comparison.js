import {createCanvas,ImageData} from '@napi-rs/canvas'
import {normalizeScene} from './schema.js'
import {sceneAt,modelAt} from './motion.js'
import {validatePhoto} from './photo.js'
import {openStore} from './storage.js'
import {pixelDifference} from './difference.js'
import {renderPair} from './render.js'

function panel(left,right,a,b){
  const {width,height}=left
  const col=Math.max(136,width), top=28
  const canvas=createCanvas(2*col+2,height+top)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#100f0d'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.font='12px monospace'
  for(const [frame,meta,tag,x] of [[left,a,'A',0],[right,b,'B',col+2]]){
    const src=meta.name
    const n=Math.max(4,Math.floor((col-20)/8)-12)
    const short=src.length>n?src.slice(0,n)+'…':src
    ctx.fillStyle=x?'#ff791f':'#fff3c9'
    ctx.fillText(tag+'  '+short+'  v'+meta.revision,x+8,18,col-16)
    meta.origin=[x+Math.floor((col-width)/2),top]
    ctx.putImageData(new ImageData(frame.data,width,height),...meta.origin)
  }
  return canvas
}

// A and B share the time in seconds and the spatial sampling pattern. Neither
// endpoint passes through JPEG and no output or live preview is published.
export async function compare(scene,{name,revision,backend,project,against,cameraMode='match',seconds,grade,signal},previewSize){
  signal?.throwIfAborted()
  if(!against||typeof against!=='object'||Array.isArray(against)||!Object.hasOwn(against,'name')||
    Object.keys(against).some(k=>!['name','revision','grade'].includes(k)))
    throw Error('compare requires against with name, optional revision and grade')
  if(!['match','original'].includes(cameraMode))throw Error('invalid cameraMode')
  const store=openStore(project,against.name)
  const otherRevision=against.revision===undefined?(await store.list())[0]?.revision:against.revision
  if(otherRevision===undefined)throw Error('compare: no saved scene B')
  const other=normalizeScene(await store.load(otherRevision))
  if(seconds>other.duration)throw Error('compare: seconds exceed duration of B')
  const [w,h]=scene.size,[u,v]=other.size
  if(w*v!==u*h)throw Error('compare requires matching aspect ratios')
  const otherGrade=against.grade===undefined?grade:validatePhoto(against.grade)
  const size=previewSize(w<=u?scene.size:other.size)
  const shared={size,seed:scene.seed,samples:Math.min(2,scene.samples,other.samples)}
  const poseA=sceneAt(scene,seconds)
  let poseB,invalidCamera=false
  try { poseB=sceneAt(other,seconds) }
  catch(e) {
    if(cameraMode!=='match'||!(e instanceof RangeError && e.message.startsWith('camera @ ')))throw e
    // Use the shot from A even when B has a singular view at this instant.
    poseB=modelAt(other,seconds)
    invalidCamera=true
  }
  const camerasDiffer=invalidCamera||JSON.stringify(poseA.camera)!==JSON.stringify(poseB.camera)
  const camera=cameraMode==='match'?poseA.camera:poseB.camera
  const {left,right,...driver}=await renderPair({...poseA,...shared},{...poseB,...shared,camera},
    {backend,grade,otherGrade,signal})
  const a={name,revision,metrics:left.metrics}
  const b={name:against.name,revision:otherRevision,metrics:right.metrics}
  if(invalidCamera)b.invalidCamera=true
  const difference=pixelDifference(left,right)
  const canvas=panel(left,right,a,b)
  return {op:'compare',a,b,...driver,seconds,...shared,cameraMode,camerasDiffer,difference,canvas}
}
