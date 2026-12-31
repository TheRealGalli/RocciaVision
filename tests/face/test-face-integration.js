// End to end: MCP stdio -> JSON -> director -> real GPU, including a change of marks.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createCanvas} from '@napi-rs/canvas'
import {openVideo,closeChip} from '../../engine/video.js'
import {makeCast} from '../../engine/core/cast.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'visions-mask-'))
const dir=path.join(home,'mask')
fs.mkdirSync(path.join(dir,'assets'),{recursive:true})
fs.copyFileSync('examples/maschera.json',path.join(dir,'face.json'))
const pic=createCanvas(320,400)
pic.getContext('2d').fillRect(0,0,320,400)
fs.writeFileSync(path.join(dir,'assets/p.png'),pic.toBuffer('image/png'))
const neutral={eyes:[[0,0],[100,0]],lids:[[18,-5],[18,5],[82,-5],[82,5]],brows:[[18,-18],[82,-18]],
  mouth:[[25,50],[75,50],[50,50],[50,50]]}
const reference={neutral,frames:[{...neutral,t:0},{...neutral,t:.4,mouth:[[25,50],[75,50],[50,50],[50,76]]}],end:1}
const voice={phrases:[{words:[{text:'M',start_s:10.1,end_s:10.5},{text:'A',start_s:10.5,end_s:11.5},
  {text:'O',start_s:11.5,end_s:12.5}]}]}
const mask={scene:'face.json',track:{words:'song',expressions:[{t:0,blink:0},{t:2.55,blink:0},{t:2.66,blink:1},{t:2.8,blink:0}]}}
const act={world:'model',set:{face:'oro',dust:0,light:-38,size:1110},camera:{tilt:0}}
const d={size:[320,400],duration:6,faces:{oro:mask},music:{start:10,words:voice},acts:[
  act,{...act,from:3,travel:{seconds:.8},marks:{shape:'letters',size:1.2}}
]}
function mcp(requests){
  const messages=requests.map(([name,args],id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}}))
  const r=spawnSync(process.execPath,['mcp/server.js'],{env:{...process.env,VISIONS_HOME:home},encoding:'utf8',
    input:messages.join('\n')+'\n',timeout:30000,maxBuffer:4e6})
  assert.equal(r.status,0,r.stderr)
  const replies=r.stdout.trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id)
  assert.equal(replies.length,requests.length)
  return replies.map(r=>r.result)
}
const plan=doc=>openVideo(doc,dir,{plan:true})
const diff=(a,b,x,y,w,h)=>{
  let sum=0
  for(let i=y;i<y+h;i++)for(let j=x;j<x+w;j++){
    const k=4*(i*320+j)
    sum+=Math.abs(a[k]-b[k])
  }
  return sum/(w*h)
}
try{
  const [ref,song,err,saved,failed]=mcp([
    ['face',{reference,times:[.5]}],['face',{voice,start:10,times:[.3,1,2]}],
    ['face',{track:{rig:{front:500}}}],['write',{project:'mask',name:'test',data:d}],
    ['write',{project:'mask',name:'test',data:{...d,faces:{oro:{...mask,track:{poses:[{shape:'X',from:0,to:1}]}}}}}]
  ])
  const data=r=>{assert.equal(r.isError,false,r.content[0].text);return JSON.parse(r.content[0].text)}
  const signal={fps:100,values:Array.from({length:300},(_,i)=>i>=10 && i<250?.7:0)}
  const [aligned,badMix,badLevel,guide]=mcp([
    ['face',{voice,start:10,signal,times:[1]}],
    ['face',{voice,signal,track:{offset:1}}],
    ['face',{voice,signal:{fps:100,values:[2]}}],
    ['guide',{topic:'continuity'}]
  ])
  assert.match(guide.content[0].text,/visible crop/)
  const performance=data(aligned)
  assert.equal(performance.report.usedWords,3)
  assert.ok(performance.face.poses.length && performance.face.expressions.length)
  assert.equal(performance.face.words,undefined)
  assert.ok(badMix.isError && badLevel.isError)
  assert.equal(data(ref).samples[0].A,1)
  assert.deepEqual(data(song).samples.map(s=>s.MBP+s.A*2+s.OU*3),[1,2,3])
  assert.ok(err.isError && failed.isError)
  assert.equal(data(saved).saved,'test')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'test.json'))),d)
  const [view,template]=mcp([['face',{project:'mask',file:'assets/p.png'}],['face',{template:true}]])
  assert.ok(data(template).maschera.objects.length)
  assert.equal(data(template).performance.duration,10)
  assert.equal(view.content[0].type,'image')
  assert.throws(()=>makeCast([]),/faces/)
  await assert.rejects(plan({...d,faces:{}}),/unknown mask/)
  await assert.rejects(plan({...d,music:{}}),/word_timestamps/)
  await assert.rejects(plan({...d,acts:[{...act,set:{...act.set,scene:'face.json'}}]}),/already have/)
  const inline={world:'model',set:{scene:'face.json',face:data(ref).face}}
  await plan({...d,acts:[{world:[{name:'stars'},{name:'model',set:inline.set}]}]})
  const video=await openVideo(d,dir)
  try {
    const p=video.sheet(3)
    assert.equal(p[34][2],p[64][2],'one copy of the skin on the GPU')
    assert.deepEqual(p[29],[0,0,0,0],'the same mask must stay intact')
    assert.deepEqual(p.slice(42,44),p.slice(72,74))
    assert.equal(p[35][0],1,'negative lamp angle does not turn off the whole layer')
    assert.ok(video.sheet(.3)[43][0]<0)
    assert.ok(video.sheet(1)[42][0]>.5)
    assert.ok(video.sheet(2)[42][2]<0)
    const stats={}
    await video.frame(1,{stats})
    assert.deepEqual(stats.faces,[{act:0,layer:0,name:'oro',channels:{A:1}}])
    await video.frame(3,{stats})
    assert.equal(stats.faces.length,2)
    const rest=(await video.pixels(0)).slice(), open=(await video.pixels(1)).slice()
    const blink=(await video.pixels(2.66)).slice(), letters=(await video.pixels(4.5)).slice()
    assert.deepEqual(rest,await video.pixels(.067),'same neutral face, same grain')
    assert.ok(diff(rest,open,115,239,90,90)>5,'lips and jaw move')
    assert.ok(diff(rest,blink,80,130,160,52)>5,'lids close')
    assert.deepEqual(rest,await video.pixels(.067),'same neutral face, same grain')
    assert.ok(diff(rest,open,120,70,80,36)<1,'forehead stays still')
    assert.ok(diff(rest,letters,80,130,160,150)>5,'marks change')
    assert.deepEqual(open,await video.pixels(1),'random seeks are deterministic')
  } finally {await video.free()}
  const mod=await openVideo({...d,music:{start:10,timing:{words:voice,signals:{voice:{fps:1,values:Array(18).fill(.25)}}}},
    acts:[{...act,set:{...act.set,articulation:'voice'}}]},dir)
  try{
    assert.ok(mod.sheet(1)[42][0]>0 && mod.sheet(1)[42][0]<.25)
    assert.equal(mod.sheet(.3)[43][0],-1)
  }finally{await mod.free()}
  console.log('✓ Face MCP round trip, Music timestamps, marks, shared geometry, GPU expressions and seeks')
}finally{
  closeChip()
  fs.rmSync(home,{recursive:true,force:true})
}
process.exit(0)
