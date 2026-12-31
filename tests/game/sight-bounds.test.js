import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrain,createSightBounds} from '../../engine/game/brain.js'
import {createMetricIndex} from '../../engine/game/spatial.js'

const actor=(id,x,y,z)=>({id,center:[x,y,z],height:1.8,radius:.32,health:100})
const dt=1/120
const settings={aimParts:true,reaction:0,telegraph:0,memory:0,turnRate:24,spacing:22}
const sphere=(x,y,z)=>({center:[x,y,z],radius:.12})

test('one screen rejects a whole group on acquisition, then only its current corners',()=>{
 const me=actor(1,0,1,0),foe=actor(2,0,1,-10)
 const spheres=Array.from({length:64},(_,i)=>sphere((i%8-3.5)*.25,.25+Math.floor(i/8)*.2,-10))
 foe.parts=[{id:5,...sphere(0,1,-10),spheres}]
 const brain=createBrain(settings),measure=createSightBounds()
 let reads=0
 const screen={get min(){reads++;return [-1,0,-5]},max:[1,3,-4]}
 const boxes=[screen]
 const see=()=>brain.step(dt,me,foe,boxes,[],undefined,undefined,undefined,measure(foe.parts))
 assert.equal(see().visible,false)
 assert.equal(reads,9)
 reads=0
 assert.equal(see().visible,false)
 assert.equal(reads,8)
 // An undersized parent must not conceal the newly exposed child.
 spheres[57].center[0]=4
 const next=see()
 assert.equal(next.visible,true)
 assert.equal(next.aimSphere,57)
 spheres[57].center[0]=0
 assert.equal(see().visible,false)
 screen.max[0]=.1
 assert.equal(see().visible,true)
})

test('two jambs hiding every corner cannot conceal the centre of a slit',()=>{
 const me=actor(1,0,1,0),foe=actor(2,0,1,-10)
 const spheres=Array.from({length:32},(_,i)=>sphere(i%2?-1:1,1,-10))
 spheres[17]=sphere(0,1,-10)
 foe.parts=[{id:7,...sphere(0,1,-10),spheres}]
 const screen=[{min:[-3,0,-5],max:[-.01,3,-4]},{min:[.01,0,-5],max:[3,3,-4]}]
 const measure=createSightBounds(),brain=createBrain(settings)
 for(let tick=0;tick<6;tick++){
  screen.reverse()
  const u=brain.step(dt,me,foe,screen,[],undefined,undefined,undefined,measure(foe.parts))
  assert.equal(u.visible,true)
  assert.equal(u.aimSphere,17)
 }
 foe.parts[0].health=0
 assert.equal(measure(foe.parts),undefined)
})

test('shared centre bounds preserve exact per-sphere decisions across poses, eyes, breaks and thin cover',()=>{
 let seed=762
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const me=actor(1,0,1,0),foe=actor(2,0,1,-10)
 const measure=createSightBounds(),fast=createBrain(settings),reference=createBrain(settings)
 foe.parts=[0,1,2].map(id=>({id,...sphere(0,1,-10),
   spheres:Array.from({length:32},()=>sphere(rand()*2-1,rand()*2,-12+4*rand()))}))
 const boxes=Array.from({length:80},(_,i)=>({id:i,elementId:'b'+i,min:[20+i,0,-4],max:[21+i,3,-3]}))
 const cover={id:100,elementId:'cover',min:[-4,-3,-5],max:[4,3,-5+1e-10]}
 boxes.push(cover)
 const tree=createMetricIndex(boxes,0)
 let visible=0
 for(let i=0;i<1000;i++){
  const k=i%3
  me.center[k]=(k===1?1:0)+rand()*2-1
  foe.parts[1].health=i%7?1:0
  foe.parts[2].spheres[i%32].center[k]=(k===2?-10:0)+rand()*2-1
  cover.max[0]=i%4?rand()*2-1:4
  cover.min[1]=i%5?-3:rand()*2
  tree.rebuild()
  const u=reference.step(dt,me,foe,boxes)
  const v=fast.step(dt,me,foe,boxes,[],undefined,undefined,tree,measure(foe.parts))
  assert.deepEqual(v,u,'pose '+i)
  if(v.visible)visible++
 }
 assert.ok(visible>100&&visible<900)
})

test('only visible contenders can prune later centres and exact ties keep their ID order',()=>{
 const me=actor(1,0,1,0),foe=actor(2,0,1,-10)
 const wall={min:[-.1,0,-5],max:[.1,2,-4]}
 let reads=0
 const far={get min(){reads++;return [20,1,-4]},max:[21,2,-3]}
 const part=(id,x,radius)=>({id,...sphere(x,1,-10),radius})
 foe.parts=[part(9,0,10),part(7,1,1),part(11,1,1),part(6,-1,1)]
 const baseline=createBrain(settings).step(dt,me,foe,[wall,far])
 const expected=reads
 reads=0
 for(let i=0;i<200;i++)foe.parts.push(part(20+i,1,.1))
 const u=createBrain(settings).step(dt,me,foe,[wall,far])
 assert.equal(u.visible,true)
 assert.equal(u.aimPart,6)
 // Firing and movement may also check cover. Adding 200 losing centres
 // should add no queries, regardless of those independent checks.
 assert.deepEqual(u,baseline)
 assert.ok(expected>=2)
 assert.equal(reads,expected)
})
