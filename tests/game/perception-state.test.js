import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const perception=w=>dispatch(w,{op:'state',perception:true}).actors.map(a=>a.perception)
const dt=1/120
function scene(dimension){
 const xy=dimension===2
 return createWorld({dimension,
   elements:[{id:'floor',center:[0,-.1,0],dimensions:[40,.2,40]}],
   player:{health:1000,scale:1,parts:[{id:0,spheres:[{anchor:[0,0,0],radius:.25}]}]},
   actors:[{position:xy?[-4,0,0]:[0,0,4],yaw:xy?Math.PI/2:0,
     ai:{reaction:0,telegraph:0,aimParts:true},weapon:{interval:.2}},
     {position:xy?[8,0,0]:[0,0,8]}]})
}

for(const dimension of [2,3])test('perception snapshots report physical decisions and weapon cadence in '+dimension+'D',()=>{
 const w=scene(dimension)
 assert.equal('perception' in dispatch(w,{op:'state'}).actors[0],false)
 assert.deepEqual(perception(w),[null,null])
 w.advance(dt)
 const first=perception(w)
 assert.deepEqual(first,[{state:'burst',visible:true,fire:true,fired:1,telegraph:1,
   attackAt:null,aimPart:0,aimSphere:0},null])
 first[0].visible=false
 assert.ok(perception(w)[0].visible)
 assert.equal(w.clock.tick,1)
 w.advance(dt)
 assert.equal(perception(w)[0].fire,true)
 assert.equal(perception(w)[0].fired,0)
 const edit=[{id:'screen',add:{center:dimension===2?[-2,1.5,0]:[0,1.5,2],dimensions:[1,3,1]}}]
 w.previewElements(edit,0)
 assert.equal(perception(w)[0].visible,true)
 w.editElements(edit,0)
 assert.deepEqual(perception(w),[null,null])
 w.advance(dt)
 assert.deepEqual(perception(w),[{state:'search',visible:false,fire:false,fired:0,telegraph:0,
   attackAt:null,aimPart:null,aimSphere:null},null])
 w.restoreElements('undo',1)
 assert.deepEqual(perception(w),[null,null])
 w.advance(dt)
 assert.ok(perception(w)[0].visible)
 w.actors[1].health=0
 assert.deepEqual(perception(w),[null,null])
})
