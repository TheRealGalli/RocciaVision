import assert from 'node:assert/strict'
import test from 'node:test'
import {choose,compare,machine} from '../../engine/studio11/adaptive.js'
import {registerStudio11} from '../../mcp/studio11.js'

let handle
registerStudio11((...args)=>{handle=args.at(-1)},{txt:v=>v})
const call=async a=>(await handle(a))[0]
const plan=(brief,input={})=>call({op:'plan',brief,input})
const counts={width:720,height:540,frames:96,fps:24,lights:5,instances:1596,triangles:151712,vertices:121812,points:7704}
const small={ramMiB:8192,availableMiB:null}
const large={ramMiB:102400,availableMiB:null}

test('planning respects medium, negation, contacts, precision and scope',async()=>{
 for(const [text,tool,mode] of [
  ['Film di un gioiello a punti','particle_video','particles'],
  ['Foto di un anello metallico senza vetro','vision_studio','solid'],
  ['A crystal ring with refraction','solid_studio','solid'],
  ['Video di un violoncello con dita e polvere','vision_studio','hybrid'],
  ['Film di rame e plasma','vision_studio','hybrid'],
  ['Solo particelle','particle_video','particles'],
  ['Video di un anello senza particelle','vision_studio','solid'],
  ['Solo solidi e solo particelle','clarify'],
  ['Fammi una cosa realistica','clarify'],
  ['Un video del mio reattore','vision_studio','solid'],
  ['Taglia il mio video','av_edit'],
  ['Cut the footage without smoke','av_edit'],
  ['Add fog to my video','write'],
  ['Correggi il colore della foto','write'],
  ['Aggiungi fuoco alla mia clip','write'],
  ['Monta il video con parlato originale','write']
 ]){
  const r=await plan(text)
  assert.equal(r.route.tool,tool,text)
  if(mode)assert.equal(r.decision.mode,mode,text)
 }
 for(const brief of ['Accorcia il video e mantieni il parlato','Taglia il video e mantieni il suo audio','Trim this video and keep the original sound','Cut my footage, keep the dialogue']){
  const p=await plan(brief)
  assert.equal(p.route.tool,'write')
  assert.equal(p.decision.constraints.audio,true)
 }
 assert.equal((await plan('Applica effetti VFX al video')).path,'overlay')
 assert.equal((await plan('Aggiungi il logo al video')).path,'overlay')
 assert.equal((await plan('Fai un film con una ripresa macro di un anello')).route.tool,'vision_studio')
 assert.equal((await plan('Crea un video dalla foto',{source:'photo',output:'film'})).path,'convert')
 assert.equal((await plan('Estrai una foto dal video')).decision.objective,'image')
 assert.equal((await plan('Modello dalla foto',{source:'photo',output:'model'})).route.tool,'solid_studio')
 assert.match((await plan('Crea un videoclip musicale a ritmo di batteria')).phases.join(' '),/av_edit/)
 assert.equal((await plan('Nebbia leggera',{source:'video'})).path,'overlay')
 assert.equal((await plan('Nebbia leggera',{source:'new'})).route.tool,'particle_video')
 assert.equal((await plan('Nebbia leggera',{source:'photo'})).decision.objective,'image')
 assert.equal((await plan('Video di una montagna')).route.tool,'vision_studio')
 assert.match((await plan('Film di un violoncello')).phases.join(' '),/grasp/)
 assert.match((await plan('Video di una casa')).phases.join(' '),/visual|visivo/)
 assert.equal((await plan('Vetro e rame senza particelle',{mode:'particles'})).route.tool,'clarify')
 assert.equal((await plan('Video di una collana',{mode:'particles'})).decision.mode,'particles')
 assert.equal((await plan('Un anello senza GPU')).route.tool,'vision_studio')
})
test('real limits and temporary pressure cannot be inflated by an export setting',()=>{
 assert.ok(machine().ramMiB>0)
 const auto=choose(counts,{ramMiB:102400,quality:'auto'},small)
 assert.equal(auto.profile.effectiveMiB,8192)
 assert.equal(auto.profile.capped,true)
 assert.equal(auto.ss,2)
 const low=choose(counts,{quality:'auto'},{...small,availableMiB:375})
 assert.equal(low.ss,1)
 const locked=choose(counts,{ss:3,temporal:2,quality:'auto'},{...small,availableMiB:375})
 assert.equal(locked.ss,3)
 assert.equal(locked.temporal,2)
 assert.equal(locked.profile.pressure,true)
 assert.equal(choose(counts,{ramMiB:128},large).cost.pass,false)
 assert.equal(choose({...counts,width:4096,height:4096},{quality:'final'},large).cost.pass,false)
 assert.equal(choose({...counts,frames:1},{quality:'final'},large).temporal,1)
 assert.equal(choose(counts,{quality:'auto',shutter:0},large).temporal,1)
 for(const ramMiB of [0,null,'8192',-1])assert.throws(()=>choose(counts,{ramMiB}))
 assert.throws(()=>choose(counts,{quality:'turbo'}))
 const closed=choose({...counts,lights:8},{ss:1,temporal:8,shutter:0,ramMiB:1000},small)
 assert.equal(closed.cost.pass,true)
 assert.equal(closed.temporal,1)
 assert.equal(closed.cost.work.passes,96)
 assert.equal(choose(counts).cost.work.geometryPasses,96)
 assert.equal(choose(counts,{visibility:'prepass'}).cost.work.geometryPasses,192)
 assert.equal(choose({...counts,lights:16},{visibility:'direct'}).cost.work.geometryPasses,96)
 assert.throws(()=>choose(counts,{visibility:'other'}))
 assert.equal(closed.cost.work.geometryPasses,192)
 assert.equal(closed.cost.work.instanceVisits,306432)
 assert.equal(closed.cost.work.pointVisits,96*7704)
 assert.throws(()=>choose(counts,{shutter:0,temporal:10}))
})
test('comparison reports costs in the correct units, with one common reference',async()=>{
 const options={profiles:[8192,16384,102400],range:[0,24]}
 const r=compare(counts,{},options,small)
 assert.deepEqual(r.profiles.map(p=>[p.ss,p.temporal]),[[2,1],[2,2],[3,3]])
 assert.equal(r.profiles[0].fewerPixelSamplesPct,85.19)
 assert.equal(r.profiles[0].lessWorkingMemoryPct,28.72)
 assert.equal(r.effect.fewerEffectFramesPct,75)
 const extreme=compare({...counts,points:100001},{},options,large)
 assert.equal(extreme.referenceMiB,null)
 assert.equal(extreme.profiles[0].fewerPixelSamplesPct,undefined)
 const measured=await call({op:'compare',example:'arc',input:{sectors:12},settings:{width:720,height:540},options})
 assert.deepEqual(measured.counts,counts)
 assert.deepEqual(measured.profiles,r.profiles)
 const q=await call({op:'preflight',example:'arc',settings:{width:720,height:540,ramMiB:4194304,ss:1,temporal:2}})
 assert.equal(q.cost.memory.ramMiB,machine().ramMiB)
 assert.equal(q.temporal,2)
 for(const invalid of [{profiles:[]},{profiles:['8']},{range:[0,97]},{range:[4,4]},{range:[-1,4]},{profiles:Array(13).fill(1)},{foo:1}]){
  assert.throws(()=>compare(counts,{},invalid))
 }
})
