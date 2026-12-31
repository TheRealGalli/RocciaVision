import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)
const sum=(list,f)=>list.reduce((s,t)=>s+f(t),0)
const cube={size:[2,2,2],friction:0,restitution:.5}
const recipe={hz:32,iterations:32,maxSubsteps:1,linearCCD:false,gravity:[0,0,0],floor:null,bodies:[
 {...cube,id:'block',mass:3,position:[0,0,0]},
 {...cube,id:'hammer',mass:1,position:[0,0,2.25],velocity:[0,0,-8]}
]}

// The gap closes exactly at the end of one tick. Momentum and restitution
// give final Z velocities -3 and +1. Both cubes have I = 2m/3 on each axis.
const raw=createGranular(recipe).prime().step()
assert.equal(raw.events.length,1)
const [hit]=raw.events
near(hit.time,1/32)
near(hit.impulse,9)
near(raw.bodies[0].velocity[2],-3)
near(raw.bodies[1].velocity[2],1)
const kinetic=sum(raw.bodies,b=>b.mass*(.5*Math.hypot(...b.velocity)**2+Math.hypot(...b.angularVelocity)**2/3))
const work=32-kinetic
near(work,18)

// Read normal impulses from the unfractured solver's contact cache.
// Four corners need not share the impulse equally. All approach at 8
// and rebound at 4, so each contributes (8 - 4) * J / 2 before capping.
const held=raw.save().held
assert.equal(held.size,1)
const points=[...held.values()][0].map(({arm:[x,y],p})=>{
 assert.ok(p>0)
 near(Math.abs(x),1)
 near(Math.abs(y),1)
 return {point:[x,y,1],energy:2*p}
})
assert.equal(new Set(points.map(c=>c.point.join(','))).size,4)
near(sum(points,c=>c.energy),work)

// The three midplanes each have four unit squares. From any corner
// their squared distances on each plane are 1, 2, 2 and 3. A coordinate
// on the opposite side of a half-square adds one to the squared distance.
const norm=3*(1/1.25+2/2.25+1/3.25)
function share({axis,a},point){
 let d2=1
 for(let k=0;k<3;k++){
  if('XYZ'[k]===axis)continue
  const side=(a>>k)&1 // X, Y, Z cell bits, firstPart = 0
  if(side!==Number(point[k]>0))d2++
 }
 return 1/((.25+d2)*norm)
}

async function check(distributed){
 const bonds={radius:.5,detail:true,...(distributed?{distributed:true}:{})}
 const fracture={body:'block',grid:[2,2,2],energy:120,bonds}
 const scene=await rigidScene({...recipe,seconds:1/32,fracture})
 const {damage,events,breaks,diagnostics}=scene.report
 assert.equal(diagnostics.impacts,1)
 assert.equal(events.length,1)
 near(events[0].impulse,9)
 assert.equal(breaks.length,0)
 assert.equal(damage.hits,1)
 near(damage.peak,work)
 near(damage.absorbed,work)
 near(damage.remaining,120-work)
 const {faces,distribution}=damage.bonds
 if(distributed)assert.deepEqual(distribution,{hits:1,points:4,multiPointHits:1,maxPoints:4,fallbackHits:0})
 else assert.ok(!('distribution' in damage.bonds))
 assert.equal(faces.length,12)
 near(sum(faces,f=>f.absorbed),work)
 for(const face of faces){
  const expected=distributed?sum(points,c=>c.energy*share(face,c.point)):work*share(face,hit.point)
  near(face.absorbed,expected)
 }
 return scene
}

const single=await check(false)
const spread=await check(true)
assert.deepEqual(spread.report.events,single.report.events)
assert.deepEqual(spread.tracks,single.tracks)
const before=single.report.damage.bonds.faces,after=spread.report.damage.bonds.faces
assert.ok(after.some((f,i)=>Math.abs(f.absorbed-before[i].absorbed)>.1))
