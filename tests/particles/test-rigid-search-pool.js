import assert from 'node:assert/strict'
import {rigidSearchPool} from '../../engine/core/rigid-search-pool.js'
import {rigidBeat,solveRigidBeat} from '../../engine/core/rigid-beat.js'

// The two cheapest total costs tie, in different parent states. Keep
// their insertion order even though the second local cost is smaller.
function run({bounded=true,terminal=false,tick=5}={}){
 const goal={on:'pad',time:.25},calls=[],added=[]
 const trial=i=>({cost:[1,3,2,4][i],kick:[i,0,0,0,0,-i],hit:{speed:i+1,tilt:i},on:'pad',error:.001,at:null,before:0})
 function fly(state,kick,target,save){
   assert.equal(target,goal)
   assert.equal(save,true)
   calls.push(kick[0])
   return {...trial(kick[0]),at:{tick:19},before:10}
 }
 const pool=rigidSearchPool({beam:2,goal,fly,bounded,terminal})
 for(let i=0;i<4;i++){
   pool.add({at:{tick,time:tick/60},cost:[5,0,1,1][i],kicks:[],land:[]},trial(i))
   added.push(calls.length)
 }
 return {rows:pool.take(),calls,added}
}
const eager=run({bounded:false}),lazy=run(),last=run({terminal:true})
assert.deepEqual(run({tick:0}).calls,[0,1,2,3])
assert.deepEqual(eager.added,[1,2,3,4])
assert.deepEqual(lazy.added,[0,0,0,0])
assert.deepEqual(lazy.calls,[1,2])
assert.deepEqual(lazy.rows,eager.rows)
assert.deepEqual(last.calls,[])
assert.equal(last.rows.length,1)
for(const field of ['cost','land','kicks'])assert.deepEqual(last.rows[0][field],eager.rows[0][field])
assert.deepEqual(run({bounded:false,terminal:true}).calls,[0,1,2,3])

// The unrestricted search is the eager reference. Start after tick zero
// so both launch paths apply the kick at exactly the same instant.
const recipe={hz:60,iterations:2,maxSubsteps:2,bodies:[
 {id:'A',position:[0,.27,0],size:[.2,.2,.2],planar:true,restitution:.85}
]}
const options={body:'A',from:1/60,seed:7,tries:2,beam:1,refine:0,push:.003,spin:.003,window:.06,reach:.08,tolerance:.01,
 hits:[12,32].map(t=>({time:t/60,on:null,push:[.005,.003,0,0,0,.001]}))}
const result=solveRigidBeat(recipe,options,1)
assert.deepEqual(result,rigidBeat(recipe,options))
assert(result.cost>0)
assert.equal(result.landings.length,2)
for(const hit of result.landings)assert.equal(hit.replay,hit.error)
console.log('✓ Rigid search pool, stable ties, eager callbacks and two replayed landings')
