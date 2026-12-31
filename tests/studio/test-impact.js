import assert from 'node:assert/strict'
import {impactShot,expandImpactShots} from '../../engine/impact.js'
import {parametricCloud} from '../../engine/parametric-cloud.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {compileParticleMotion,writeParticleMotion,motionRows} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'
import {fn} from '../../engine/formula.js'
import {registerImpact} from '../../mcp/impact.js'

const options={shards:30,seed:85,strength:1.4,signal:'impact',count:8192,at:.25}
const shot=impactShot(options)
assert.deepEqual(shot,impactShot(options))
assert.notDeepEqual(shot.source,impactShot({...options,seed:86}).source)
for(const v of [null,[],{shards:5},{shards:13},{shards:32},{strength:NaN},{at:1},{at:0},
  {signal:'unknown'},{seed:-1},{seed:2.4},{attack:true},{count:123}])
  assert.throws(()=>impactShot(v),/impact/)
assert.throws(()=>expandImpactShots([{impact:{},source:'a.glb'}]),/cannot be combined/)
assert.throws(()=>expandImpactShots([{impact:options,count:4096}]),/conflicting/)
assert.equal(expandImpactShots([{impact:options,camera:'locked'}])[0].curves,undefined)

// All draws use the same persistent prefix of the same volume, including both
// pressure waves. Four points per part would not be enough to inspect coverage.
const full=parametricCloud(shot.source,8192)
assert.deepEqual(full.slice(0,2048*12),parametricCloud(shot.source,2048))
assert.ok(full.every(Number.isFinite))
const parts=new Set()
for(let i=11;i<2048*12;i+=12)parts.add(full[i])
assert.equal(parts.size,32)
const joints=compileParticleMotion(shot.set.motion)
function sample(q){
 const p=options.at+(1-options.at)*q
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 writeParticleMotion(rows,34,joints,x=>typeof x==='string'?fn(x,['p'])(p):x)
 const off=rows[NR][1]
 return joints.map(({slot,pivot},i)=>{
   const m=rows.slice(off+slot*4+1,off+slot*4+4)
   const pos=m.map(r=>r[0]*pivot[0]+r[1]*pivot[1]+r[2]*pivot[2]+r[3])
   return {id:i,x:pos[0],y:pos[1],z:pos[2],m}
 })
}
const rest=sample(-.1),front=sample(.030),flying=sample(.18),settled=sample(.70),end=sample(1)
assert.ok(front[0].m[0][0]>rest[0].m[0][0])
assert.ok(front.slice(2,17).some(v=>v.y>0))
assert.ok(front.slice(17).every(v=>v.y===0))
const next=sample(.19),after=sample(.20)
for(let i=2;i<32;i++){
 const a=flying[i],b=next[i],c=after[i]
 assert.ok(a.y>0)
 assert.ok(Math.abs((c.y-2*b.y+a.y)/.0001+18000)<5,'same downward acceleration')
 assert.ok(Math.hypot(a.x,a.z)>Math.hypot(rest[i].x,rest[i].z))
 assert.ok(Math.abs(settled[i].y)<1e-6,'rests after a bounce')
 for(const row of a.m)assert.ok(Math.abs(Math.hypot(...row.slice(0,3))-1)<1e-7,'rigid fragment')
}
for(let i=0;i<32;i++)for(let r=0;r<3;r++)for(let c=0;c<4;c++)
  assert.ok(Math.abs(end[i].m[r][c]-rest[i].m[r][c])<1e-6,'return')

// Exercise both MCP forms through the real compiler without writing a project.
let run
const field=()=>({})
registerImpact((name,t,d,p,req,handler)=>{assert.equal(name,'impact');run=handler},{n:field,s:field,b:field,txt:x=>x})
const brief=run(options)[0].shot,expanded=run({...options,expand:true})[0].shot
assert.deepEqual(brief,{impact:options})
const video={size:[432,540],duration:6,fps:30,music:{start:3,timing:{hits:{impact:[4.6],kick:[4.3]}}}}
async function compile(shots,direction='cinema'){return compileParticleVideo('.','.',{shots,video,direction})}
const recipe=await compile([brief])
assert.deepEqual(recipe.data,(await compile([expanded])).data)
assert.equal(recipe.report.timeline[0].cue,'impact')
assert.equal(recipe.report.timeline[0].frame,48)
assert.equal(recipe.report.modelBytes,8192*48+16)
assert.equal(recipe.data.acts[0].world[0].set.motion.length,32)
assert.equal(recipe.data.acts[0].marks.shape,'letters')
const sigillo=await compile([brief,{from:3,environment:'menger'}],'sigillo')
assert.equal(sigillo.report.continuity.transitions.length,1)
assert.equal(sigillo.report.continuity.geometrySeconds,3)
const small=await compile([{impact:{shards:8,signal:'kick',strength:.35,at:.12}}],'manual')
assert.equal(small.report.timeline[0].cue,'none')
console.log('Impact OK · 32 persistent parts, gravity, return, score cue, MCP and Cinema / Sigillo')
