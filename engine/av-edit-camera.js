// Plan at the original edit boundaries, before applying a preview range.
// Keep the camera inside the world. The native renderer still projects every
// point and evaluates the preceding subframe for motion blur.
import {particleCamera} from './particle-camera.js'
import {directAct} from './particle-score.js'
import {fn} from './formula.js'
import {check} from './av-edit-media.js'

function pose(options,previous){
 check(options&&typeof options==='object'&&!Array.isArray(options)&&
  !('easing' in options||'targetEnd' in options),'posa singola con target, senza targetEnd o easing')
 const {x,y,z,focus,...rest}=previous??{}
 const p=particleCamera('locked',{...rest,...(previous?{target:[x,y,z]}:{}),...options})
 check(Object.values(p).every(Number.isFinite),'usare valori singoli in ogni posa')
 return p
}

function pathPoints(s,{from,to}){
 check(!s.motion&&Array.isArray(s.path)&&s.path.length>=2&&s.path.length<=8,'path richiede da 2 a 8 pose')
 let last=-1
 return s.path.map(({frame,...options})=>{
  check(Number.isInteger(frame)&&frame>last&&from+frame<to,'path richiede frame locali crescenti')
  last=frame
  return {at:from+frame,p:pose(options)}
 })
}
function controls(points){
 const curves=Object.keys(points[0].p).map(k=>({target:'camera.'+k,easing:'pchip',time:'t',
  keys:points.map(({at,p})=>[at,p[k]])}))
 return directAct({},{curves}).camera
}
function anchor(s,item){
 if(s.camera==='path'){
  const points=pathPoints(s,item)
  if(points.at(-1).at<item.to-1)points.push({at:item.to-1,p:points.at(-1).p})
  return points
 }
 const camera=particleCamera(s.camera,s.motion)
 const sample=p=>Object.fromEntries(Object.entries(camera).map(([k,value])=>
  [k,typeof value==='number'?value:fn(value,['p'])(p)]))
 return [{at:item.from,p:sample(0)},...(item.frames>1?[{at:item.to-1,p:sample(1)}]:[])]
}

// One key per destination, one shared slope on either side of the edit.
// A PCHIP segment only needs its two endpoints and the adjacent keys. This
// also avoids invalidating the whole clip when a distant shot is modified.
export function connectCameras(shots,timeline){
 const tracks=[]
 for(let first=0;first<shots.length;first++){
  const initial=shots[first]
  check(initial.camera!=='continue','continue richiede prima una camera 3D esplicita')
  if(shots[first+1]?.camera!=='continue')continue
  check(initial.work&&initial.camera,'continue richiede prima una camera 3D esplicita')
  const points=anchor(initial,timeline[first]),ends=[points.length-1]
  let last=first
  while(shots[last+1]?.camera==='continue'){
   const s=shots[++last]
   check(s.work&&!s.clip,'continue richiede work')
   points.push({at:timeline[last].to-1,p:pose(s.motion??{},points.at(-1).p)})
   ends.push(points.length-1)
  }
  for(let i=first;i<=last;i++){
   const s=shots[i],j=i-first,end=ends[j]
   check(!s.bindings?.some(b=>String(b?.target).startsWith('camera.')),'collegare la camera con pose, senza bindings sulla camera')
   const keys=points.slice(j?Math.max(0,ends[j-1]-1):0,end+2)
   tracks[i]={camera:controls(keys),offset:timeline[i].from}
   const {turn,tilt,roll,distance,lens,x,y,z}=points[end].p
   timeline[i].cameraPath={firstShot:first,endFrame:points[end].at,turn,tilt,roll,distance,lens,target:[x,y,z]}
  }
  first=last
 }
 return tracks
}

export function direct(d,s,start,frames,fps,track){
 if(!s.camera&&s.bindings===undefined)return
 check(d.acts,'camera e bindings richiedono un video particle_video')
 if(s.bindings!==undefined)check(Array.isArray(s.bindings)&&s.bindings.length<=32,'massimo 32 bindings')
 if(s.camera||s.bindings?.some(b=>String(b?.target).startsWith('camera.'))){
  const layers=d.acts.flatMap(a=>Array.isArray(a.world)?a.world:[a.world])
  check(layers.every(l=>{const w=typeof l==='string'?l:l?.name;return w&&!['avatar','drawing','photo'].includes(w)}),'camera 3D disponibile solo sui mondi volumetrici')
 }
 let camera
 if(s.camera){
  const byFrame=!!track||s.camera==='path'
  camera=track?.camera??(byFrame?controls(pathPoints(s,{from:0,to:frames})):particleCamera(s.camera,s.motion))
  check(!Object.hasOwn(d.vars??{},'avEditProgress'),'avEditProgress già in uso')
  const localFrame='(T-'+start+')*'+fps
  const p=byFrame?localFrame+'+'+(track?.offset??0):frames===1?0:'clamp('+localFrame+'/'+(frames-1)+',0,1)'
  d.vars={...d.vars,avEditProgress:p}
  for(const [k,v] of Object.entries(camera))if(typeof v==='string')camera[k]=v.replace(byFrame?/\bt\b/g:/\bp\b/g,'avEditProgress')
 }
 d.acts=d.acts.map(a=>directAct(camera?{...a,camera}:a,{bindings:s.bindings}))
}
