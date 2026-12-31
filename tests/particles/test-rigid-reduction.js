import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const ball={id:'ball',radius:.1,position:[0,1.1,0],velocity:[.2,0,0]}
const spec={seconds:1,units:100,bodies:[ball]}
const reduce={positionTolerance:.25,angleTolerance:.001}
const loose={positionTolerance:1000,angleTolerance:Math.PI}
const times=t=>t.times??t.poses.map((_,i)=>i/t.fps)
const bytes=s=>s.tracks.reduce((n,t)=>n+Buffer.byteLength(JSON.stringify(t)),0)
const plain=await rigidScene(spec)
const compact=await rigidScene({...spec,reduce})
const stats=compact.report.reduction
assert.equal(stats.beforePoses,plain.report.poses)
assert.equal(stats.beforeBytes,bytes(plain))
assert.equal(stats.afterBytes,bytes(compact))
assert.ok(stats.afterBytes<stats.beforeBytes&&compact.report.poses<stats.beforePoses)
assert.ok(stats.maxPosition<=reduce.positionTolerance&&stats.maxAngle<=reduce.angleTolerance)
assert.deepEqual(plain.report.events,compact.report.events)
const original=createRigidPlayer(rigidMotion(plain))
const replay=createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(compact))))
for(const t of times(plain.tracks[0])){
 const a=original.sample(t),b=replay.sample(t)
 assert.ok(Math.hypot(...[3,7,11].map(k=>a[k]-b[k]))<=reduce.positionTolerance)
}
for(const hit of plain.report.events)assert.ok(times(compact.tracks[0]).includes(hit.tick/plain.report.hz))
const pristine=structuredClone(compact)
compact.tracks[0].poses[0][0]=42
assert.deepEqual(await rigidScene({...spec,reduce}),pristine)
assert.deepEqual(await rigidScene(spec),plain)
const smaller=await rigidScene({...spec,reduce:loose})
assert.ok(smaller.report.poses<compact.report.poses)
const disabled=await rigidScene({...spec,reduce:{...reduce,maxChecks:0}})
assert.deepEqual(disabled.tracks,plain.tracks)
assert.equal(disabled.report.reduction.budgetSkipped,1)
for(const invalid of [null,{},[],true,{...reduce,locked:[]},{...reduce,positionTolerance:-1},
 {...reduce,angleTolerance:4},{...reduce,maxChecks:160001},{...reduce,maxChecks:1.2}]){
 await assert.rejects(rigidScene({...spec,reduce:invalid}),/rigid reduce/)
}

// One budget across two linear tracks. Never move a held body before release.
const linear={seconds:1,gravity:[0,0,0],floor:null,at:.25,hz:60,bodies:[
 {...ball,position:[1,0,0],release:.4},{...ball,id:1,position:[2,0,0]}]}
const limited=await rigidScene({...linear,reduce:{...loose,maxChecks:61}})
assert.equal(limited.report.reduction.checks,61)
assert.equal(limited.report.reduction.budgetSkipped,1)
assert.ok(times(limited.tracks[0]).includes(.4))
const held=createRigidPlayer(rigidMotion(limited))
held.sample(.64)
assert.deepEqual(held.transform(0,[1,0,0]),[1,0,0])
assert.equal(limited.tracks[1].poses.length,61)

// Even a contact omitted from the short report must keep its surrounding knots.
const hidden={seconds:.3,hz:100,fps:10,gravity:[0,0,0],eventLimit:0,
 bodies:Array.from({length:10},(_,i)=>({id:i,position:[i,.115+i*.01,0],radius:.1,velocity:[0,-1,0]}))}
const quiet=await rigidScene({...hidden,reduce:loose})
assert.equal(quiet.report.diagnostics.impacts,10)
assert.equal(quiet.report.events.length,0)
assert.deepEqual(times(quiet.tracks[0]),[0,.02,.03,.04,.05,.06,.07,.08,.09,.1,.2,.3])

// The intact grid must not develop artificial seams while approaching the floor.
const box={at:.25,seconds:.56,hz:120,units:100,eventLimit:0,
 bodies:[{id:'a',position:[0,1,0],size:[1,1,1]}],fracture:{body:'a',grid:[2,1,1],energy:.01}}
const full=await rigidScene(box),cut=await rigidScene({...box,reduce:loose})
const split=full.report.breaks[0].tick/box.hz
assert.deepEqual(cut.report.breaks,full.report.breaks)
for(const [i,t] of cut.tracks.entries()){
 const before=times(full.tracks[i]).filter(x=>x<=split)
 assert.deepEqual(times(t).slice(0,before.length),before)
 assert.deepEqual(t.poses.slice(0,before.length),full.tracks[i].poses.slice(0,before.length))
}
const hard={...box,fracture:{...box.fracture,energy:100}}
assert.deepEqual((await rigidScene({...hard,reduce:loose})).tracks,(await rigidScene(hard)).tracks)
const wet={...spec,reduce,contactWet:{body:'ball',radius:.02,depth:.01}}
const marked=await rigidScene(wet)
marked.report.contact.contactWet.center[0]=9999
const edited=await rigidScene({...wet,contactWet:{...wet.contactWet,radius:.05}})
assert.equal(edited.report.contact.contactWet.radius,5)
assert.notEqual(edited.report.contact.contactWet.center[0],9999)
assert.deepEqual(edited.tracks,pristine.tracks)
const film=await compileParticleVideo('.','.',{rigid:{...spec,reduce},video:{duration:1,fps:30,size:[256,256]},
 shots:[{count:100},{from:.4,count:100}]})
assert.deepEqual(film.report.rigid.reduction,stats)
assert.equal(film.data.rigidTracks[0].poses.length,film.report.rigid.poses)
console.log('Rigid reduction OK · cache, whole-scene budget, hidden contacts, release, split and two camera plans',stats)
