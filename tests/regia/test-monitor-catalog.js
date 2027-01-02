import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {catalog} from '../../engine/monitor/catalog.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-catalog-')),root=path.join(home,'project')
fs.mkdirSync(root)
function put(name,value='stub'){
 const f=path.join(root,name)
 fs.mkdirSync(path.dirname(f),{recursive:true})
 fs.writeFileSync(f,typeof value==='string'?value:JSON.stringify(value))
}
try{
 assert.deepEqual(catalog(root),{works:[],models:[],edits:[],songs:[]})
 put('assets/test.rvp')
 put('assets/mix.wav')
 const timing='assets/mix.timing.json'
 const grid={schema:'roccia.timing/1',title:'Prova',source:{version:'v2',sound:'assets/mix.wav',path:'/private/mix'},
  bpm:120,offset:.25,seconds:9,sections:[{name:'a',from:0,to:2},{name:'a',from:4,to:6}]}
 put(timing,grid)
 const video={size:[1081,721],fps:24,music:{timing,start:1,file:grid.source.sound},acts:[
  {name:'A'},{from:{bar:1}},{from:{section:'a',time:2,end:true,beat:1}},{from:6.001}]}
 put('shot.json',video)
 put('versions/shot/001.json',video)
 put('out/shot-studio/risultato.json',{name:'shot',kind:'vault',video:'/private/a.mp4'})
 put('out/shot-studio/ricetta.json',{})
 put('out/shot-studio/tavola.jpg')
 put('out/shot-studio/locandina.jpg')
 put('out/film.mp4')
 put('film.json',{size:[701,899],shots:[{}, {from:{bar:1}}],music:{timing,start:1}})
 put('out/lost-studio/risultato.json',{name:'lost',kind:'rig',frames:90,fps:30,size:[800,800]})
 put('missing.json',{acts:[{}],music:{timing:'assets/missing.timing.json'}})
 put('unknown.json',{acts:[{},{from:{section:'missing'}}],duration:2})
 put('scene.json',{objects:[]})
 put('bad.json','{')
 put('archived.json',{acts:[{}]})
 put('out/archived-studio/archiviata')
 const plan={name:'a',schema:'roccia.av-edit/1',mode:'render',totalFrames:30,frames:30,fps:30,size:[720,720],
  recipe:{name:'a',mode:'render',fps:30,size:[720,720],shots:[{work:'shot',frames:30}]},
  timeline:[{from:0,to:30,start:0,work:'shot',frames:30}]}
 put('out/av-edit/a/timeline.json',plan)
 put('out/av-edit/b/timeline.json',{...plan,name:'b',recipe:{...plan.recipe,name:'b',shots:[{clip:'source.mp4',frames:30}]}})
 const before=fs.readdirSync(root,{recursive:true}).sort()
 const result=catalog(root)
 assert.deepEqual(fs.readdirSync(root,{recursive:true}).sort(),before)
 const byName=Object.fromEntries(result.works.map(w=>[w.name,w]))
 assert.deepEqual(Object.keys(byName),['film','lost','missing','shot','unknown'])
 const {film,lost,missing,shot,unknown}=byName
 assert.equal(shot.version,1)
 assert.deepEqual(shot.size,[1080,722])
 assert.equal(shot.frames,192)
 assert.equal(shot.video,undefined)
 assert.equal(shot.sheet,'out/shot-studio/tavola.jpg')
 assert.equal(shot.poster,'out/shot-studio/locandina.jpg')
 assert.deepEqual(shot.music,{timing,start:1,file:grid.source.sound,version:'v2'})
 assert.deepEqual(shot.segments.map(s=>[s.first,s.frames]),[[0,30],[30,102],[132,13],[145,47]])
 assert.equal(film.video,'out/film.mp4')
 assert.equal(film.frames,188)
 assert.equal(film.segments[1].first,68)
 assert.equal(lost.source,undefined)
 assert.equal(lost.frames,90)
 assert.equal(unknown.segments,undefined)
 assert.equal(unknown.frames,60)
 assert.equal(missing.frames,null)
 assert.equal(missing.missingMusic,true)
 assert.deepEqual(result.edits.map(e=>e.file),['out/av-edit/a/timeline.json'])
 assert.deepEqual(result.models,[{file:'assets/test.rvp',bytes:4}])
 assert.deepEqual(result.songs,[{title:'Prova',version:'v2',file:'assets/mix.wav',timing,bpm:120,seconds:9}])
 assert.ok(!JSON.stringify(result).includes('/private'))
 put('shot.json',{...video,duration:4,acts:[{}]})
 assert.equal(catalog(root).works.find(w=>w.name==='shot').version,null)
 if(process.platform!=='win32'){
  const outside=path.join(home,'outside')
  fs.mkdirSync(outside)
  fs.writeFileSync(path.join(outside,'film.json'),JSON.stringify(video))
  fs.writeFileSync(path.join(outside,'tavola.jpg'),'stub')
  const link=(target,name)=>fs.symlinkSync(path.join(outside,target),path.join(root,name))
  link('film.json','linked.json')
  link('tavola.jpg','assets/linked.rvp')
  link('tavola.jpg','out/shot.mp4')
  link('.','out/film-studio')
  link('.','versions/film')
  put('assets/bad.timing.json',{...grid,source:{sound:'assets/../film.wav'}})
  const safe=catalog(root)
  assert.equal(safe.models.length,1)
  assert.equal(safe.songs.length,1)
  assert.ok(!JSON.stringify(safe).includes('linked'))
  assert.ok(!safe.works.find(w=>w.name==='film').sheet)
  assert.ok(!safe.works.find(w=>w.name==='shot').video)
  fs.symlinkSync(root,path.join(home,'alias'))
  assert.throws(()=>catalog(path.join(home,'alias')))
 }
 console.log('Monitor catalog OK · read-only metadata, frame boundaries, missing media, drafts and links')
}finally{fs.rmSync(home,{recursive:true,force:true})}
