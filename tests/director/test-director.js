import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {writeGlb} from '../../engine/glb.js'
import {loadImage} from '@napi-rs/canvas'

const app=fileURLToPath(new URL('../../',import.meta.url))
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-director-')),root=path.join(home,'prova')
const env={...process.env,VISIONS_HOME:home,TMPDIR:home,ROCCIA_VISION_TOOLS:''}
function exec(args,input){
 const r=spawnSync(process.execPath,args,{cwd:app,env,input,encoding:'utf8',timeout:150000,maxBuffer:8*1024*1024})
 if(r.error)throw r.error
 assert.equal(r.status,0,r.stderr.slice(-500)+r.stdout.slice(0,160))
 return JSON.parse(r.stdout)
}
const rpc=(method,params={},file='mcp/director.js')=>exec([file],JSON.stringify({jsonrpc:'2.0',id:1,method,params})+'\n')
function tool(name,o,fail=false){
 const r=rpc('tools/call',{name,arguments:{project:'prova',...o}})
 assert.ok(r.result,r.error?.message)
 const [txt,img]=r.result.content
 assert.equal(r.result.isError,fail,txt.text.slice(0,450))
 if(fail)return txt.text
 const report=JSON.parse(txt.text)
 if(name==='vision_preview'){
  assert.equal(img.mimeType,'image/jpeg')
  assert.equal(report.written,false)
  assert.ok(report.frames.length&&report.frames.every(f=>f.coverage>=0&&f.coverage<=1))
  assert.ok(!txt.text.includes('canvas'))
  return {report,image:Buffer.from(img.data,'base64')}
 }
 return report
}
const files=()=>fs.readdirSync(root,{recursive:true}).sort().map(f=>{
 const pathName=path.join(root,f),s=fs.statSync(pathName)
 return s.isDirectory()?f:[f,s.mtimeMs,createHash('sha256').update(fs.readFileSync(pathName)).digest('hex')]
})
try{
 for(const dir of ['assets','versions','out'])fs.mkdirSync(path.join(root,dir),{recursive:true})
 const list=rpc('tools/list').result.tools
 const normal=rpc('tools/list',{},'mcp/server.js').result.tools
 assert.ok(list.length<normal.length)
 for(const n of ['asset','particles','rig_pair','vision_preview','visual_score','particle_pack','particle_video','av_score','job','song'])
  for(const scope of [normal,list])assert.ok(scope.find(t=>t.name===n))
 assert.ok(list.find(t=>t.name==='vision_preview').annotations.readOnlyHint)
 assert.equal(rpc('tools/call',{name:'write',arguments:{}}).error.code,-32602)
 console.log('Director tools and schema bytes',list.length,JSON.stringify(list).length,'standard',normal.length,JSON.stringify(normal).length)
 const source={path:path.join(app,'examples/models/corona.glb'),count:16384}
 const asset=tool('asset',{...source,storage:'exact'})
 assert.equal(asset.storage,'exact')
 const other=tool('asset',{...source,storage:'compact'})
 assert.notEqual(other.file,asset.file)
 assert.equal(other.storage,'compact')
 assert.equal(tool('asset',{...source,storage:'exact'}).reused,true)
 assert.ok(tool('particle_catalog',{kind:'effect'}).effect.elastic)
 const timing='assets/time.json',music={timing,version:'v2'}
 fs.writeFileSync(path.join(root,timing),JSON.stringify({schema:'roccia.timing/1',source:{version:'v2'},seconds:4,bpm:120,hits:{kick:[[.3,1],[1,.85],[2.5,1]]}}))
 if(process.env.ROCCIA_TEST_BLENDER==='1')fs.copyFileSync(source.path,path.join(root,'assets','original.glb'))
 const tether=tool('motion_rig',{name:'tether',count:4096,clock:'sequence',
   chains:[{name:'a',root:[-150,0,0],target:[150,0,0],lengths:[300],pole:[0,1,0]}],
   fibers:[{from:'a:0',to:'a:1',bend:[0,-25,0],physics:{drive:{signal:'voice',force:[0,800,400]}}}]})
 const glb=path.join(home,'lift.glb')
 fs.writeFileSync(glb,writeGlb({nodes:[{parent:-1,mesh:0,move:{
   t:{times:[0,.5,2,3],values:[[0,0,0],[0,1,0],[0,0,0],[0,0,0]]}}}],
   meshes:[{name:'fin',prims:[{pos:new Float32Array([-.5,0,0,.5,0,0,0,1,0]),
     nor:new Float32Array([0,0,1,0,0,1,0,0,1]),tri:[0,1,2],material:0}]}],materials:[{name:'fin'}]}))
 const sourceGLB=tool('asset',{path:glb,convert:false}).file
 const lift=tool('rig_pair',{source:sourceGLB,name:'lift',to:2,count:8192})
 assert.equal(lift.storage,'exact')
 assert.equal(lift.files.length,2)
 assert.equal(lift.shot.source,lift.shot.target)
 assert.ok(lift.midpoint.maxDeviation>449)
 const liftShot={...lift.shot,camera:'locked',set:{...lift.shot.set,bright:.1,twoSided:1}}
 const proof=tool('vision_preview',{recipe:{direction:'manual',video:{size:[320,400],duration:2,fps:24,hold:0},
   shots:[liftShot]},times:[0,.5,1.98,.5,1],side:320}).report
 const y=proof.frames.map(f=>f.center[1])
 assert.ok(y[0]-y[1]>.2&&y[2]-y[1]>.18,JSON.stringify(y))
 assert.equal(y[1],y[3])
 assert.ok(y[4]-y[1]>.05)
 assert.equal(proof.poseKeys[0].frame,12)
 const snap=tool('vision_preview',{recipe:{direction:'manual',video:{size:[320,400],duration:2,fps:24,hold:0,
   music:{timing:{hits:{kick:[.625]}}}},shots:[{...liftShot,cue:{at:liftShot.set.midAt,prefer:'kick'}}]},side:320}).report
 assert.equal(snap.poseKeys[0].frame,15)
 for(const i of [14,15,16])assert.ok(snap.times.includes(i/24))
 assert.ok(snap.frames.find(f=>f.time===15/24).center[1]<y[0]-.2)
 const action={name:'jump',music,size:[320,400],duration:4,fps:24,motifs:[{id:'fin',shot:liftShot}],
   cues:[{at:0,pose:'key',signal:'kick'},{at:2,pose:1,signal:'kick'}]}
 const scoreLift=tool('visual_score',action)
 const apex=scoreLift.timeline[0].pose
 assert.equal(apex.key,true)
 assert.equal(apex.to,.25)
 assert.equal(apex.frame,24)
 const contact=tool('vision_preview',{score:action,side:320}).report
 assert.deepEqual(contact.poseKeys,[{shot:0,layer:0,phase:.25,at:1,frame:24}])
 assert.ok(contact.frames.find(f=>f.time===1).center[1]<y[0]-.2)
 assert.ok(contact.frames.at(-1).center[1]>y[1]+.2)
 const before=files()
 assert.equal(tool('particle_pack',{file:asset.file}).sizes.compact,other.bytes)
 const take={kind:'vault',recipe:{storage:'exact'},count:4096,music,duration:3,size:[320,400]}
 const a=tool('vision_preview',{take,side:320,times:[0,1.3,1.3]})
 assert.equal(a.report.frames[2].delta,0)
 assert.equal((await loadImage(a.image)).width,768)
 const still={source:asset.file,count:16384,camera:'locked',effect:'still'}
 const change={direction:'manual',video:{size:[320,400],duration:4,fps:24},
   shots:[still,{...still,from:2,travel:{seconds:.8,before:.25},set:{turn:20}}]}
 const view=tool('vision_preview',{recipe:change,side:320}).report
 const frameNumbers=view.times.map(t=>Math.round(t*24))
 assert.ok(frameNumbers.length<=9)
 // 2.6 s is 62.4 frames. Check both sides, not just the nominal cue at 48.
 for(const frame of [48,62,63,64])assert.ok(frameNumbers.includes(frame))
 const vocal={source:asset.file,count:16384,camera:'locked',effect:'breath'}
 const voice={fps:4,values:[0,0,0,0,0,1,1,1,0,0,0,0,0,0,0,0]}
 const clip={direction:'manual',video:{size:[320,400],fps:24,duration:3,music:{start:.5,timing:{signals:{voice}}}},shots:[vocal]}
 const auto=tool('vision_preview',{recipe:clip,side:320}).report
 assert.ok(auto.frames.length<=9)
 assert.ok(auto.frames.some(f=>f.time>.8&&f.time<1.2&&f.elastic[0].peak>15))
 assert.ok(auto.frames.some(f=>f.time>1.5&&f.time<1.8))
 assert.equal(auto.frames[0].elastic,undefined)
 assert.ok(auto.frames.at(-1).elastic[0].peak<3)
 assert.ok(auto.warnings.every(w=>!w.includes('kick')))
 const line={...clip,shots:[{...tether.shot,camera:'locked'}]}
 const pulled=tool('vision_preview',{recipe:line,side:320}).report
 assert.ok(pulled.warnings.every(w=>!w.includes('kick')))
 assert.ok(pulled.frames.some(f=>f.time>.8&&f.time<1.2&&f.fibers[0].level>.99))
 assert.equal(pulled.frames.at(-1).fibers[0].level,0)
 const follow={...line.shots[0],from:1.4,travel:{seconds:.5},motion:{turn:20}}
 const crossed=tool('vision_preview',{recipe:{...line,shots:[...line.shots,follow]},side:320}).report
 assert.deepEqual(crossed.rigs.map(r=>[r.shot,r.first,r.last]),[[0,0,1],[1,0,1]])
 assert.ok(crossed.frames.length<=9)
 for(const frame of [39,40])assert.ok(crossed.frames.some(f=>Math.round(f.time*24)===frame))
 const quiet=tool('vision_preview',{recipe:{...line,video:{...line.video,music:{}}},times:[.8],side:320}).report
 assert.ok(quiet.warnings.some(w=>w.includes('signals.voice')))
 assert.equal(quiet.frames[0].fibers[0].level,0)
 const score={name:'torre',motifs:[{id:'regno',source:asset.file,meaning:'Attesa'}],music,cues:[{at:0,motif:'regno',intent:'reveal'}],duration:4}
 const b=tool('vision_preview',{score,side:320,times:[.6,2]})
 const {recipe}=tool('visual_score',score)
 const c=tool('vision_preview',{recipe,side:320,times:[.6,2]})
 assert.ok(c.image.equals(b.image))
 const input={take:{...take,kind:'rig',recipe:undefined},side:320,times:[.5]}
 const file=path.join(home,'call.json')
 fs.writeFileSync(file,JSON.stringify(input))
 assert.equal(exec(['visions.js','vision_preview','prova',file]).frames.length,1)
 assert.match(tool('vision_preview',{score,take},true),/exactly one/)
 assert.match(tool('vision_preview',{take:{...take,mode:'render'}},true),/omit/)
 assert.match(tool('vision_preview',{take,times:[20]},true),/before the end/)
 assert.match(tool('vision_preview',{take:{...take,music:{...music,timing:'../secret.json'}}},true),/timing/)
 if(process.env.ROCCIA_TEST_BLENDER==='1'){
  const recipe={fit:{turn:-32,turnEnd:25,tilt:21,margin:.1},storage:'compact',objects:[
    {id:'gioiello',shape:'asset',file:'assets/original.glb',size:[2.2,2.2,1.6],metal:.8},
    {id:'base',shape:'lathe',profile:[[.8,-1.7],[.85,-1.5],[.45,-1.35],[.4,-1.05]],bevel:.025,color:'#981324'}]}
  const shot={effect:'vortex',set:{bright:.67,elastic:{twist:1000,volume:.9}},
   marks:{pixels:1,gain:.85,size:.45},light:{exposure:.72,shoulder:.66}}
  const cfg={kind:'set',count:32768,size:[448,560],music,duration:3,recipe,shot}
  const {report}=tool('vision_preview',{take:cfg,times:[.3,1.18,2.69],side:360})
  assert.equal(report.fieldBytes,23360)
  assert.ok(report.frames[1].elastic[0].minJacobian>0)
  assert.ok(report.frames.every(f=>f.clipped<.025&&!f.touched.length&&f.coverage>.05))
  const crossing={id:'eight',shape:'sweep',loop:true,radius:.05,path:[[-1,-1,0],[1,1,0],[-1,1,0],[1,-1,0]]}
  const loopProof=tool('vision_preview',{take:{kind:'set',count:8192,size:[320,400],duration:2,
    recipe:{objects:[crossing],fit:{tilt:55}}},times:[.5],side:320}).report
  assert.ok(loopProof.warnings.some(w=>w.includes('eight: possible overlap')))
  assert.ok(loopProof.loops[0].nearOverlap.distance<1e-5)
  console.log('Blender asset and profile to vortex on GPU OK')
 }
 assert.deepEqual(files(),before)
 assert.ok(!fs.readdirSync(home).some(f=>f.startsWith('vision-preview-')))
 const saved=tool('particle_video',recipe)
 assert.equal(saved.frames,96)
 console.log('Director MCP OK · asset, packing, preview of vault/rig/score, replay, CLI, cleanup and native save')
}finally{fs.rmSync(home,{recursive:true,force:true})}
