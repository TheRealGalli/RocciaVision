// Pure edit decisions and a real av_edit plan. No render, webcam or music files.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {avScore} from '../../engine/av-score.js'
import {avEdit} from '../../engine/av-edit.js'
import {cameraCatalog} from '../../engine/particle-camera.js'
import {compile,fromPlan,layout,validateSequence} from '../../engine/monitor/sequence.js'

const shots=['s1','s2','s3'].map((id,i)=>({id,work:'base',first:4*i,frames:4,off:i===1}))
const d={schema:'roccia.monitor/1',size:[256,256],fps:24,fixed:false,shots}
const fixed={...d,fixed:true}
assert.equal(validateSequence(d),d)
assert.deepEqual(layout(d),[{id:'s1',from:0,to:4,gap:false},{id:'s3',from:4,to:8,gap:false}])
assert.deepEqual(layout(fixed),[{id:'s1',from:0,to:4,gap:false},{id:'s2',from:4,to:8,gap:true},{id:'s3',from:8,to:12,gap:false}])
assert.throws(()=>compile(fixed,'draft'),/vuoto/)
assert.deepEqual(layout({...d,shots:[]}),[])
assert.throws(()=>compile({...d,shots:[]},'draft'),/scena/)
assert.throws(()=>compile({...d,shots:[shots[1]]},'draft'),/scena/)
const plan=compile(d,'draft')
assert.deepEqual(compile({...d,cursor:{id:'s3',local:2}},'draft'),plan)
assert.throws(()=>validateSequence({...d,cursor:{id:'s4',local:1}}))
assert.throws(()=>validateSequence({...d,cursor:{id:'s3',local:4}}))
assert.deepEqual(plan,{name:'draft',mode:'plan',size:[256,256],fps:24,shots:[
 {work:'base',start:0,frames:4},{work:'base',start:8/24,frames:4}]})
const restored=structuredClone(d)
restored.shots[1].off=false
assert.deepEqual(layout(restored),layout(fixed).map(s=>({...s,gap:false})))
assert.equal(compile({...restored,shots:restored.shots.toReversed()},'draft').shots[0].start,8/24)
assert.equal(shots[1].off,true)
const music={timing:'assets/mix.timing.json',file:'assets/mix.wav',version:'v2',start:.25}
const timed={...restored,music,fixed:true}
const score={name:'main',revision:2}
assert.deepEqual(compile({...restored,fixed:true,score},'draft').score,score)
const copy=compile(timed,'draft')
copy.music.start=8
copy.size[0]=100
assert.equal(timed.music.start,.25)
assert.equal(timed.size[0],256)
for(const camera of Object.keys(cameraCatalog))validateSequence({...d,shots:[{...shots[0],camera}]})
for(const x of [null,[],{},{...d,schema:'x'},{...d,fixed:0},{...d,clip:'file'},{...d,fps:24.5},
 {...d,fps:61},{...d,size:[256,257]},{...d,size:[4096,4096]},{...d,shots:Array(129)},
 {...d,shots:[shots[0],shots[0]]},{...d,shots:[{...shots[0],frames:21600},shots[2]]},
 {...d,music},{...timed,score},{...fixed,score:{name:'x',revision:0}},{...fixed,music:{}},
 ...['../song.wav','/song.wav','assets/../song.wav','assets/other/song.wav','https://host/file.wav',
  'assets/file.html','assets/.wav'].map(file=>({...timed,music:{...music,file}})),
 ...[{id:'a/b'},{work:'../base'},{first:0.5},{first:-1},{frames:0},{off:1},{first:21600},
  {frames:NaN},{camera:'path'},{camera:'toString'},{start:99},{path:'assets/a'}]
 .map(p=>({...d,shots:[{...shots[0],...p}]}))])assert.throws(()=>validateSequence(x),/Monitor/)
assert.throws(()=>compile(d,'../broken'),/Nome/)

const root=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-sequence-'))
try{
 const source={size:d.size,duration:2,fps:d.fps,acts:[{world:'galaxy'}]}
 fs.writeFileSync(path.join(root,'base.json'),JSON.stringify(source))
 const recipe={...plan,shots:[{work:'base',frames:4,camera:'orbit'},plan.shots[1]]}
 const real=await avEdit(root,recipe)
 const draft=fromPlan(recipe,real)
 const next=await avEdit(root,compile(draft,'next'))
 assert.deepEqual(next.timeline,real.timeline)
 assert.equal(draft.shots[1].first,8)
 assert.equal(draft.shots[0].camera,'orbit')
 assert.deepEqual(fs.readdirSync(root),['base.json'])
 fs.mkdirSync(path.join(root,'assets'))
 const init=JSON.parse(fs.readFileSync(new URL('../../examples/av-score.json',import.meta.url)))
 fs.writeFileSync(path.join(root,'assets','mix.timing.json'),JSON.stringify(init.timing))
 await avScore(root,init)
 for(const sync of [{score:{name:'main',revision:1}},{music:{timing:'assets/mix.timing.json',version:'v1',start:.25}}]){
  const request={...recipe,...sync}
  const actual=await avEdit(root,request)
  const restored=fromPlan(request,actual)
  assert.equal(restored.fixed,true)
  const newPlan=await avEdit(root,compile(restored,'again'))
  assert.deepEqual(newPlan.timeline,actual.timeline)
  assert.deepEqual(newPlan.music,actual.music)
  assert.deepEqual(newPlan.score,actual.score)
 }
 const bad=patch=>({...recipe,shots:[{...recipe.shots[0],...patch},recipe.shots[1]]})
 for(const patch of [{clip:'file.mov'},{motion:{turn:15}},{bindings:[]},{until:{beat:2}},{start:.03}]){
  assert.throws(()=>fromPlan(bad(patch),real),/Monitor/)
 }
 assert.throws(()=>fromPlan({...recipe,range:[1,3]},real),/estratto/)
 assert.throws(()=>fromPlan(recipe,{...real,totalFrames:10}),/Durata/)
 const subframe=bad({start:.03})
 assert.throws(()=>fromPlan(subframe,{...real,timeline:[{...real.timeline[0],start:.03},real.timeline[1]]}),/tra due fotogrammi/)
 const inherited=fromPlan(recipe,{...real,music:{...music,audioStart:.25}})
 assert.equal(inherited.fixed,true)
 assert.deepEqual(inherited.music,music)
}finally{fs.rmSync(root,{recursive:true,force:true})}
console.log('Monitor sequence OK · close gaps, preserve slots, restore, validate and round-trip av_edit plans')
