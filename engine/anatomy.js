import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
const run=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url))
const cache=path.join(root,'.cache','acting')
const stamp=file=>{const s=fs.statSync(file,{throwIfNoEntry:false});return s?[s.size,Math.floor(s.mtimeMs)]:null}
const guide=path.join(root,'guides/anatomy.md')
const src=path.join(root,'native/anatomy.m'),script=path.join(root,'engine/anatomy-face.py')
const model=path.join(cache,'face_landmarker.task'),app=path.join(cache,'anatomy')
const py=path.join(cache,'venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
export function motionPaths(){
 return fs.readFileSync(guide,'utf8').split('\n').filter(l=>/^\| \w+ \| (bone|muscle|eye|mouth) \|/.test(l)).map(l=>{
   const [,name,group,pins,action]=l.split('|').map(v=>v.trim())
   const ids=pins.split(',').map(Number)
   if(ids.length<2||ids.some(i=>!Number.isInteger(i)||i<0||i>477))throw Error('Invalid guide '+name)
   return {name,group,ids,action,origin:'surface-proxy'}
 })
}
const regular=p=>fs.lstatSync(p,{throwIfNoEntry:false})?.isFile()
export async function analyzeImage(base,file){
 if(!/^assets\/[\w.-]+\.(png|jpe?g|webp)$/i.test(file)||!fs.lstatSync(path.join(base,'assets'))?.isDirectory())throw Error('Use an imported PNG, JPEG or WebP')
 const source=path.join(base,file)
 if(!regular(source))throw Error('Missing local photo')
 const useFace=!!stamp(py)&&!!stamp(model),usePose=process.platform==='darwin'
 const key=JSON.stringify([file,stamp(source),stamp(src),stamp(script),stamp(guide),stamp(model),useFace,usePose])
 const code=createHash('sha256').update(key).digest('hex').slice(0,14)
 const name='assets/'+path.basename(file).slice(0,62)+'-'+code+'.anatomy.json'
 const dest=path.join(base,name)
 const brief=(d,cached)=>({file:name,cached,detectors:d.detectors,faces:d.faces.length,body:d.bodies.length,hands:d.hands.length,animals:d.animals.length,paths:d.paths.length,notes:d.notes})
 if(regular(dest)){
   const d=JSON.parse(fs.readFileSync(dest))
   if(d.format!=='vision-anatomy-1'||d.key!==key)throw Error('Invalid anatomy file')
   if(!d.retry)return brief(d,true)
 }
 fs.mkdirSync(cache,{recursive:true})
 const d={format:'vision-anatomy-1',source:file,key,detectors:[],faces:[],hands:[],bodies:[],animals:[],paths:[],notes:[],coordinates:'upright normalized xy from top left. Face z estimated in image widths. Body and hand third value is confidence.'}
 if(useFace)try{
   const {stdout}=await run(py,['-I',script,source],{timeout:35000,maxBuffer:2e6,env:{...process.env,MPLCONFIGDIR:path.join(cache,'mpl')}})
   Object.assign(d,JSON.parse(stdout));d.detectors.push('mediapipe-face')
   if(d.faces.length)d.paths=motionPaths()
 }catch{d.notes.push('Face analysis failed');d.retry=true}
 else d.notes.push('Local face runtime unavailable')
 if(usePose)try{
   if(!regular(app)||stamp(app)[1]<stamp(src)[1]){
     const tmp=app+'-'+process.pid+'-'+Date.now()
     await run('/usr/bin/clang',['-O2','-fobjc-arc','-framework','Foundation','-framework','CoreGraphics','-framework','ImageIO','-framework','Vision',src,'-o',tmp],{timeout:40000})
     fs.renameSync(tmp,app)
   }
   const {stdout}=await run(app,[source],{timeout:45000,maxBuffer:2e6})
   const curves=JSON.parse(stdout)
   Object.assign(d,curves);d.detectors.push('vision-body','vision-hands')
   if(curves.animals)d.detectors.push('vision-animal')
 }catch{d.notes.push('Native pose analysis failed');d.retry=true}
 else d.notes.push('Native poses require macOS')
 if(!d.detectors.length)return {status:'unavailable',notes:d.notes}
 d.tags=['anatomy','anatomia',...(d.faces.length?['face','volto','occhi','muscoli','mandibola','labbra','zigomi']:[]),...(d.bodies.length?['corpo','body','scheletro']:[]),...(d.hands.length?['mani','mano','hand']:[]),...(d.animals.length?['animale','animal']:[])]
 const temp=fs.mkdtempSync(path.join(base,'assets','.anatomy-'))
 try{
  const tmp=path.join(temp,'report')
  fs.writeFileSync(tmp,JSON.stringify(d),{flag:'wx'})
  fs.renameSync(tmp,dest)
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
 return brief(d,false)
}
