// A small provider-neutral reference kit. Never include a mix, project path,
// original model, stem, Blender source or the internal render recipe.
import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const run=promisify(execFile)

export async function makeReferenceKit(folder){
 const read=name=>{
  const f=path.join(folder,name)
  if(!fs.lstatSync(f).isFile())throw Error('Riferimento non valido '+name)
  return JSON.parse(fs.readFileSync(f,'utf8'))
 }
 const m=read('manifest.json')
 if(m.format!=='roccia-scene-set-1'||!m.controls?.length)return []
 const {width,height,fps,frames,camera,depthRange,sensorWidth,encoding}=m
 const entries=[]
 const controls=m.controls.map(({frame,time,files})=>{
  const output={}
  for(const [key,file] of Object.entries(files)){
   const basename=path.basename(file)
   if(!/^(rgb|depth|normal|mask)-[0-9]{4}\.png$/.test(basename)||!fs.lstatSync(path.join(folder,basename)).isFile())
    throw Error('Pass non valido')
   entries.push(basename)
   output[key]=basename
  }
  return {frame,time,files:output}
 })
 const kit={schema:'roccia.reference/1',width,height,fps,frames,
  axes:'Z up, metres. Frame 0 = 0 seconds. Lens and sensor in mm.',sensorWidth,
  direction:m.forms?{subject:m.forms.family,study:m.forms.scenes}:undefined,
  guide:'Use RGB for framing and appearance. Preserve object silhouettes, contacts, scale and occlusion across the camera path. Masks are instance IDs. Additional particle effects and music are not baked into these passes.',
  controls,camera,depthRange,encoding,objects:m.objects.map(({id,instance,mask})=>({id,instance,mask}))}
 const name='reference.json'
 fs.writeFileSync(path.join(folder,name),JSON.stringify(kit,null,2)+'\n',{flag:'wx'})
 const archive='riferimenti.zip'
 if(fs.lstatSync(path.join(folder,archive),{throwIfNoEntry:false}))throw Error('Archivio già presente')
 try{
  await run('zip',['-q','-X','-MM',archive,name,...entries],{cwd:folder,timeout:30000})
  return [name,archive]
 }catch(e){
  if(e.code!=='ENOENT')throw e
  return [name]
 }
}
