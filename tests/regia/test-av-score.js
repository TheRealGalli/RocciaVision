import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {spawnSync,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {avScore} from '../../engine/av-score.js'
import {musicDir} from '../../engine/shared.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'av-score-'))
const root=path.join(home,'prova')
const run=o=>avScore(root,o)
const init=JSON.parse(fs.readFileSync(new URL('../../examples/av-score.json',import.meta.url)))
const actor={role:'visual',actor:'luce'}
const write=(file,object)=>fs.writeFileSync(file,JSON.stringify(object))
const env={...process.env,VISIONS_HOME:home}
const url=new URL('../../engine/av-score.js',import.meta.url).href
try {
  for (const dir of ['assets','out','versions']) fs.mkdirSync(path.join(root,dir),{recursive:true})
  await checkEditFrames()
  const s=await run(init)
  assert.equal(s.revision,1)
  assert.equal(s.clock.frames,96)
  assert.equal(s.events[0].frame,48)
  assert.equal(s.events[0].sample,96000)
  assert.equal(s.events[0].songSample,108000)
  assert.equal(s.events[0].bar,1)
  assert.equal(s.clips[0].end.frame,s.clips[1].frame)
  assert.equal(s.clips[1].end.frame,96)
  assert.equal(s.usage.events,9)
  const {report}=await compileParticleVideo(home,root,{
    video:{size:[256,320],fps:s.clock.fps,duration:s.clock.duration,music:s.music},
    shots:[{environment:'floor'},{from:{section:'apertura'},environment:'gyroid'}]
  })
  assert.equal(report.frames,s.clock.frames)
  assert.deepEqual(report.timeline.map(x=>x.from),s.clips.map(x=>x.from))
  assert.deepEqual(report.timeline.map(x=>x.kickHits),[2,2])
  const table=await run({action:'timeline',kind:'hit',to:3,offset:1,limit:1,at:{frame:48}})
  assert.equal(table.total,3)
  assert.equal(table.rows[0].at,1)
  assert.deepEqual(table.probe.clips,['b'])
  assert.equal(table.probe.signals.energy,.9)
  assert.equal((await run({action:'timeline',at:{songTime:2.25}})).probe.bar,1)
  await assert.rejects(run(init),/conflitto/)
  await assert.rejects(run({...init,name:'bad',version:'v2'}),/versione/)
  await assert.rejects(run({...init,name:'bad',budget:{maxFrames:95}}),/maxFrames/)
  await assert.rejects(run({...init,name:'bad',budget:{maxEvents:8}}),/maxEvents/)
  await assert.rejects(run({...init,name:'bad',budget:{maxBytes:1}}),/maxBytes/)
  const update={action:'publish',...actor,expectedRevision:1}
  await assert.rejects(run({...update,events:[{id:'a',at:1}]}),/già usato/)
  await assert.rejects(run({...update,events:[{id:'late',at:4}]}),/oltre/)
  await assert.rejects(run({...update,events:[{id:'over',at:{hit:'kick',index:9}}]}),/assente/)
  await assert.rejects(run({...update,events:[{id:'path',artifact:'../bad',at:0}]}),/percorso/)
  if(process.platform!=='win32') {
    fs.symlinkSync(home,path.join(root,'assets','link'))
    await assert.rejects(run({...update,events:[{id:'path',artifact:'assets/link/x',at:0}]}),/collegamento/)
    fs.symlinkSync(home,path.join(root,'av','escape'))
    await assert.rejects(run({...init,name:'escape'}),/collegamento/)
  }
  write(path.join(root,'assets','note.json'),{approved:true})
  const req={action:'request',...actor,expectedRevision:1,request:{id:'pausa',to:'music',
    at:{sample:48000},until:{section:'apertura'},artifact:'assets/note.json',message:'Possibile pausa qui?'}}
  const q=await run(req)
  assert.equal(q.requests[0].songTime,1.25)
  assert.equal(q.requests[0].end.frame,48)
  const reply={action:'reply',expectedRevision:2,...actor,reply:{id:'pausa',decision:'declined',message:'Manteniamo il tempo.'}}
  await assert.rejects(run(reply),/ruolo/)
  await run({...reply,actor:'piano',role:'music'})
  await assert.rejects(run({...reply,actor:'piano',role:'music',expectedRevision:3}),/chiusa/)
  const race=await Promise.allSettled(['alice','bob'].map(actor=>promisify(execFile)(process.execPath,[
    '--input-type=module','-e','import {avScore} from '+JSON.stringify(url)+'; await avScore(process.argv[1],JSON.parse(process.argv[2]))',
    root,JSON.stringify({...update,actor,expectedRevision:3,events:[{id:actor,at:1}]})],{env})))
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1)
  assert.match(race.find(x=>x.status==='rejected').reason.stderr,/conflitto/)
  assert.equal((await run({action:'history'})).rows.length,4)
  assert.deepEqual((await run({action:'read',revision:1})).events,s.events)
  assert.equal((await run({action:'verify'})).ok,true)
  write(path.join(root,'assets','note.json'),{approved:false})
  assert.equal((await run({action:'verify'})).issues.length,1)
  fs.appendFileSync(path.join(root,q.file),' ')
  await assert.rejects(run({action:'verify'}),/catena/)
  console.log('av_score · griglia, estratto, segnali, limiti, ruoli, percorsi e conflitto tra processi verificati')
  if(process.argv.includes('--music')) await integration()
} finally { fs.rmSync(home,{force:true,recursive:true}) }

async function checkEditFrames() {
  // Nine-decimal exports, including two independently rounded cut and hit positions.
  const rate=48000,seconds=n=>+(n/rate).toFixed(9)
  for(const [name,fps,cut,half] of [
    ['tie24',24,6576,1000],['tie30',30,6576,800],['tie60',60,6576,400],
    ['cut30',30,2,800],['cut23976',24000/1001,2,1001]
  ]) {
    const kick=[-1,0,half-1,half,half+1,3*half,23999,24000].map(n=>seconds(cut+n))
    const timing={schema:'roccia.timing/1',source:{version:init.version},seconds:1,bpm:120,hits:{kick}}
    const s=await run({...init,name,fps,start:seconds(cut),duration:.5,sampleRate:rate,timing,
      events:[{id:'one',at:{hit:'kick',index:3}},{id:'two',at:{sample:half}}],
      clips:[{id:'first',from:0,to:{hit:'kick',index:3}},{id:'rest',from:{sample:half},to:.5}]})
    const {rows,probe}=await run({name,action:'timeline',kind:'hit',at:{songTime:kick[3]}})
    assert.deepEqual(rows.map(h=>h.index),[1,2,3,4,5,6])
    assert.deepEqual(rows.map(h=>h.frame),[0,0,1,1,2,s.clock.frames-1])
    assert.deepEqual(rows.map(h=>h.sample),[0,half-1,half,half+1,3*half,23999])
    assert.equal(rows[2].songTime,kick[3])
    assert.equal(rows[2].songSample,cut+half)
    assert.equal(Math.floor(rows[2].sample*fps/rate),0)
    assert.equal(probe.frame,1)
    assert.deepEqual(s.events.map(e=>e.frame),[1,1])
    assert.deepEqual(s.clips.map(c=>[c.frame,c.end.frame]),[[0,1],[1,s.clock.frames]])
    for(const delta of [-.25,.25]) {
      const {probe}=await run({name,action:'timeline',at:(half+delta)/rate})
      assert.equal(probe.sample,half)
      assert.equal(probe.frame,delta<0?0:1)
    }
    await assert.rejects(run({name,action:'timeline',at:{sample:24000}}),/tempo escluso/)
  }
}

async function integration() {
  const engine=path.join(musicDir(),'motore')
  const python=process.env.ROCCIA_VISION_PYTHON||['venv','.venv'].map(v=>path.join(engine,v,
    process.platform==='win32'?'Scripts/python.exe':'bin/python')).find(p=>fs.existsSync(p))
  assert.ok(python,'Serve il Python di Studio')
  const project_dir=path.join(home,'progetti','temporaneo')
  fs.mkdirSync(path.join(project_dir,'arrangements'),{recursive:true})
  write(path.join(project_dir,'project.json'),{title:'AV'})
  const f=path.join(project_dir,'arrangements','v7.json')
  write(f,{schema:'roccia.arrangement/1',bpm:120,title:'AV',bars:3,end:{bar:3,tail_s:0},
    sections:{intro:[0,1],open:[1,3]},sounds:{bd:{file:'bd.wav'}},
    tracks:[{id:'kick',sound:'bd',parts:[{from:0,to:2,pattern16:'x.......x.......'}]},
      {id:'off',role:'kick',mute:true,sound:'bd',parts:[{hits:[[1,0,1]]}]},
      {id:'stem',stem:'no-file.wav',parts:[{from:0,to:2}]}]})
  const original=fs.readFileSync(f)
  function studio(args,fail=false,server=false) {
    const input=path.join(home,'args.json')
    write(input,{project_dir,vision_project:'prova',version:'v7',name:'scambio',...args})
    const call=server?['-c','import json,sys; from roccia_music.server import build_server; print(json.dumps(build_server().roccia_functions["studio_av_score"](**json.load(open(sys.argv[1])))))',input]:
      ['-m','roccia_music','av-score',input]
    const result=spawnSync(python,call,{env,cwd:engine,encoding:'utf8',timeout:30000})
    if(fail){assert.equal(result.status,1,result.stderr);return result.stderr}
    assert.equal(result.status,0,result.stderr)
    return JSON.parse(result.stdout)
  }
  const mapping=studio({action:'export'})
  assert.deepEqual(mapping.hits,{kick:4})
  const first=await run({...init,name:'scambio',version:'v7',timing:mapping.timing,clips:[],events:[],start:1,duration:4})
  assert.equal(first.revision,1)
  assert.deepEqual((await run({action:'timeline',name:'scambio',kind:'hit'})).rows.map(x=>x.at),[0,1,2])
  await run({action:'request',name:'scambio',...actor,expectedRevision:1,
    request:{id:'beat',to:'music',at:{section:'open'},message:'Confermi lo stacco?'}})
  const data=studio({action:'read'},false,true)
  assert.equal(data.ok,true)
  assert.equal(data.requests[0].frame,24)
  const confirm={action:'reply',actor:'studio',expected_revision:2,request_id:'beat',message:'Confermato',decision:'accepted'}
  const accepted=studio(confirm)
  assert.equal(accepted.revision,3)
  assert.equal((await run({name:'scambio',action:'read'})).requests[0].status,'accepted')
  assert.equal((await run({name:'scambio',action:'verify'})).ok,true)
  assert.match(studio(confirm,true),/conflict/)
  assert.deepEqual(fs.readFileSync(f),original)
  assert.deepEqual(fs.readdirSync(project_dir).sort(),['arrangements','project.json'])
  fs.appendFileSync(f,' ')
  assert.match(studio({},true),/changed/)
  console.log('studio_av_score · CLI export → Vision → MCP read → CLI reply → Vision verify, sorgente intatta')
}
