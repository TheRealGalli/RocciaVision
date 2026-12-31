// Ten CPU ticks. A constrained bridge, two fixed feet and one falling ball.
// The cut replaces part 77 with three material IDs and two distinct motions.
import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'
import {createRigidPlayer,rigidMotion} from '../../engine/core/rigid-player.js'

const design={unit:'mm',frame:{center:[125,300,-25],span:1500},
 parts:[
  {name:'foot',part:91,repeat:2,size:[200,125,500],at:['(2*i-1)*400',62.5,0],density:160},
  {name:'bridge',part:77,size:[1000,500,500],density:16},
  {name:'ball',part:0,radius:100,density:240}
 ],
 constraints:[
  {a:'bridge.bottom',b:'foot[0].top',offset:[400,0,0]},
  {a:'ball.bottom',b:'bridge.top',offset:[-250,35,0]}
 ]}
const spec={design,at:1.25,seconds:.1,hz:100,fps:100,gravity:[0,0,0],floor:null,
 properties:{'foot[0]':{fixed:true},'foot[1]':{fixed:true},ball:{velocity:[0,-1,0]}},
 fracture:{body:'bridge',mode:'groups',firstPart:501,cuts:[[.2,.8],[],[]],energyPerArea:1.2,bonds:{radius:.1}}}
const reduce={positionTolerance:.01,angleTolerance:.0001}
const full=await rigidScene(spec)
const reduced=await rigidScene({...spec,reduce})
assert.deepEqual(full.report.breaks[0].groups,[[501],[502,503]])
assert.equal(full.report.breaks[0].tick,4)
assert.equal(full.motion.length,4)
assert.equal(full.tracks.length,3)
assert(reduced.report.poses<full.report.poses)
assert(reduced.tracks.some(t=>t.times))

const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const near=(a,b)=>assert(distance(a,b)<1e-9,JSON.stringify({a,b}))
const byPart=new Map(full.source.rigidBodies.map(b=>[b.firstPart,b]))
// Reconstruct points on the original surfaces, not on the track pivots.
// The cut at -300 mm should open, the cut at +300 mm must stay joined.
function surface(id,x,y,z){
 const {position,size}=byPart.get(id)
 return [x,y,z].map((s,k)=>position[k]+s*size[k]/2)
}
const left=surface(501,1,1,.8),right=surface(502,1,1,.8)
near(left,[-255,195,135])
near(right,[105,195,135])
near(left,surface(502,-1,1,.8))
near(right,surface(503,-1,1,.8))
const ball=byPart.get(0)
const bottom=ball.position.map((v,i)=>i===1?v-ball.radius:v)
near(bottom,[-225,216,15])
const markers={
 footA:[91,surface(91,1,1,-1)],footB:[92,surface(92,-1,1,1)],ball:[0,bottom],
 detached:[501,left],middleLeft:[502,left],middleRight:[502,right],
 joined:[503,right],corner:[503,surface(503,1,-1,-1)]
}
const knots=Array.from({length:11},(_,i)=>i/spec.fps)
const times=[...knots,.015,.039,.077,.083].sort((a,b)=>a-b)
function playback(doc){
 const player=createRigidPlayer(doc)
 assert.deepEqual(player.origin,[-75,-180,15])
 assert.equal(player.units,600)
 assert.equal(player.at,spec.at)
 assert.equal(player.seconds,spec.seconds)
 assert.deepEqual([...player.partIds].sort((a,b)=>a-b),[0,91,92,501,502,503])
 assert.throws(()=>player.slot(77),/unknown part/)
 function read(t){
  player.sample(spec.at+t)
  const points={}
  for(const [name,[id,rest]] of Object.entries(markers)){
   const p=player.transform(id,rest)
   near(player.transform(id,p,[0,0,0],{inverse:true}),rest)
   if(t===0||id===91||id===92)near(p,rest)
   points[name]=p
  }
  if(t===.02)near(points.ball,[-225,204,15])
  if(t<=.04)near(points.detached,points.middleLeft)
  if(t===.1)assert(distance(points.detached,points.middleLeft)>.1)
  near(points.middleRight,points.joined)
  return points
 }
 const forward=times.map(read)
 assert.deepEqual([...times].reverse().map(read).reverse(),forward)
 return forward
}
const results=[],sizes=[]
for(const scene of [full,reduced]){
 const legacy=JSON.stringify(rigidMotion(scene))
 const doc=JSON.parse(legacy)
 assert.equal(doc.format,'vision-rigid-motion-1')
 assert.deepEqual(doc.parts.map(({id,part})=>({id,part})),scene.report.parts)
 const reference=playback(doc)
 results.push(reference)
 const json=JSON.stringify(rigidMotion(scene,{compact:true}))
 const table=JSON.parse(json)
 assert.equal(table.format,'vision-rigid-motion-2')
 assert.deepEqual(table.parts.map(({id,part})=>({id,part})),scene.report.parts)
 assert.equal(table.tracks.length,3)
 const track=new Map(table.parts.map(p=>[p.part,p.track]))
 assert.equal(track.get(91),undefined)
 assert.equal(track.get(92),undefined)
 assert.equal(new Set([501,502,0].map(id=>track.get(id))).size,3)
 assert.equal(track.get(502),track.get(503))
 // Each moving ID must resolve to the original poses and sampling times,
 // including the nonuniform clocks introduced by reduction.
 for(const p of doc.parts)if(p.track){
  const row=table.tracks[track.get(p.part)]
  assert.equal(row.fps,p.track.fps)
  assert.deepEqual(row.poses,p.track.poses)
  assert.deepEqual(table.clocks[row.clock],p.track.times)
 }
 assert.deepEqual(playback(table),reference)
 // Invert the owner of the shared motion. Material IDs stay unchanged.
 for(const data of [doc,table]){
  data.parts.reverse()
  assert.deepEqual(playback(data),reference)
 }
 const bytes=[Buffer.byteLength(legacy),Buffer.byteLength(json)]
 assert(bytes[1]<bytes[0])
 sizes.push(bytes)
}
// Only source knots have a reduction guarantee. Bound displacement of each
// marker by translation error plus rotation error times its distance to zero.
for(const [i,t] of times.entries()){
 if(!knots.includes(t))continue
 for(const [name,[,rest]] of Object.entries(markers)){
  const bound=reduce.positionTolerance+reduce.angleTolerance*Math.hypot(...rest)
  assert(distance(results[0][i][name],results[1][i][name])<=bound+1e-9)
 }
}
console.log('design motion OK · six material IDs, shared seams, reverse seeks, full and reduced JSON bytes [v1,v2]',sizes)
