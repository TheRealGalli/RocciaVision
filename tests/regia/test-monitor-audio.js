// Temporary Audio library and inert mix files. No media or project writes
// by the monitor, playback, device, model or external server.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {projectsOfMusic} from '../../engine/shared.js'
import {audioFile,listAudio} from '../../engine/monitor/audio.js'
import {validateLink,pulse,beatLabel} from '../../live/monitor/audio.js'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'monitor-audio-')))
const library=path.join(tmp,'Roccia Audio')
const old=process.env.ROCCIA_MUSIC_DIR
const put=(file,data='{}')=>{
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,data)
 return file
}
function ready(folder,version,ext='wav',title='Test'){
 put(path.join(folder,'project.json'),JSON.stringify({title}))
 put(path.join(folder,'arrangements',version+'.json'))
 return put(path.join(folder,'renders',version,'mix.'+ext),'placeholder')
}
const P={songs:projectsOfMusic}
try{
 process.env.ROCCIA_MUSIC_DIR=library
 // An explicit library can be offline while Vision is in use.
 assert.deepEqual(listAudio(P),[])
 assert.throws(()=>audioFile(P,'0'.repeat(32)),/Mix non disponibile/)
 fs.mkdirSync(path.join(library,'motore'),{recursive:true})
 assert.throws(()=>listAudio(P),/Verifica la cartella/)
 put(path.join(library,'motore/src/roccia_music/server.py'))
 assert.deepEqual(listAudio(P),[])
 const first=path.join(library,'progetti','demo')
 const second=path.join(library,'progetti','Other folder','demo')
 const wav=ready(first,'v1')
 const mp3=ready(first,'v1','mp3')
 const m4a=ready(first,'v2','m4a')
 ready(first,'live')
 ready(first,'v0')
 put(path.join(first,'arrangements','v3.json'))
 put(path.join(first,'renders','v4','mix.wav'))
 const flac=ready(second,'v1','flac','Two')
 const available=listAudio(P)
 assert.equal(available.length,3)
 assert.equal(new Set(available.map(a=>a.id)).size,3)
 for(const row of available){
  assert.deepEqual(Object.keys(row).sort(),['id','project','title','version'])
  assert.match(row.id,/^[a-f0-9]{32}$/)
  assert.equal(row.project,'demo')
  assert.equal(audioFile(P,row.id),row.title==='Two'?flac:row.version==='v1'?wav:m4a)
 }
 assert.ok(!JSON.stringify(available).includes('Other folder'))
 const id=available.find(a=>a.title==='Test'&&a.version==='v1').id
 process.env.ROCCIA_MUSIC_DIR=path.join(tmp,'offline')
 assert.deepEqual(listAudio(P),[])
 assert.throws(()=>audioFile(P,id),/Mix non disponibile/)
 process.env.ROCCIA_MUSIC_DIR=library
 fs.rmSync(wav)
 assert.equal(audioFile(P,id),mp3)
 fs.rmSync(mp3)
 assert.throws(()=>audioFile(P,id),/Mix/)
 for(const bad of [null,{},'demo/v1',m4a,'0'.repeat(32)])assert.throws(()=>audioFile(P,bad),/Mix/)
 assert.throws(()=>listAudio({songs(){throw Error(library)}}),e=>!e.message.includes(library))
 const external=ready(path.join(tmp,'external'),'v5')
 const hidden=path.join(first,'renders','v5','mix.wav')
 put(path.join(first,'arrangements','v5.json'))
 fs.mkdirSync(path.dirname(hidden))
 fs.linkSync(external,hidden)
 assert.equal(listAudio(P).length,2)
 if(process.platform!=='win32'){
  fs.unlinkSync(hidden)
  fs.symlinkSync(external,hidden)
  fs.symlinkSync(path.join(tmp,'external'),path.join(library,'progetti','elsewhere'))
  assert.equal(listAudio(P).length,2)
  fs.unlinkSync(hidden)
  fs.rmdirSync(path.dirname(hidden))
  fs.symlinkSync(path.dirname(external),path.dirname(hidden))
  assert.equal(listAudio(P).length,2)
 }
 assert.equal(fs.readFileSync(external,'utf8'),'placeholder')
}finally{
 if(old===undefined)delete process.env.ROCCIA_MUSIC_DIR
 else process.env.ROCCIA_MUSIC_DIR=old
 fs.rmSync(tmp,{recursive:true,force:true})
}

const data={schema:'roccia.audio-link/1',project:'demo',version:'v2',title:'Prova',bpm:120,
 from:2.1,to:4,hits:{kick:[2.1,2.8],snare:[2.6,2.8]}}
const link=validateLink(data)
assert.deepEqual(link,data)
assert.notEqual(link.hits.kick,data.hits.kick)
assert.equal(pulse(link,0),1)
assert.ok(pulse(link,.1)>pulse(link,.5))
assert.equal(pulse(link,.7),1)
assert.equal(pulse(link,.7-1e-6)<.01,true)
assert.equal(pulse(link,1.9),0)
assert.equal(pulse(link,-1),0)
assert.equal(pulse(null,0),0)
assert.equal(pulse(validateLink({...data,hits:{kick:[],snare:[2.1]}}),0),0)
assert.equal(beatLabel(link,0),'2.1')
assert.equal(beatLabel(link,.4),'2.2')
assert.equal(beatLabel(link,1.9),'')
assert.equal(beatLabel(null,0),'')
for(const patch of [
 {schema:'unknown'},{folder:'/tmp'},{project:'..'},{version:'live'},{version:'v0'},{title:'a/b'},
 {title:'x'.repeat(256)},{bpm:Infinity},{bpm:29},{from:4},{from:-1},{to:36001},{to:NaN},
 {hits:{kick:[]}},...[[1],[4],[2.5,2.4],[2.5,2.5],[NaN],['3'],Array(200001)].map(kick=>({hits:{kick,snare:[]}}))
])assert.throws(()=>validateLink({...data,...patch}),/Monitor/)
console.log('Monitor Audio OK · exact ready mixes, isolated files, links, seeks and musical clock')
