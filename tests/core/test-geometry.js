import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {planCue} from '../../engine/core/cue.js'
import {geometry,turnOutline} from '../../engine/geometry.js'
import {openVideo,closeChip} from '../../engine/video.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-geometry-'))
try{
 const outline=[[0,0],[20,0],[20,100],[0,100],[0,0]]
 assert.equal(turnOutline(outline).act.set.r7,80)
 assert.equal(turnOutline(outline).maxSampledEdgeErrorPercentOfRadius,0)
 const cone=turnOutline([[10,0],[20,100],[0,100],[10,0]],700)
 assert.equal(cone.act.set.r0,70);assert.equal(cone.act.set.r7,0)
 assert.throws(()=>turnOutline([[0,0],[1,0],[2,0],[0,0]]))
 assert.throws(()=>turnOutline([[0,0],[2,0],[2,5],[4,5],[4,0],[6,0],[6,6],[0,6]]))
 assert(turnOutline([[0,0],[10,0],[21,100],[11,100]]).warning)
 const circle=Array.from({length:256},(_,i)=>[Math.cos(i*Math.PI/128),Math.sin(i*Math.PI/128)])
 const sphere=turnOutline(circle)
 assert(sphere.profile==='ellipsoid'&&sphere.uniformError>15&&sphere.maxSampledEdgeErrorPercentOfRadius<1)
 const vase=turnOutline([[0,0],[6,0],[7,10],[4,12],[12,21],[14,27],[11,35],[-5,35],[-8,27],[-6,21],[2,12],[-1,10]])
 assert(vase.adaptive&&!vase.act.set.ovalRadius)
 const knots=[0,...Array.from({length:6},(_,i)=>vase.act.set['u'+(i+1)]),1]
 assert(knots.every((x,j)=>j===0||x>knots[j-1]))
 const all=geometry({limit:32})
 assert.equal(all.items.length,24)
 assert.equal(new Set(all.items.map(x=>x.id)).size,all.total)
 assert.equal(geometry({query:'RAZZO'}).items[0].act.world,'lathe')
 assert.throws(()=>geometry({id:'missing'}))
 for(const item of all.items){
   const {act}=geometry({id:item.id}).items[0]
   await openVideo({size:[264,330],duration:6,acts:[act]},home,{plan:true})
 }
 const data={from:3,to:13,start:10,cue:{at:.6,window:1.75},fps:24,hits:{kick:[[18,.8],[18.75,1],[19.1,.2],[22,2]]}}
 const pick=planCue(data)
 assert.equal(pick.snap,8.75);assert.equal(pick.source,'kick');assert.equal(pick.progress(pick.snap),.6)
 const no=planCue({...data,hits:{kick:[]}})
 assert.equal(no.source,'none');assert.equal(no.progress(7),.4)
 assert.throws(()=>planCue({...data,cue:{at:1}}))
 assert.throws(()=>planCue({...data,cue:{prefer:'bad'}}))
 const values=Array(40).fill(0);values[37]=1
 assert.equal(planCue({...data,hits:{},signals:{rise:{fps:2,values}}}).snap,8.5)
 assert.equal(planCue({...data,hits:{low:[19.3]}}).frame,223)
 for(const at of [.01,.2,.4,.7,.98])for(let i=0;i<101;i++){
  const p=planCue({...data,cue:{at,window:20},hits:{kick:[13+i/10]}})
  assert.equal(p.progress(3),0);assert.equal(p.progress(13),1)
  for(let f=1;f<=240;f++)assert(p.progress(3+f/24)>p.progress(3+(f-1)/24))
 }
 const scene={size:[264,330],duration:13,fps:24,music:{start:10,timing:{hits:data.hits}},acts:[
  {world:'stars'},{world:'swell',set:{amplitude:'100*p'},from:3,cue:data.cue,travel:{cut:true}}]}
 const v=await openVideo(scene,home)
 try{
  const sheet=v.sheet(8.75)
  assert.equal(sheet[34][1],.6);assert.equal(sheet[34][0],5.75);assert.equal(sheet[38][2],60)
  assert.equal(v.signalsAt(8.75).kick,1)
  const b=Buffer.from(await v.pixels(8.75));await v.pixels(11);assert(b.equals(Buffer.from(await v.pixels(8.75))))
 }finally{await v.free()}
 for(const world of ['grove','arbor','swell','summit','falls','lathe']){
  const v=await openVideo({size:[264,330],duration:4,acts:[{world}]},home)
  try{
   const p=await v.pixels(1.35)
   let n=0;for(let i=0;i<p.length;i+=4)n+=p[i+1]>20
   assert(n>100&&n<264*330*.99,world+' needs visible marks and contrast')
  }finally{await v.free()}
 }
 // Growth uses absolute time. Scrubbing back from a different shot must give identical samples.
 const found=geometry({query:'natura'})
 assert.equal(found.matched,4)
 for(const {id} of found.items){
  const {act}=geometry({id}).items[0]
  const forest=await openVideo({size:[264,330],duration:6,acts:[act]},home)
  try {
   const frame=Buffer.from(await forest.pixels(2.4))
   const later=Buffer.from(await forest.pixels(4.85))
   assert(!frame.equals(later),id+' no movement')
   assert(frame.equals(Buffer.from(await forest.pixels(2.4))),id+' unstable after seek')
  }finally{await forest.free()}
 }
 fs.mkdirSync(path.join(home,'test'));fs.writeFileSync(path.join(home,'test','work.json'),JSON.stringify(scene))
 const calls=[['geometry',{query:'mare'}],['geometry',{id:'tree'}],['cue_sheet',{project:'test',name:'work'}],['geometry',{id:'bogus'}],['geometry',{outline,height:500}],['geometry',{id:'rainforest'}]]
 const input=calls.map(([name,args],id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}})).join('\n')+'\n'
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{input,encoding:'utf8',env:{...process.env,VISIONS_HOME:home},timeout:30000})
 assert.equal(result.status,0,result.stderr)
 const replies=result.stdout.trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id)
 const value=i=>JSON.parse(replies[i].result.content[0].text)
 assert(value(0).matched>0);assert.equal(value(1).items[0].act.world,'arbor');assert.equal(value(2).acts[1].snap,8.75)
 assert(replies[3].result.isError);assert.equal(value(4).act.set.r1,50)
 assert.equal(value(5).items[0].act.world,'grove')
 console.log('OK · Geometry, cue timing, 24 recipes, 6 GPU worlds, stdio MCP')
}finally{closeChip();fs.rmSync(home,{recursive:true,force:true})}
