import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'

// Ten small bodies make first contact on successive ticks.
const spec={seconds:.15,hz:100,fps:10,gravity:[0,0,0],exchange:{metresPerUnit:1},
 bodies:Array.from({length:10},(_,i)=>({id:i,radius:.1,position:[i,.115+i*.01,0],velocity:[0,-1,0]}))}
const normal=await rigidScene(spec)
assert.equal(normal.report.events.length,8)
assert.equal(normal.report.diagnostics.impacts,10)
for(const eventLimit of [0,1,8,9,10,256]){
 const {report,tracks}=await rigidScene({...spec,eventLimit})
 const n=Math.min(eventLimit,10)
 assert.equal(report.exchange.truncated,n<10)
 assert.equal(report.exchange.totalImpacts,10)
 assert.equal(report.exchange.events.length,n)
 assert.equal(report.events.length,n)
 if(eventLimit<=8)assert.deepEqual(tracks,normal.tracks)
 for(const hit of report.events)assert.ok(tracks[hit.a].times.includes(hit.tick/spec.hz))
}
for(const eventLimit of [null,-1,257,2.1,'8'])await assert.rejects(rigidScene({...spec,eventLimit}),/eventLimit/)
console.log('Rigid events OK · bounded report, compact playback and extended impact timing')
