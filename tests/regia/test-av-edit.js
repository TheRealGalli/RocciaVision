import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {ffmpegPath,ffprobePath} from '../../engine/shared.js'
import {editCache,rendererSignature,defaultCacheBytes} from '../../engine/av-edit-cache.js'
import {avEdit} from '../../engine/av-edit.js'
import {avScore} from '../../engine/av-score.js'
import {ff,fingerprint} from '../../engine/av-edit-media.js'
import {closeChip} from '../../engine/video.js'
import {particles,inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'av edit test-')),root=path.join(home,'progetto')
const full=f=>path.join(root,f),write=(f,v)=>fs.writeFileSync(full(f),JSON.stringify(v))
const shot='assets/scala.mp4',mix='assets/misura.wav',timing='assets/timing.json'
const run=o=>avEdit(root,o),frames=file=>execFileSync(ffmpegPath(),['-v','error','-i',full(file),'-an','-f','framemd5','-'],
 {encoding:'utf8'}).trim().split('\n').filter(l=>!l.startsWith('#')).map(l=>l.split(',').at(-1).trim())
function impulse(file,at){
 const out=execFileSync(ffmpegPath(),['-v','error','-i',full(file),'-vn','-ac','1','-ar','48000','-f','f32le','-'])
 const values=new Float32Array(out.buffer,out.byteOffset,out.length/4)
 let peak=0
 for(let i=1;i<values.length;i++)if(Math.abs(values[i])>Math.abs(values[peak]))peak=i
 assert(Math.abs(values[peak])>.15&&Math.abs(peak-at)<=2,'picco '+peak+' atteso '+at)
}
async function cacheChecks(){
 const out=full('isolata')
 fs.mkdirSync(out)
 const owned=path.join(out,'.av-cache','frames-v2')
 const add=async(cache,letter,size=100)=>{
  const file=path.join(out,letter)
  fs.writeFileSync(file,Buffer.alloc(size,letter))
  await cache.add(letter.repeat(64),0,1,file)
 }
 const lookup=(cache,letter)=>cache.find(letter.repeat(64),0,1)[0]
 const open=(limit=200)=>editCache(out,limit,[])
 const initial=open()
 await add(initial,'a');await add(initial,'b')
 await initial.commit()
 assert.equal(initial.report.bytes,200)
 const next=open()
 const a=lookup(next,'a'),b=lookup(next,'b')
 assert(await next.use(a))
 await add(next,'c')
 await next.commit()
 assert.equal(next.report.evictedBytes,100)
 assert(!fs.existsSync(b.file)&&fs.existsSync(a.file))
 const after=open()
 const c=lookup(after,'c')
 assert(await after.use(c))
 const extra=path.join(owned,'originale.mp4'),legacy=path.join(out,'.av-cache','blocco-06.mp4')
 fs.writeFileSync(extra,'X')
 fs.writeFileSync(legacy,'V')
 fs.symlinkSync(legacy,path.join(owned,'link'))
 fs.linkSync(c.file,path.join(owned,'copia'))
 fs.writeFileSync(a.file,Buffer.alloc(100,'z'))
 const damaged=open(1)
 assert.equal(await damaged.use(lookup(damaged,'a')),false)
 await damaged.commit()
 assert.equal(damaged.report.evictedBlocks,0)
 assert(damaged.report.protectedFiles>=4)
 for(const file of [extra,legacy,a.file,c.file,path.join(owned,'copia')])assert(fs.existsSync(file))
 assert.equal(fs.readFileSync(legacy,'utf8'),'V')
 const original=path.join(owned,'.roccia-av-frames-v2')
 fs.renameSync(original,original+'.old')
 assert(!open().report.enabled)
 assert.equal(fs.readFileSync(extra,'utf8'),'X')

 // Isolated fixture. Editing a control panel cannot evict native frames.
 const fixture=full('moduli')
 fs.mkdirSync(fixture)
 const set=(name,body)=>fs.writeFileSync(path.join(fixture,name),body)
 set('video.js',"import {draw} from './stage.js'")
 set('stage.js','export const draw=1')
 set('regia.js','export const gui=1')
 const before=rendererSignature('video',fixture)
 set('regia.js','export const gui=2')
 assert.equal(before,rendererSignature('video',fixture))
 set('stage.js','export const draw=2')
 assert.notEqual(before,rendererSignature('video',fixture))
}
try{
 fs.mkdirSync(full('assets'),{recursive:true})
 await cacheChecks()
 await ff(['-f','lavfi','-i','testsrc2=s=160x96:r=24:d=2','-an','-threads','2','-c:v','libx264',full(shot)])
 // One sample, not a song. Check the decoded offset as well as container duration.
 await ff(['-f','lavfi','-i',"aevalsrc='if(eq(n,36000),0.8,0)':s=48000:d=3",full(mix)])
 const t={schema:'roccia.timing/1',seconds:3,bpm:120,offset:.25,source:{version:'v2',sound:mix},
  hits:{kick:[[.25,1],[.753,1]]},sections:[{name:'parte',from:.25,to:1.25}]}
 write(timing,t)
 const music={file:mix,timing,version:'v2',start:.25}
 const recipe={name:'prova',size:[160,96],fps:24,music,shots:[
  {clip:shot,until:{hit:'kick',index:1}},{clip:shot,start:1,until:{section:'parte',end:true},fit:'contain',speed:.5}]}
 const orig=await fingerprint(full(shot))
 const plan=await run(recipe)
 assert.equal(plan.frames,24)
 assert.equal(plan.cacheBytes,defaultCacheBytes)
 assert.deepEqual(plan.timeline.map(s=>s.to),[12,24])
 assert.equal(plan.timeline[0].driftMs,-3)
 assert(!fs.existsSync(full('out')))
 const wrong=(options,re)=>assert.rejects(run({...recipe,...options}),re)
 await wrong({range:[8,8]},/range/)
 await wrong({cacheBytes:-1},/cacheBytes/)
 await wrong({music:{...music,version:'v3'}},/version/)
 await wrong({shots:[{clip:shot,frames:50}]},/breve/)
 await wrong({shots:[{clip:shot,camera:'dolly',frames:1}]},/3D/)
 await wrong({shots:[{clip:'../outside.mp4',frames:8}]},/percorso/)
 await wrong({shots:[{clip:shot,until:{beat:0}}]},/ordine/)
 await wrong({name:'../unsafe'},/nome/)
 fs.symlinkSync(home,full('out'))
 await wrong({mode:'render'},/cartella/)
 fs.unlinkSync(full('out'))
 const part=await run({...recipe,mode:'render',range:[5,17]})
 assert.equal(part.cache.renderedFrames,12)
 assert(part.cacheStorage.writtenBytes>0&&part.cacheStorage.blocks===2)
 assert.equal(part.verified.audioSeconds,.5)
 impulse(part.file,14000)
 const before=await fingerprint(full(part.file))
 await wrong({mode:'render'},/già usato/)
 assert.equal(await fingerprint(full(part.file)),before)
 const movie=await run({...recipe,mode:'render',name:'intero'})
 assert.deepEqual(movie.cache,{renderedFrames:12,reusedFrames:12})
 if(process.env.ROCCIA_AUTO_PREVIEW!=='0'){
  const receipt=JSON.parse(fs.readFileSync(full('studio/vision-live.json')))
  assert.equal(receipt.phase,'ready')
  assert.equal(receipt.final,movie.file)
  assert.equal(receipt.frames,24)
  assert.equal(receipt.size,fs.statSync(full('studio/vision-live.jpg')).size)
 }
 const rows=frames(movie.file)
 assert.equal(rows.length,24)
 assert.equal(new Set(rows.slice(0,12)).size,12)
 for(let f=12;f<24;f+=2)assert.equal(rows[f],rows[f+1])
 assert.deepEqual(rows.slice(5,17),frames(part.file))
 impulse(movie.file,24000)
 const times=execFileSync(ffprobePath(),['-v','error','-select_streams','v','-of','csv=p=0','-show_entries','packet=pts_time',full(movie.file)],{encoding:'utf8'})
 times.trim().split('\n').forEach((v,i)=>assert(Math.abs(+v-i/24)<.000001))
 const trimmed=await run({...recipe,mode:'render',name:'estratto',range:[7,21]})
 assert.deepEqual(trimmed.cache,{renderedFrames:0,reusedFrames:14})
 assert.deepEqual(frames(trimmed.file),rows.slice(7,21))
 const rem=await run({...recipe,mode:'remotion',name:'scambio',range:[7,21]})
 const jsx=fs.readFileSync(full(rem.file),'utf8')
 assert(jsx.includes('durationInFrames={14}')&&jsx.includes('OffthreadVideo')&&!jsx.includes(root))
 const esbuild=await import('esbuild').catch(()=>null)
 if(esbuild)esbuild.transformSync(jsx,{loader:'jsx',format:'esm'})
 impulse('out/av-edit/scambio/public/mix.wav',10000)
 assert.equal(await fingerprint(full(shot)),orig)
 const dry=await run({...recipe,mode:'render',name:'senza-cache',cacheBytes:0,range:[7,9]})
 assert.equal(dry.cacheStorage.enabled,false)
 assert.equal(dry.cache.reusedFrames,0)
 assert.deepEqual(frames(dry.file),rows.slice(7,9))
 const tiny=await run({...recipe,mode:'render',name:'corto',cacheBytes:1,range:[7,9]})
 assert.equal(tiny.cacheStorage.bytes,0)
 assert.equal(tiny.cacheStorage.evictedBytes,movie.cacheStorage.bytes)
 assert.deepEqual(frames(tiny.file),rows.slice(7,9))
 assert.equal(await fingerprint(full(part.file)),before)
 const score=await avScore(root,{action:'init',timing,version:'v2',name:'prova',actor:'test',role:'director',
  start:.25,fps:24,expectedRevision:0,events:[{id:'attacco',at:{hit:'kick',index:1}}]})
 const linked={...recipe,music:undefined,score:{name:score.name,revision:score.revision},shots:[
  {clip:shot,until:{event:'attacco'}},{clip:shot,until:{beat:2}}]}
 const fromScore=await run(linked)
 assert.equal(fromScore.score.sha256,score.sha256)
 assert.equal(fromScore.music.version,'v2')
 assert.deepEqual(fromScore.timeline.map(s=>s.to),[12,24])

 const body={name:'pezzo',count:1024,source:{objects:[
  {shape:'box',size:[.8,.5,.5],at:[-.6,0,0],material:{color:'#ff4500'}},
  {shape:'sphere',r:.4,at:[.6,0,0],material:{color:'#99efff'}}]}}
 const {file}=await particles(home,root,body)
 assert(inspectPack(root,file).parts.length>0)
 const {data}=await compileParticleVideo(home,root,{video:{duration:2,size:[256,256],fps:24,
   music:{file:mix,timing,start:.25}},shots:[{source:file,count:1024,material:'original',effect:'still'}]})
 write('corpo.json',data)
 const original=await fingerprint(full('corpo.json'))
 const setup={mode:'render',size:[256,256],fps:24,name:'camera',shots:[
  {work:'corpo',frames:5,camera:'path',path:[{frame:0,turn:-45},{frame:2,turn:5},{frame:4,turn:55}],
   bindings:[{target:'set.wave',signal:'kick',base:0,amp:.75}]},
  {work:'corpo',frames:3,camera:'crane',motion:{distance:[1900,1400]}}]}
 const rendered=await run(setup)
 assert.equal(rendered.music.start,.25)
 assert.equal(rendered.timeline[1].start,5/24)
 assert.equal(rendered.verified.frames,8)
 const pixels=frames(rendered.file)
 assert.notEqual(pixels[0],pixels[4])
 assert.equal(original,await fingerprint(full('corpo.json')))
 const moved=structuredClone(setup)
 moved.name='camera2'
 moved.shots[0].path[0].turn=-60
 const retake=await run(moved)
 assert.deepEqual(retake.cache,{renderedFrames:5,reusedFrames:3})
 assert.deepEqual(frames(retake.file).slice(5),pixels.slice(5))
 const mixed=await run({...setup,name:'misto',shots:[setup.shots[0],{clip:shot,frames:2,start:.5}]})
 assert.deepEqual(mixed.cache,{renderedFrames:2,reusedFrames:5})
 assert.deepEqual(frames(mixed.file).slice(0,5),pixels.slice(0,5))
 await assert.rejects(run({...setup,mode:'plan',shots:[{work:'corpo',start:.5,frames:2}]}),/sincrono/)
 // A chained dolly has the same world-space path as a single authored shot.
 const chain={...setup,name:'raccordo',shots:[
  {work:'corpo',frames:5,camera:'dolly',motion:{turn:[-30,0],distance:[1800,1600]}},
  {camera:'continue',frames:4,motion:{turn:20,distance:1350}},
  {camera:'continue',frames:4,motion:{turn:28}}]}
 const expected={...setup,name:'continuo',shots:[{work:'corpo',frames:13,camera:'path',path:[
   {frame:0,turn:-30,distance:1800},{frame:4,turn:0,distance:1600},
   {frame:8,turn:20,distance:1350},{frame:12,turn:28,distance:1350}]}]}
 const chainBefore=structuredClone(chain)
 const joined=await run(chain)
 assert.deepEqual(chain,chainBefore)
 assert.equal(joined.timeline[2].cameraPath.distance,1350)
 assert.equal(joined.timeline[1].start,5/24)
 const authored=await run(expected)
 assert.deepEqual(frames(joined.file),frames(authored.file))
 const hit=await run({...chain,name:'tratto',range:[3,11]})
 assert.deepEqual(hit.cache,{renderedFrames:0,reusedFrames:8})
 assert.deepEqual(frames(hit.file),frames(authored.file).slice(3,11))
 await assert.rejects(run({...chain,mode:'plan',shots:chain.shots.slice(1)}),/continue/)
 console.log('raccordo 3D',JSON.stringify({frames:joined.frames,cache:hit.cache,storage:hit.cacheStorage}))
 assert(!fs.readdirSync(full('out')).some(n=>n.startsWith('.av-work-')))
 console.log('✓ av_edit · FFmpeg, intervalli e PTS, impulso AAC/PCM, av_score, cache, camera WebGPU su RVP, scambio Remotion')
}finally{closeChip();fs.rmSync(home,{recursive:true,force:true})}
