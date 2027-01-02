import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {normalizeScene} from '../../engine/solids/schema.js'
import {validatePhoto} from '../../engine/solids/photo.js'
import {run} from '../../engine/toolkit/revision.js'

// Synthetic records follow solid_studio's actual publication fields. Counters
// for the scene, photos, films, and RVP files deliberately do not coincide.
function fixture() {
  const name = 'anello'
  const scene = normalizeScene({schema:'roccia.solids/1',size:[640,360],duration:2.05,fps:30,
    materials:{vetro:{color:'#bbddff'}},objects:[{id:'base',shape:'box'},{id:'ring',shape:'torus',material:'vetro'}]})
  const sceneSha256 = createHash('sha256').update(JSON.stringify(scene)).digest('hex')
  function entry(op,renderSettings,result) {
    const receipt = {schema:'roccia.solids.export/1',name,revision:7,op,sceneSha256,renderSettings,
      result:{op,revision:7,label:{title:'Anello'},...result}}
    return {op,receipt,media:{status:'verified',file:result.file,bytes:result.bytes}}
  }
  const opts = {temporal:2,shutter:1,grade:validatePhoto({contrast:0.1})}
  const camera = {width:640,height:360,backend:'cpu',elapsedMs:523}
  const entries = [
    entry('photo',{...opts,seconds:0.6},{...camera,file:'images/anello-v000012.png',seconds:0.6,
      bytes:52360,metrics:{clipped:0.01}}),
    entry('film',{...opts},{...camera,file:'out/anello-v000002.mp4',frames:62,fps:30,seconds:62/30,
      bytes:135000,reused:4,checkpoints:{capacity:62,written:58,skipped:0},
      container:{width:640,height:360,frames:62,seconds:62/30},review:{endpoints:{}}}),
    entry('model',{seconds:0.6,points:30000},{file:'assets/anello-v000003.rvp',seconds:0.6,
      count:30000,format:'rvp-2',storage:'exact',bytes:980000,parts:2,partIds:['base','ring'],
      bounds:{min:[-0.5,-0.5,-0.5],max:[0.5,0.5,0.5]}})
  ]
  return {before:{revision:7,scene},after:{revision:8,scene:structuredClone(scene)},archive:{name,sameEnvironment:true,entries}}
}
const actions = input => run(input).archive.entries.map(row => row.action)
const reasons = input => run(input).archive.entries.map(row => row.reason)

test('verified native exports, exact digest, decimal half frame, no mutation or change to old contract', () => {
  const input = fixture(), snapshot = structuredClone(input)
  const {archive,...summary} = run(input)
  assert.deepEqual(summary,run({before:input.before,after:input.after}))
  assert.deepEqual(archive.counts,{reuse:3,regenerate:0,unknown:0})
  assert.equal(archive.entries[1].previousCacheHits,4)
  assert.equal(archive.entries[1].file,'out/anello-v000002.mp4')
  assert.equal(summary.timeline.frames.count,62)
  assert.deepEqual(input,snapshot)
  assert.deepEqual(JSON.parse(JSON.stringify(archive)),archive)
})

test('receipts alone do not prove presence or integrity, including after a CPU fallback', () => {
  const input = fixture(), [photo,film,model] = input.archive.entries
  delete photo.media
  film.receipt.result.fallback = 'GPU unavailable'
  film.media.status = 'unknown'
  delete model.media.bytes
  assert.deepEqual(actions(input),['unknown','unknown','unknown'])
  const second = fixture()
  delete second.archive.sameEnvironment
  assert.deepEqual(reasons(second),Array(3).fill('environment-unconfirmed'))
  second.archive.entries[1].receipt = null
  assert.equal(reasons(second)[1],'receipt-missing')
})

test('missing, corrupt or size-mismatched media require new exports, never deletion', () => {
  const input = fixture(), [photo,film,model] = input.archive.entries
  photo.media.status = 'missing'
  film.media.status = 'invalid'
  model.media.bytes--
  assert.deepEqual(reasons(input),['media-missing','media-invalid','byte-count-mismatch'])
  assert.deepEqual(actions(input),Array(3).fill('regenerate'))
})

test('new optical fields invalidate pixels in either direction, not RVP', () => {
  const input = fixture()
  const glass = {transmission:0.8,ior:1.55,absorption:[0.4,0.2,0.1]}
  Object.assign(input.after.scene.materials.vetro,glass)
  assert.deepEqual(actions(input),['regenerate','regenerate','reuse'])
  assert.deepEqual(run(input).timeline.frames.regenerate,[[0,62]])
  assert.deepEqual(run({before:input.after,after:input.before}).timeline.frames.regenerate,[[0,62]])
})

test('per-receipt sample time is used instead of the default summary time', () => {
  const input = fixture()
  input.after.scene.tracks = [{path:'objects.ring.center',ease:'hold',
    keys:[[0,[0,0,0]],[0.5,[1,0,0]],[0.7,[0,0,0]]]}]
  const r = run(input)
  assert.equal(r.solids.photo,'reuse')
  assert.equal(r.solids.model,'reuse')
  assert.deepEqual(actions(input),Array(3).fill('regenerate'))
})

test('a change visible only through the shutter is not missed', () => {
  const input = fixture()
  input.after.scene.tracks = [{path:'exposure',ease:'hold',keys:[[0,0],[0.605,1],[0.613,0]]}]
  assert.equal(run(input).output.action,'reuse')
  assert.deepEqual(actions(input),['regenerate','regenerate','reuse'])
})

test('grade, backend, point count and explicit sampling overrides invalidate only their exports', () => {
  const input = fixture(), [photo,film,model] = input.archive.entries
  photo.target = {grade:{contrast:0.1,exposure:1}}
  film.target = {backend:'gpu'}
  model.target = {points:60000}
  assert.deepEqual(reasons(input),['export-settings-changed','backend-changed','export-settings-changed'])
  photo.target = {grade:validatePhoto({contrast:0.1})}
  film.target = {backend:'auto'}
  assert.deepEqual(actions(input),['reuse','unknown','regenerate'])
  assert.deepEqual(actions({...fixture(),seconds:0.25}),['regenerate','reuse','regenerate'])
  assert.deepEqual(actions({...fixture(),temporal:4}),['regenerate','regenerate','reuse'])
})

test('a trimmed MP4 needs a new file, regardless of earlier checkpoint hits', () => {
  const input = fixture()
  input.after.scene.duration=1
  assert.equal(run(input).output.action,'trim')
  assert.deepEqual(actions(input),['reuse','regenerate','reuse'])
  input.after.scene.duration=0.25
  assert.deepEqual(actions(input),['unknown','regenerate','unknown'])
  input.after.scene.size=[641,360]
  assert.equal(reasons(input)[1],'target-out-of-range')
})

test('exclude unrelated, incomplete, untrusted or noncanonical records independently', () => {
  const mutations = [
    [0,r=>{r.schema='roccia.solids.export/2'},'receipt-schema'],
    [0,r=>{r.name='altro'},'different-export'],
    [0,r=>{r.result.revision=6},'revision-mismatch'],
    [0,r=>{r.revision=r.result.revision=8},'revision-mismatch'],
    [1,r=>{r.sceneSha256='0'.repeat(64)},'scene-mismatch'],
    [1,r=>{r.result.file='out/../anello-v000002.mp4'},'invalid-path'],
    [2,r=>{r.result.file='assets/anello-v000000.rvp'},'invalid-path'],
    [2,r=>{r.result.storage='compact'},'invalid-model'],
    [2,r=>{r.result.partIds.reverse()},'part-order-mismatch'],
    [2,r=>{r.result.count--},'invalid-model'],
    [0,r=>{delete r.renderSettings.grade},'invalid-settings'],
    [0,r=>{delete r.result.backend},'backend-unknown'],
    [0,r=>{r.result.width++},'size-mismatch'],
    [0,r=>{r.result.seconds=1},'time-mismatch'],
    [1,r=>{r.result.frames--},'film-mismatch'],
    [1,r=>{r.result.container.frames--},'container-mismatch']
  ]
  for (const [i,change,reason] of mutations) {
    const input=fixture()
    change(input.archive.entries[i].receipt)
    const {entries,counts}=run(input).archive
    assert.equal(entries[i].reason,reason)
    assert.equal(entries[i].file,undefined)
    assert.deepEqual(counts,{reuse:2,regenerate:0,unknown:1})
  }
  const input=fixture()
  input.archive.entries[0].media.file='images/anello-v000001.png'
  assert.equal(reasons(input)[0],'file-mismatch')
})

test('archive guard refuses malformed options, getters, deep/cyclic data and oversized batches', () => {
  const input = fixture()
  assert.throws(()=>run({before:{objects:[]},after:{objects:[]},archive:input.archive}))
  assert.throws(()=>run({...input,archive:{name:'bad/name',entries:[]}}))
  assert.throws(()=>run({...input,archive:{name:'a',entries:Array(17).fill({})}}))
  const photo=input.archive.entries[0]
  photo.target={seconds:null}
  assert.throws(()=>run(input),/seconds/)
  delete photo.target
  photo.receipt.result.review=input.archive
  assert.throws(()=>run(input),/nesting/)
  delete photo.receipt.result.review
  let reads=0
  Object.defineProperty(photo.receipt.result,'bytes',{get(){ reads++; return 3 }})
  assert.throws(()=>run(input),/JSON/)
  assert.equal(reads,0)
})
