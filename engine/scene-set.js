// A local, editable Blender set and the same camera in the native particle stage.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {makeReferenceKit} from './reference-kit.js'
import {blender} from './blender-shot.js'
import {checkProfile} from './scene-set-profiles.js'

const run=promisify(execFile)
const script=name=>fileURLToPath(new URL(name,import.meta.url))
const stat=f=>fs.lstatSync(f,{throwIfNoEntry:false})
const fail=message=>{throw Error('scene_set: '+message)}
const number=(minimum,maximum,type='number')=>({type,minimum,maximum})
const int=(lo,hi)=>number(lo,hi,'integer')
const list=(items,minItems,maxItems)=>({type:'array',items,minItems,maxItems})
const obj=(properties,...required)=>({type:'object',properties,required,additionalProperties:false})
const str=pattern=>({type:'string',pattern})
const xyz=list(number(-10000,10000),3,3)
const colour=str('^#[0-9A-Fa-f]{6}$')
const frame=int(0,899)
const shape={type:'string',enum:['box','cylinder','cone','sphere','torus','asset','extrude','lathe','sweep']}
const id=str('^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$')
const repeat=obj({count:int(2,2048),step:xyz,pivot:xyz,turn:number(-360,360)},'count')
const pose={id,at:xyz,rotate:xyz,repeat}
const group=obj(pose,'id')
const fit=obj({turn:number(-360,360),turnEnd:number(-360,360),tilt:number(-85,85),
  lens:number(10,200),margin:number(.01,.6)})
const object=obj({
  ...pose,shape,anchor:xyz,group:id,
  size:list(number(.001,10000),3,3),color:colour,metal:number(0,1),rough:number(0,1),
  segments:int(4,96),tube:number(.02,.95),top:number(0,1),density:number(.05,16),
  file:str('^assets/[a-zA-Z0-9][a-zA-Z0-9_. -]{0,120}\\.(glb|stl|GLB|STL)$'),
  profile:list(list(number(-10000,10000),2,2),2,128),depth:number(.001,10000),
  path:list(xyz,2,128),wavePath:{type:'boolean',description:'Route musical waves along a single sweep, up to 128 smoothed sections.'},loop:{type:'boolean',description:'Weld the sweep into a closed path. Use at least three stations and whole turns of twist.'},radius:number(.001,1000),smooth:int(0,4),
  twist:number(-720,720),endScale:number(.01,100),up:xyz,
  bevel:number(.0001,100),bevelSegments:int(1,6)
},'id','shape')
const camera=obj({frame,at:xyz,target:xyz,lens:number(10,200)},'frame','at','target')
const lamp=obj({at:xyz,target:xyz,power:number(.01,1e6),size:number(.01,1000),color:colour},'at','target','power')
const passes=['rgb','depth','normal','mask']
const controls=obj({
  frames:list(frame,1,24),passes:list({type:'string',enum:passes},1,4),
  samples:int(1,32),depth:list(number(0,1e5),2,2)
},'frames')
const detail=str('^[^\\x00-\\x1f]{3,512}$')
const scene=obj({silhouette:detail,motion:detail,origin:detail,return:detail,detail},
  'silhouette','motion','origin','return','detail')
const forms=obj({family:detail,scenes:list(scene,1,16)},'family','scenes')
export const sceneSetSchema=obj({
  name:str('^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$'),count:int(100,524288),
  objects:list(object,1,128),lights:list(lamp,1,12),world:colour,
  storage:{type:'string',enum:['raw','exact','compact']},
  fps:int(12,60),frames:int(1,900),width:int(64,1280),height:int(64,1280),
  camera:list(camera,1,16),fit,groups:list(group,1,64),controls,forms,focusShare:number(0,.9)
},'name','objects')

// Apply the same structural checks to direct CLI and MCP calls.
function validate(schema,x,key='recipe'){
  const bad=()=>fail('invalid '+key)
  switch(schema.type){
    case 'object':
      if(!x||typeof x!=='object'||Array.isArray(x))bad()
      for(const field of schema.required)if(!Object.hasOwn(x,field))fail('missing '+key+'.'+field)
      for(const field of Object.keys(x)){
        if(!Object.hasOwn(schema.properties,field))fail('unknown '+key+'.'+field)
        validate(schema.properties[field],x[field],key+'.'+field)
      }
      break
    case 'array':
      if(!Array.isArray(x)||x.length<schema.minItems||x.length>schema.maxItems)bad()
      for(let i=0;i<x.length;i++)validate(schema.items,x[i],key+'['+i+']')
      break
    case 'boolean':
      if(typeof x!=='boolean')bad()
      break
    case 'string':
      if(typeof x!=='string'||(schema.enum?!schema.enum.includes(x):!new RegExp(schema.pattern).test(x)))bad()
      break
    default:
      if(!Number.isFinite(x)||x<schema.minimum||x>schema.maximum||schema.type==='integer'&&!Number.isInteger(x))bad()
  }
}

function recipe(o){
  validate(sceneSetSchema,o)
  const cfg={fps:24,frames:96,width:512,height:640,count:131072,world:'#353b44',focusShare:.8,
    camera:[{frame:0,at:[2,-8,3],target:[0,0,1]}],
    lights:[{at:[-3,-4,6],target:[0,0,1],power:950,size:4,color:'#fff3df'},
      {at:[3,3,4],target:[0,0,1],power:700,size:3,color:'#cddfff'}],...structuredClone(o)}
  if(cfg.width%8||cfg.height%2)fail('use a width divisible by 8 and an even height')
  if(Math.max(cfg.width,cfg.height)*Math.ceil(256/Math.min(cfg.width,cfg.height))>2160)
    fail('use a less extreme aspect ratio for particle_video')
  if(o.camera&&o.fit)fail('choose fit or camera')
  if(!o.camera&&!o.fit&&(o.groups||o.objects.some(x=>x.profile||x.path)))cfg.fit={}
  if(cfg.fit){
    if(cfg.fit.turnEnd!==undefined&&cfg.frames<2)fail('moving fit needs at least two frames')
    if(Math.abs((cfg.fit.turnEnd??cfg.fit.turn??25)-(cfg.fit.turn??25))>180)fail('fit moves up to 180 degrees')
    delete cfg.camera
  }
  const ids=new Set(),groups=new Map(),used=new Set()
  let instances=0
  for(const item of [...(cfg.groups??[]),...cfg.objects]){
    if(ids.has(item.id))fail('duplicate id '+item.id)
    ids.add(item.id)
    const r=item.repeat
    if(r&&(!r.turn&&!r.step?.some(Boolean)||r.pivot&&!r.turn))fail('repeat needs a step or a turn, pivot needs turn')
    if(!item.shape){groups.set(item.id,r?.count??1);continue}
    if((item.shape==='asset')!==!!item.file)fail('use file only and always with shape asset')
    if(item.group){
      if(!groups.has(item.group))fail('unknown group '+item.group)
      used.add(item.group)
    }
    const copies=(r?.count??1)*(groups.get(item.group)??1)
    checkProfile(item,copies)
    instances+=copies
  }
  if(groups.size!==used.size)fail('each group needs at least one object')
  if(instances!==1&&cfg.objects.some(o=>o.wavePath))fail('wavePath needs one sweep without repeats')
  if(instances>2048)fail('at most 2048 instances')
  for(const light of cfg.lights)if(distance(light.at,light.target)<.001)fail('lamp at target')
  const c=cfg.controls
  if(c){
    c.passes??=passes
    c.samples??=4
    if(new Set(c.passes).size!==c.passes.length||c.frames.some((f,i)=>f>=cfg.frames||i&&f<=c.frames[i-1]))
      fail('choose distinct passes and increasing control frames within the shot')
    if(c.depth&&!(c.depth[0]<c.depth[1]))fail('depth needs [near, far]')
    const pixels=c.frames.length*cfg.width*cfg.height
    if(pixels>12e6||pixels*c.samples>64e6)fail('controls exceed 12 million pixels or 64 million samples')
  }
  return cfg
}
const delta=(a,b)=>a.map((v,i)=>v-b[i])
const distance=(a,b)=>Math.hypot(...delta(a,b))
const rad=Math.PI/180
function cameraTrack({camera,frames,fps,fit}){
  // Interpolate the same unwrapped spherical coordinates as particle_video.
  if(fit){
    const {turn=25,tilt=14,lens=45,turnEnd}=fit
    const view=(angle,frame)=>({frame,lens,target:[0,0,0],
      at:[Math.sin(angle*rad)*Math.cos(tilt*rad),-Math.cos(angle*rad)*Math.cos(tilt*rad),Math.sin(tilt*rad)]})
    camera=[view(turn,0)]
    if(turnEnd!==undefined)camera.push(view(turnEnd,frames-1))
  }
  let previous
  const keys=camera.map(({frame,at,target,lens=40},i)=>{
    if(frame>=frames||(i?frame<=previous.frame:frame!==0))fail('start camera at frame 0, then increase within the shot')
    const [x,y,z]=delta(at,target)
    if(Math.hypot(x,y)<.0001)fail('keep the camera off the vertical axis of its target')
    let turn=fit?(i?fit.turnEnd:fit.turn??25):Math.atan2(x,-y)/rad
    if(previous&&!fit)turn+=360*Math.round((previous.turn-turn)/360)
    const tilt=Math.atan2(z,Math.hypot(x,y))/rad
    return previous={frame,turn,tilt,lens,target,distance:distance(at,target)}
  })
  let k=0
  const track=Array.from({length:frames},(_,frame)=>{
    while(k+1<keys.length&&keys[k+1].frame<=frame)k++
    const a=keys[k],b=keys[k+1]??a,t=a===b?0:(frame-a.frame)/(b.frame-a.frame)
    const mix=(x,y)=>x+(y-x)*t*t*(3-2*t)
    const target=a.target.map((x,j)=>mix(x,b.target[j]))
    const turn=mix(a.turn,b.turn)*rad,tilt=mix(a.tilt,b.tilt)*rad,d=mix(a.distance,b.distance)
    const offset=[Math.sin(turn)*Math.cos(tilt),-Math.cos(turn)*Math.cos(tilt),Math.sin(tilt)]
    return {frame,time:frame/fps,at:offset.map((v,j)=>target[j]+d*v),target,lens:mix(a.lens,b.lens)}
  })
  return {keys,track}
}
function direction(cfg,keys,{center,scale},source){
  const {fps,frames,width,height,count}=cfg
  const fit=Math.max(1,Math.ceil(256/Math.min(width,height)))
  const w=width*fit,h=height*fit
  const video={size:[w,h],fps,duration:Math.max(1,frames/fps)}
  const fields=keys.map(({frame,target,distance,turn,tilt,lens})=>{
    const [x,y,z]=delta(target,center).map(v=>v*scale)
    return {time:frame/fps,x,y:z,z:-y,distance:distance*scale,focus:distance*scale,turn,tilt,
      lens:lens*1080*w/(36*Math.min(w,h))}
  })
  const curves=Object.keys(fields[0]).filter(k=>k!=='time').map(k=>({
    target:'camera.'+k,time:'t',easing:'smooth',
    keys:fields.length>1?fields.map(f=>[f.time,f[k]]):[[0,fields[0][k]],[1,fields[0][k]]]
  }))
  // The model shader has a single directional light. Match the first area
  // light's direction, leaving Blender's fill and reflections to the source.
  const [u,v,z]=delta(cfg.lights[0].at,cfg.lights[0].target)
  const set={light:Math.atan2(u,-v)/rad,high:Math.atan2(z,Math.hypot(u,v))/rad,
    bright:1.2,shine:.35,shade:.71,rim:.13,worldLight:1}
  const shot={source,count,camera:'locked',material:'original',effect:'still',curves,set,
    marks:{pixels:1,gain:1.75,size:.45},light:{exposure:1.15,glow:.14,whiteGlow:.015}}
  // Thin swept rings concentrate most samples into a small part of the
  // image. Leave room for specular highlights and music-driven waves.
  if(cfg.objects.every(item=>item.loop)){
    shot.set.bright=.27
    shot.marks.gain=.85
    shot.light.shoulder=1
  }
  return {video,direction:'manual',shots:[shot]}
}

async function invoke(command,args,cwd,timeout){
  try{
    await run(command,args,{cwd,timeout,killSignal:'SIGKILL',maxBuffer:4<<20,
      env:{...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'2',VECLIB_MAXIMUM_THREADS:'2'}})
  }catch(e){
    if(e.code==='ENOENT')fail('Blender not found. Set ROCCIA_BLENDER to its executable')
    if(e.killed)fail('local processing time limit exceeded')
    fail(([e.stdout,e.stderr].filter(Boolean).join('\n')||e.message).slice(-1000))
  }
}

let busy=false
export async function sceneSet(root,o={},{assetRoot=root}={}){
  const cfg=recipe(o),{keys,track}=cameraTrack(cfg)
  const projectValid=()=>[root,path.join(root,'assets'),path.join(root,'out')].every(d=>stat(d)?.isDirectory())
  if(!path.isAbsolute(root)||!projectValid())
    fail('choose an existing local project with real assets and out directories')
  const {name,count,width,height,frames,fps}=cfg
  const file='assets/'+name+'.rvp',folder='out/'+name
  const dest=path.join(root,folder),out=path.join(root,file)
  if(stat(dest)||stat(out))fail('output already exists, choose another name')
  const input=[...new Set(cfg.objects.map(x=>x.file).filter(Boolean))]
  if(input.length&&(!stat(assetRoot)?.isDirectory()||!stat(path.join(assetRoot,'assets'))?.isDirectory()))
    fail('choose a local project with a real assets directory')
  let bytes=0
  for(const f of input){
    const s=stat(path.join(assetRoot,f))
    if(!s?.isFile()||s.size>32e6||(bytes+=s.size)>64e6)fail('missing, linked or oversized asset '+f)
  }
  for(const d of [os.tmpdir(),root]){
    const disk=fs.statfsSync(d)
    if(disk.bavail*disk.bsize<bytes+384e6)fail('insufficient free disk space')
  }
  if(busy)fail('another set is running, retry when it finishes')
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rv-set-'))
  busy=true
  const created=[]
  let made=false
  try{
    const child=mode=>invoke(process.execPath,['--max-old-space-size=384',script('./scene-set-worker.js'),mode],tmp,90000)
    const save=(f,data)=>fs.writeFileSync(path.join(tmp,f),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
    const read=f=>JSON.parse(fs.readFileSync(path.join(tmp,f),'utf8'))
    const fitLights=!!cfg.fit&&!o.lights
    save('recipe.json',fitLights?{...cfg,lights:undefined}:cfg)
    save('runtime.json',{...cfg,fitLights})
    save('camera.json',track)
    if(input.length){
      for(const [i,f] of input.entries())fs.copyFileSync(path.join(assetRoot,f),path.join(tmp,'source-'+i+path.extname(f).toLowerCase()),fs.constants.COPYFILE_EXCL)
      await child('assets')
    }
    await invoke(blender(),['--background','--factory-startup','--disable-autoexec','--offline-mode',
      '--threads','2','--python-exit-code','1','--python',script('./scene-set.py'),'--',tmp],tmp,180000)
    await child('particles')
    const {parts,...pack}=read('pack.json'),report=read('report.json')
    report.objects=read('objects.json')
    if(cfg.fit){
      const {distance,center}=report.fit
      for(const row of track){
        row.at=row.at.map((x,i)=>center[i]+distance*x)
        row.target=center
      }
      for(const key of keys){key.target=center;key.distance=distance}
    }
    const controls=(cfg.controls?.frames??[]).map(frame=>({
      frame,time:frame/fps,files:Object.fromEntries(cfg.controls.passes.map(pass=>
        [pass,folder+'/'+pass+'-'+String(frame).padStart(4,'0')+'.png']))
    }))
    const files=controls.flatMap(row=>Object.values(row.files))
    for(const f of files){
      const png=fs.readFileSync(path.join(tmp,path.basename(f)))
      if(png.toString('ascii',1,4)!=='PNG'||png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height)fail('invalid reference '+f)
    }
    const direct=direction(cfg,keys,report.transform,file)
    if(cfg.objects[0].wavePath){
      const {pathLength,wavePath:points}=report.measures[0],loop=cfg.objects[0].loop??false
      Object.assign(direct.shots[0].set,{wavePath:{points,loop},wave:.3,
        waveSpeed:Math.max(1,Math.round(pathLength*report.transform.scale*(loop?.5:1)))})
    }
    const manifest=folder+'/manifest.json',blend=folder+'/set.blend',recipeFile=folder+'/recipe.json'
    const loops=report.measures.filter(m=>m.loop).map(({id,rings,pathLength,correctionDegrees,seamAxisError,nearOverlap})=>{
      if(nearOverlap)report.diagnostics.push(id+': possible overlap between sweep spans '+nearOverlap.spans.join(' and ')+'. Check spacing in 3D or reduce the section.')
      return {id,rings,pathLength,correctionDegrees,seamAxisError,...(nearOverlap?{nearOverlap}:{})}
    })
    const result={file,folder,manifest,blend,recipe:recipeFile,direct:folder+'/direct.json',
      ...(loops.length?{loops}:{}),
      ...pack,parts,instances:report.objects.length,triangles:report.triangles,
      ...(report.fit?{fit:report.fit}:{}),visibility:report.visibility,diagnostics:report.diagnostics,
      ...(cfg.forms?{forms:{film:name,...cfg.forms}}:{}),
      blender:report.blender,width,height,frames,fps,controls,shot:direct.shots[0],uploaded:false}
    save('direct.json',direct)
    save('manifest.json',{...result,...report,format:'roccia-scene-set-1',particleFormat:result.format,
      sources:input.length?read('sources.json'):[],camera:track,
      timebase:'frame 0 = Blender frame 1, seconds = frame/fps',
      axes:'Blender Z up, metres. Subtract center then map (x,y,z) to scale*(x,z,-y) for Vision.',
      encoding:{depth:'16 bit radial distance in metres. 0 background. 1 far, 65535 near. Clipped to depthRange.',
        normal:'RGB8 camera-space XYZ, +Z towards viewer, +Y up, black background.',
        mask:'RGB8 exact instance colours in objects[].mask, black background.'}})
    const kit=await makeReferenceKit(tmp)
    if(kit.length)result.references=kit.map(f=>folder+'/'+f)
    // Reserve without replacing a folder, publish only known files. Never remove unrelated entries.
    if(!projectValid())fail('project directories have changed')
    fs.mkdirSync(dest,{mode:0o700})
    made=true
    for(const f of [recipeFile,blend,...files,...(result.references??[]),result.direct,file,manifest]){
      const target=path.join(root,f)
      fs.copyFileSync(path.join(tmp,f===file?'model.rvp':path.basename(f)),target,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE)
      created.push(target)
    }
    return result
  }catch(e){
    for(const f of created.reverse())fs.rmSync(f,{force:true})
    if(made)try{fs.rmdirSync(dest)}catch{}
    throw e
  }finally{
    busy=false
    fs.rmSync(tmp,{force:true,recursive:true})
  }
}
