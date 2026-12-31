// One GLB and one bounded shot. No networking, credentials, command strings or project scans.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'

const run=promisify(execFile)
const script=fileURLToPath(new URL('./blender-shot.py',import.meta.url))
const exclusive=fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE
const stat=f=>fs.lstatSync(f,{throwIfNoEntry:false})
function directory(p){
  if(!stat(p)?.isDirectory())throw Error('Use an existing project with real directories for assets and out')
  return p
}
function asset(root,name,pattern,max){
  if(typeof name!=='string'||!pattern.test(name))throw Error('Expected a local project file in assets/')
  const file=path.join(directory(path.join(root,'assets')),name.slice(7))
  const st=stat(file)
  if(!st?.isFile()||st.size>max)throw Error('Missing, linked or oversized asset')
  return file
}
function number(x,min,max,integer=false){
  if(!Number.isFinite(x)||x<min||x>max||integer&&!Number.isInteger(x))
    throw Error('Expected '+(integer?'an integer':'a number')+' between '+min+' and '+max)
  return x
}
function modelInfo(file){
  const fd=fs.openSync(file,'r'),header=Buffer.alloc(20)
  try {
    if(fs.readSync(fd,header)!==20||header.toString('ascii',0,4)!=='glTF'||header.readUInt32LE(4)!==2||
        header.readUInt32LE(8)!==fs.fstatSync(fd).size||header.toString('ascii',16,20)!=='JSON')throw Error('Expected GLB 2.0')
    const data=Buffer.alloc(number(header.readUInt32LE(12),2,16*1024*1024,true))
    if(fs.readSync(fd,data)!==data.length)throw Error('Incomplete GLB')
    const gltf=JSON.parse(data.toString('utf8'))
    if(!gltf.meshes?.length)throw Error('No meshes in GLB')
    for(const entry of [...(gltf.images||[]),...(gltf.buffers||[])])
      if(entry.uri!==undefined&&(typeof entry.uri!=='string'||!/^data:[^,]*;base64,/i.test(entry.uri)))
        throw Error('Only self-contained GLB files with embedded resources are supported')
    return {meshes:gltf.meshes.length,skins:gltf.skins?.length||0,animations:gltf.animations?.length||0}
  }finally{fs.closeSync(fd)}
}
export function shapeValues(root,{curves,aliases},time){
  return shapeTrack(directory(root),{curves,aliases},number(time,0,3600),1,1).shapes
}
function shapeTrack(root,{curves,aliases={}},time,rate,frames){
  if(curves===undefined){
    if(Object.keys(aliases).length)throw Error('aliases requires curves')
    return {shapes:{}}
  }
  const file=asset(root,curves,/^assets\/[^/\\:\0]+\.face-curves\.json$/,32*1024*1024)
  const {format,channels,rows,fps,from,to}=JSON.parse(fs.readFileSync(file,'utf8'))
  if(format!=='roccia-face-curves-1'||!Array.isArray(channels)||!channels.length||channels.length>52||
      !Array.isArray(rows)||!rows.length||!aliases||Array.isArray(aliases)||typeof aliases!=='object'||
      Object.keys(aliases).some(k=>!channels.includes(k)))throw Error('Invalid face curves or aliases')
  const names=new Set()
  const labels=channels.map(c=>{
    const target=Object.hasOwn(aliases,c)?aliases[c]:c
    if(typeof c!=='string'||!/^[a-zA-Z0-9_]{1,80}$/.test(c)||typeof target!=='string'||!target.trim()||
       target.length>128||/[\x00-\x1f]/.test(target)||names.has(target))throw Error('Invalid or duplicate shape key')
    names.add(target)
    return target
  })
  number(fps,1,240)
  const rowsOut=Array.from({length:frames},(_,frame)=>{
    const t=time+frame/rate,x=t*fps,i=Math.floor(x)
    if(i>=rows.length||(Number.isFinite(to)&&Number.isFinite(from)&&t>=to-from))throw Error('Requested time beyond face curve duration')
    const a=rows[i],b=rows[Math.min(i+1,rows.length-1)]
    if(!Array.isArray(a)||!Array.isArray(b)||a.length!==channels.length||b.length!==channels.length)throw Error('Invalid row width')
    return labels.map((_,j)=>number(a[j],0,1)*(1-(x-i))+number(b[j],0,1)*(x-i))
  })
  const shapes=Object.fromEntries(labels.map((label,j)=>[label,rowsOut[0][j]]))
  return frames===1?{shapes}:{shapes,track:{labels,rows:rowsOut.slice(1)}}
}
export function blender(){
  if(process.env.ROCCIA_BLENDER){
    if(!path.isAbsolute(process.env.ROCCIA_BLENDER))throw Error('Use an absolute ROCCIA_BLENDER path')
    return process.env.ROCCIA_BLENDER
  }
  const app='Applications/Blender.app/Contents/MacOS/Blender'
  return [path.join(os.homedir(),app),'/'+app].find(p=>fs.existsSync(p))||'blender'
}
async function digest(file){
  const hash=createHash('sha256')
  for await(const data of fs.createReadStream(file))hash.update(data)
  return hash.digest('hex')
}
export async function blenderShot(root,o={}){
  directory(root)
  const {mode='inspect',name,file,time=0,fps=30}=o
  if(!['inspect','frame','package'].includes(mode))throw Error('Use inspect, frame or package')
  if(mode!=='inspect'&&(typeof name!=='string'||!/^[a-zA-Z0-9][\w-]{0,60}$/.test(name)))throw Error('Provide a fresh name using letters, digits, _ or -')
  const src=asset(root,file,/^assets\/[^/\\:\0]+\.glb$/i,256*1024*1024)
  const info=modelInfo(src)
  const portable=mode==='package'
  const frames=number(o.frames??1,1,portable?240:1,true)
  const shot={
    format:'roccia-blender-shot-1',time:number(time,0,3600),fps:number(fps,1,120,true),
    width:number(o.width??(portable?1080:384),32,portable?4096:1080,true),
    height:number(o.height??(portable?1350:480),32,portable?4096:1350,true),
    samples:number(o.samples??(portable?64:4),1,portable?512:32,true),
    yaw:number(o.yaw??0,-360,360),pitch:number(o.pitch??4,-85,85),
    lens:number(o.lens??55,16,200),frames,...shapeTrack(root,o,time,fps,frames)
  }
  const out=mode==='inspect'?null:directory(path.join(root,'out'))
  const dest=out&&path.join(out,portable?name:name+'.png')
  if(dest&&stat(dest))throw Error('Output already exists. Use a new name')
  const disk=fs.statfsSync(out||os.tmpdir())
  if(disk.bavail*disk.bsize<fs.statSync(src).size+96*1024*1024)throw Error('Too little free space to stage Blender')
  const dir=portable?dest:fs.mkdtempSync(path.join(os.tmpdir(),'rv-shot-'))
  if(portable)fs.mkdirSync(dir,{mode:0o700})
  let keep=false
  try{
    const glb=path.join(dir,'model.glb'),runner=path.join(dir,'shot.py')
    fs.copyFileSync(src,glb,exclusive)
    fs.copyFileSync(script,runner,exclusive)
    shot.sha256=await digest(glb)
    fs.writeFileSync(path.join(dir,'shot.json'),JSON.stringify(shot,null,frames>1?0:2)+'\n',{flag:'wx'})
    if(portable){
      const prefix='cd /project/'+name+' && blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python shot.py -- '
      const {track,...summary}=shot
      keep=true
      return {mode,folder:dir,files:['model.glb','shot.py','shot.json'],model:info,shot:summary,uploaded:false,
        command:prefix+'frame gpu',
        ...(frames>1?{sequenceCommand:prefix+'sequence gpu',sequence:{pattern:'frames/%04d.png',start:1,end:frames,fps,duration:frames/fps}}:{}),
        next:'Review the selected GLB before any authorized transfer. Inspect first, verify frame.png and cost before a sequence.'}
    }
    const args=['--background','--factory-startup','--disable-autoexec','--python-exit-code','1','--python',runner,'--',mode,'cpu']
    let stdout
    try {
      stdout=(await run(blender(),args,{cwd:dir,timeout:180000,killSignal:'SIGKILL',maxBuffer:8*1024*1024})).stdout
    }catch(error){
      if(error.code==='ENOENT')throw Error('Blender not found. Set ROCCIA_BLENDER to its executable')
      if(error.killed)throw Error('Blender timed out')
      throw Error('Blender failed. '+[error.stdout,error.stderr].filter(Boolean).join('\n').slice(-650))
    }
    const line=stdout.split(/\r?\n/).findLast(l=>l.startsWith('RVSHOT '))
    if(!line)throw Error('Missing Blender shot report')
    const report=JSON.parse(line.slice(7))
    if(dest)fs.copyFileSync(path.join(dir,'frame.png'),dest,exclusive)
    return {mode,model:info,shot,report,...(dest?{file:'out/'+name+'.png'}:{})}
  }finally{
    if(!keep)fs.rmSync(dir,{force:true,recursive:true})
  }
}
