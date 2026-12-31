// Run the examples as a client sees them, in a disposable Vision project.
// Optionally check two separate Music tracks of the same role with --music.
// This test compiles a film and samples uniforms on CPU. No GPU or audio files.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {musicDir} from '../../engine/shared.js'
import {compileParticleMotion,writeParticleMotion,motionRows} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'fili-mcp-')),project='fili'
const env={...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:''}
const server=spawn(process.execPath,[fileURLToPath(new URL('../../mcp/director.js',import.meta.url))],
  {env,stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:server.stdout})[Symbol.asyncIterator]()
const timer=setTimeout(()=>server.kill(),90000)
let id=0
async function ask(method,params={}){
  server.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n')
  const message=JSON.parse((await lines.next()).value)
  assert.equal(message.id,id)
  assert(!message.error,JSON.stringify(message.error))
  return message.result
}
async function call(name,args,refusal){
  const answer=await ask('tools/call',{name,arguments:args})
  const body=answer.content[0].text
  if(refusal){
    assert(answer.isError,body.slice(0,200))
    return assert.match(body,refusal)
  }
  assert(!answer.isError,body)
  return name==='guide'?body:JSON.parse(body)
}

// Measure the same physical quantities exposed by vision_preview.frames[].fibers.
// Check the packed offsets too, since an amplitude alone does not prove a wave.
function probe(motion,tables,songStart=0){
  const joints=compileParticleMotion(motion)
  const rows=Array.from({length:motionRows(joints.slots??joints.length)},()=>[0,0,0,0])
  return time=>{
    const report=[]
    writeParticleMotion(rows,34,joints,x=>x,
      {time,from:0,duration:2,tables,songStart,measure:f=>report.push(f)})
    return report.map((f,i)=>{
      const aux=rows[rows[NR][1]+4*i][3]
      return {...f,start:rows[aux+1+6][1],end:rows[aux+1+18][1]}
    })
  }
}
try {
  const {tools}=await ask('tools/list')
  const setSpec=tools.find(t=>t.name==='particle_video').inputSchema.properties.shots.items.properties.set
  assert.match(setSpec.description,/guide fili/)
  const guide=tools.find(t=>t.name==='guide')
  assert(guide.inputSchema.properties.topic.enum.includes('fili'))
  for(const name of ['project','read','particles','particle_catalog','particle_video','vision_preview'])
    assert(tools.some(t=>t.name===name),name)
  assert.match(await call('guide',{topic:'fili',section:'index'}),/camera ferma/)
  const text=await call('guide',{topic:'fili',section:'Prova riproducibile'})
  const [asset,recipe]=[...text.matchAll(/```json\s*([^\x60]+)```/g)].map(m=>JSON.parse(m[1]))
  await call('project',{name:project})
  const {file}=await call('particles',asset)
  const {parts}=await call('particle_catalog',{project,file})
  assert.deepEqual(parts.map(p=>p.id),[1,2])
  const original=fs.readFileSync(path.join(home,project,file))
  const name='prova'
  const {timeline,frames}=await call('particle_video',{project,name,...recipe})
  assert.equal(frames,60)
  assert.deepEqual(timeline[0].drives.map(d=>[d.signal,d.peak]),[['filoA',.3],['filoB',1]])
  const saved=await call('read',{project,name})
  const {motion}=saved.acts[0].set
  assert.deepEqual(motion,recipe.shots[0].set.motion)
  const {signals}=saved.music.timing
  const at=probe(motion,signals)
  assert(at(.1).every(f=>!f.level&&!f.excursion))
  const [a,b]=at(.4)
  assert.equal(a.part,1)
  assert.equal(a.signal,'filoA')
  assert(a.start>35&&Math.abs(a.end)<1,'first crest near the pluck only')
  assert(a.excursion/a.span>.043&&a.excursion/a.span<.045)
  assert.equal(b.excursion,0)
  const [later]=at(.7)
  assert.equal(later.level,0)
  assert(later.end>20&&later.start<6,'the impulse travelled after release')
  const [,second]=at(1.1)
  assert.equal(second.part,2)
  assert.equal(second.signal,'filoB')
  assert(second.end< -35&&Math.abs(second.start)<1)
  assert.deepEqual(at(.4),[a,b],'seeking restores both oscillators')
  for(const [index,line] of timeline[0].strings.entries()){
    assert.equal(line.samples,frames)
    const values=Array.from({length:frames},(_,i)=>at(i/30)[index].excursion)
    assert.equal(line.peakExcursion,Math.max(...values))
    assert.equal(line.peakTime,values.indexOf(line.peakExcursion)/30)
  }
  const weak=structuredClone(motion)
  weak[0].string.drive.force=[0,60,15]
  const [small]=probe(weak,signals)(.4)
  assert.equal(a.level,small.level)
  assert(small.excursion>0&&small.excursion/small.span*250<.1,'same signal, subpixel geometry')
  const low=structuredClone(recipe)
  low.shots[0].set.motion=weak
  const nearly=await call('particle_video',{project,name:'debole',...low})
  assert(nearly.warnings.some(w=>w.includes('filoA')&&w.includes('0.1%')))
  assert(!nearly.warnings.some(w=>w.includes('filoB')))
  // The cut follows A's release, before B's attack. The restarts and
  // continuous versions must differ only on A after the cut.
  const linked=structuredClone(recipe)
  linked.shots.push({...structuredClone(linked.shots[0]),from:.6,travel:{cut:true}})
  const restart=await call('particle_video',{project,name:'riparti',...linked})
  assert.equal(restart.timeline[1].strings[0].peakExcursion,0)
  for(const shot of linked.shots)for(const {string} of shot.set.motion)string.clock='sequence'
  const carry=await call('particle_video',{project,name:'continua',...linked})
  const [ringing,next]=carry.timeline[1].strings
  assert(ringing.peakExcursion>30)
  assert(!carry.warnings.some(w=>w.includes('Shot 1')&&w.includes('filoA')),'free decay continues across the cut')
  assert.equal(next.peakExcursion,timeline[0].strings[1].peakExcursion)
  assert.deepEqual(carry.timeline.flatMap(t=>t.strings.map(line=>line.samples)),[18,18,42,42])
  assert.deepEqual(carry.timeline.map(t=>t.rigs[0].last),[1,1])
  const quiet=structuredClone(recipe)
  delete quiet.video.music.timing.signals.filoA
  quiet.video.music.timing.signals.filoB.values.fill(0)
  const stopped=await call('particle_video',{project,name:'fermi',...quiet})
  for(const signal of ['filoA','filoB'])assert(stopped.warnings.some(w=>w.includes(signal)))
  assert(!stopped.timeline[0].drives?.length)
  const bad=structuredClone(recipe)
  bad.shots[0].set.motion[1].string.drive.force=[500,0,0]
  await call('particle_video',{project,name:'errato',...bad},/perpendicular/)
  assert.deepEqual((await call('read',{project,name})).acts,saved.acts)
  console.log('Fili MCP OK · 2 parts, delayed opposite crests, seek, weak drive, silence and invalid force',
    {strong:a.excursion,weak:small.excursion,span:a.span})
  if(process.argv.includes('--music'))await music(recipe)
  assert.deepEqual(fs.readFileSync(path.join(home,project,file)),original)
} finally {
  clearTimeout(timer)
  server.stdin.end()
  if(server.exitCode===null&&server.signalCode===null)await once(server,'exit')
  fs.rmSync(home,{recursive:true,force:true})
}

async function music(recipe){
  const engine=path.join(musicDir(),'motore')
  const python=process.env.ROCCIA_VISION_PYTHON||['venv','.venv'].map(v=>path.join(engine,v,
    process.platform==='win32'?'Scripts/python.exe':'bin/python')).find(p=>fs.existsSync(p))
  assert.ok(python,'Serve il Python di Studio')
  const project_dir=path.join(home,'progetti','temporaneo')
  fs.mkdirSync(path.join(project_dir,'arrangements'),{recursive:true})
  fs.writeFileSync(path.join(project_dir,'project.json'),JSON.stringify({title:'AV'}))
  const f=path.join(project_dir,'arrangements','v7.json')
  const raw=JSON.stringify({schema:'roccia.arrangement/1',bpm:120,title:'AV',bars:2,end:{bar:2,tail_s:0},
    sounds:{tone:{file:'unused.wav'}},tracks:[
      {id:'piano-1',sound:'tone',role:'piano',parts:[{from:0,to:1,pattern16:'....x...........'}]},
      {id:'viola-2',sound:'tone',role:'strings',parts:[{from:0,to:1,pattern16:'..........x.....'}]}
    ]})
  fs.writeFileSync(f,raw)
  const track_signals={trk_red:'piano-1',trk_ivory:'viola-2'}
  const args={project_dir,vision_project:project,version:'v7',name:'scambio',controls:'score',
    track_signals,signals:Object.keys(track_signals)}
  const cmd=[
    'import json,sys',
    'from roccia_music.server import build_server',
    'call=build_server().roccia_functions["studio_av_score"]',
    'args=json.load(sys.stdin)',
    'print(json.dumps([call(action=action,**args) for action in ("preview","export")]))'
  ].join('\n')
  const [preview,saved]=JSON.parse(execFileSync(python,['-c',cmd],{env,cwd:engine,timeout:60000,
    encoding:'utf8',input:JSON.stringify(args)}))
  assert(preview.ok&&saved.ok,JSON.stringify([preview,saved]))
  assert.deepEqual(preview.trackSignals,track_signals)
  assert.deepEqual(preview.signals,saved.signals)
  const timing=JSON.parse(fs.readFileSync(path.join(home,project,saved.timing)))
  assert.deepEqual(timing.source.trackSignals,track_signals)
  assert.equal(timing.hits.scoreHit.length,2,'shared role')
  assert.deepEqual(Object.keys(timing.signals).sort(),['trk_ivory','trk_red'])
  assert.notDeepEqual(timing.signals.trk_red.values,timing.signals.trk_ivory.values)
  const copy=structuredClone(recipe)
  copy.video.music={timing:saved.timing,start:.25}
  const motion=copy.shots[0].set.motion
  motion[0].string.drive.signal='trk_red'
  motion[1].string.drive.signal='trk_ivory'
  for(const fps of [24,30,60]){
    copy.video.fps=fps
    const {timeline}=await call('particle_video',{project,name:'music'+fps,...copy})
    assert.deepEqual(timeline[0].drives.map(d=>[d.signal,d.peak]),[['trk_red',.25],['trk_ivory',1]])
  }
  const at=probe(motion,timing.signals,.25)
  assert(at(.2).every(f=>!f.level&&!f.excursion))
  const [a,b]=at(.4)
  assert(a.excursion>5&&b.excursion===0)
  assert(at(1.15)[1].excursion>5)
  assert.equal(fs.readFileSync(f,'utf8'),raw)
  console.log('Music MCP OK · two separate track signals, quarter-second trim, 24/30/60 fps, original unchanged')
}
