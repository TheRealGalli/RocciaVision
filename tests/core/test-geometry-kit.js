import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createCanvas} from '@napi-rs/canvas'
import {buildGeometry} from '../../engine/geometry-kit.js'
import {branchesAt,poseAt,validateGeometry} from '../../engine/core/geometry-player.js'
import {sourceOf,openVideo,closeChip} from '../../engine/video.js'
import {references} from '../../engine/references.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-kit-')),base=path.join(home,'lab')
try{
 const assets=path.join(base,'assets')
 fs.mkdirSync(assets,{recursive:true})
 const c=createCanvas(160,160),g=c.getContext('2d')
 g.fillStyle='white';g.beginPath();g.arc(80,80,68,0,Math.PI*2);g.fill()
 g.clearRect(60,60,40,40)
 fs.writeFileSync(path.join(assets,'mask.png'),c.toBuffer('image/png'))
 const calls=[
  ['trace_outline',{name:'ring',file:'assets/mask.png',channel:'alpha',tolerance:2}],
  ['terrain_mesh',{name:'land',grid:65,error:.009}],
  ['branch_growth',{name:'tree',rounds:5}],
  ['solve_chain',{name:'arm',limits:[[0,155]],targets:[[0,140,20],[1,50,-60],[2,180,-50],[3,140,20]]}]
 ]
 const input=calls.map(([name,args],id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:{project:'lab',...args}}})).join('\n')+'\n'
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{input,encoding:'utf8',env:{...process.env,VISIONS_HOME:home},timeout:30000})
 assert.equal(result.status,0,result.stderr)
 const replies=result.stdout.trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id)
 assert.equal(replies.length,4)
 const outputs=replies.map(r=>{assert(!r.result?.isError&&r.result?.content,JSON.stringify(r));return JSON.parse(r.result.content[0].text)})
 const [a,b,d,e]=outputs.map(o=>o.stats)
 assert(a.holes===1&&a.after<a.before&&a.maxErrorAt1080<=2)
 assert(b.triangles<b.full&&b.maxError<=.009)
 assert(d.segments>100&&d.levels>5)
 assert(e.maxTipError<.01&&e.maxLengthError<.0001&&e.maxStepDegrees<15)
 const docs=outputs.map(o=>JSON.parse(fs.readFileSync(path.join(base,Object.values(o.pictures)[0].geometry),'utf8')))
 const lines=branchesAt(docs[2].data.segments,1.3,3,.12)
 docs[2].data.segments.forEach(([p],i)=>{if(p>=0)assert.deepEqual(lines[i].slice(0,2),lines[p].slice(2,4))})
 for(let i=0;i<100;i++){
  const pts=poseAt(docs[3].data,i*.0311)
  for(const [j,l] of [120,96].entries())assert(Math.abs(Math.hypot(...pts[j+1].map((x,k)=>x-pts[j][k]))-l)<1e-8)
 }
 const fixed=await buildGeometry(base,'terrain_mesh',{name:'fixed',file:'assets/mask.png',grid:33,error:0})
 assert.equal(fixed.stats.maxError,0)
 const far=await buildGeometry(base,'solve_chain',{name:'farArm',targets:[[0,900,20]]})
 assert(far.stats.unreachable===1&&far.stats.missesOverOne===1)
 assert((await buildGeometry(base,...calls[2])).reused)
 await assert.rejects(buildGeometry(base,'branch_growth',{name:'tree',seed:61}),/exists/)
 await assert.rejects(buildGeometry(base,'branch_growth',{name:'big',ruleX:'XXXXXXXX',rounds:9}),/symbols/)
 await assert.rejects(buildGeometry(base,'branch_growth',{name:'bad',ruleX:'F[+X'}),/Unbalanced/)
 await assert.rejects(buildGeometry(base,'solve_chain',{name:'bad',targets:[[0,5,5],[0,2,2]]}),/increasing/)
 await assert.rejects(buildGeometry(base,'trace_outline',{name:'bad',file:'../mask.png'}))
 fs.symlinkSync(path.join(assets,'mask.png'),path.join(assets,'link.png'))
 await assert.rejects(buildGeometry(base,'trace_outline',{name:'bad',file:'assets/link.png'}))
 assert.throws(()=>validateGeometry({...docs[1],data:{...docs[1].data,t:[-1,2,3]}}))
 assert((await references(home,{query:'albero',kind:'geometry'})).hits.some(h=>h.file==='assets/tree.geo.json'))
 const views=outputs.map(o=>[o.pictures,o.act])
 views.push([{inkArm:{chain:'assets/arm.geo.json',ink:{format:'vision-ink-1',camera:[[0,80,0,290,0,0]],layers:[0,1].map(bone=>({bone,paths:[{d:'M0 0 L'+[120,96][bone]+' 0',stroke:'#ddecff',width:10}]}))}}},{picture:'inkArm'}])
 for(const [pictures,act] of views){
  const k=act.picture,{source,spec}=await sourceOf(k,pictures[k])
  const q=await source.open(spec,{base,W:240,H:240})
  try{
   const first=await q.frame(.7),later=await q.frame(2.1)
   assert.deepEqual(await q.frame(.7),first,k)
   if(!q.still)assert.notDeepEqual(first,later,k)
  }finally{await q.close()}
  if(process.env.VISION_KIT_CPU_ONLY)continue
  const v=await openVideo({size:[264,330],duration:3,pictures,acts:[act]},base)
  try{
   const p=await v.pixels(1.7)
   let n=0;for(let i=0;i<p.length;i+=4)n+=p[i+1]>20
   assert(n>30&&n<264*330*.99,k+' visible in video, got '+n)
  }finally{await v.free()}
 }
 console.log('Geometry kit OK · 4 MCP tools, contour holes, terrain error, connected branches, rigid joints, attached ink, seek, bounds, archive'+(process.env.VISION_KIT_CPU_ONLY?'':' and GPU'))
}finally{closeChip();fs.rmSync(home,{recursive:true,force:true})}
