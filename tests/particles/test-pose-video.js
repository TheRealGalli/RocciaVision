// CPU-only. Follow actual matched packs through planning, MCP and saved recipes.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {envOf} from '../../engine/video.js'
import model from '../../engine/core/worlds/model.js'
import {writeParticleRows} from '../../engine/particle-pack.js'

const home=realpathSync(mkdtempSync(join(tmpdir(),'pose-video-'))),project='trail',base=join(home,project)
const video={size:[256,320],fps:24,duration:4,hold:0}
const source='assets/start.rvp',target='assets/end.rvp',midPose='assets/middle.rvp'
const points=[[-100,0,0],[0,20,0],[150,-10,0]],at=[.1,.2,.6]
const posePath={points,at,span:.25}
const set={paired:true,midPose,midAt:.25,posePath}
const shot={source,target,set}
const summary={layer:0,stations:3,first:.1,last:.6,span:.25,end:.85}
const compile=(s,direction='manual')=>compileParticleVideo(home,base,{video,shots:[s],direction})
function pack(file,dy,count=103,storage='raw'){
 const rows=new Float32Array(count*12)
 for(let i=0;i<count;i++)rows.set([2*i-100,dy+i%7,i%3,1,0,0,1,0,.8,.6,.4,i%2],12*i)
 writeParticleRows(base,file,rows,{storage})
}
function mcp(compact){
 const name=compact?'compact':'full'
 const request=(id,shot)=>{
   const args={project,name:id?'invalid-'+name:name,video,shots:[shot]}
   const call=compact?
     {name:'vision_run',arguments:{tool:'particle_video',args,path:'/timeline/0/posePaths'}}:
     {name:'particle_video',arguments:args}
   return JSON.stringify({id,method:'tools/call',jsonrpc:'2.0',params:call})
 }
 const input=[request(0,shot),request(1,{source,target,set:{...set,posePath:{...posePath,at:[0,.8,.2]}}})].join('\n')+'\n'
 const result=spawnSync(process.execPath,['mcp/server.js'],{input,encoding:'utf8',timeout:20000,
   env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:compact?'ai':'full'}})
 assert.equal(result.status,0,result.stderr)
 const [ok,bad]=result.stdout.trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id).map(r=>r.result)
 assert(!ok.isError,ok.content[0].text)
 const response=JSON.parse(ok.content[0].text)
 assert.deepEqual(compact?response.value:response.timeline[0].posePaths,[summary])
 const [act]=JSON.parse(readFileSync(join(base,name+'.json'),'utf8')).acts
 const saved=Array.isArray(act.world)?act.world[0].set:act.set
 assert.deepEqual(saved.posePath,posePath)
 assert.equal(saved.morph,'p')
 assert(bad.isError)
 assert.match(bad.content[0].text,/posePath/)
 assert(!existsSync(join(base,'invalid-'+name+'.json')))
}

try{
 for(const folder of ['assets','out','versions'])mkdirSync(join(base,folder),{recursive:true})
 pack(source,0)
 pack(target,100,103,'compact')
 pack(midPose,40,103,'exact')
 const {data,report}=await compile(shot)
 // Use values on the same 8-bit grid for each material. Three-pose
 // interpolation requires the exact same attributes even across codecs.
 const build=envOf(base).build
 const packed=await model.data({set:data.acts[0].set,build})
 assert.equal(packed.byteLength,report.modelBytes)
 assert.equal(packed[1],-2)
 assert.equal(packed[2],-1)
 assert.deepEqual(data.acts[0].set.posePath,posePath)
 assert.equal(data.acts[0].set.morph,'p')
 assert.equal(report.timeline[0].poseKeys,undefined)
 assert.deepEqual(report.timeline[0].posePaths,[summary])
 const ordinary=await compile({source,target,set:{paired:true,midPose,midAt:.25,morph:'p'}})
 assert.equal(ordinary.report.timeline[0].poseKeys[0].at,1)
 assert.equal(ordinary.report.timeline[0].posePaths,undefined)
 assert.equal(report.modelBytes-ordinary.report.modelBytes,Math.ceil(103/4)*16)
 assert.equal((await compile({source,target})).data.acts[0].set.morph,'smooth(.12,.82,p)')
 assert.equal((await compile({...shot,set:{...set,morph:'1-p'}})).data.acts[0].set.morph,'1-p')
 assert.equal((await compile({...shot,effect:'morph'})).data.acts[0].set.morph,'smooth(.12,.82,p)')
 const layered=await compile({source,layers:[shot]})
 assert.equal(layered.data.acts[0].world[1].set.morph,'p')
 assert.deepEqual(layered.report.timeline[0].posePaths,[{...summary,layer:1}])
 await assert.rejects(compile({...shot,set:{...set,wavePath:{points}}}),/posePath/)
 await assert.rejects(compile({...shot,set:{...set,posePath:{...posePath,span:.6}}}),/posePath/)
 await assert.rejects(compile({...shot,set:{...set,paired:false}}),/posePath/)
 mcp(false)
 mcp(true)
 const pair={source,target,set:{paired:true,posePath:{points,span:.25,radius:30}}}
 const trail=await compile(pair)
 assert.deepEqual(trail.report.timeline[0].posePaths,[{...summary,first:0,last:.75,end:1,radius:30}])
 const paired=await model.data({set:trail.data.acts[0].set,build})
 assert.equal(paired.byteLength,trail.report.modelBytes)
 assert.equal(paired[1],-2)
 assert.equal(paired[2],0)
 const plane=z=>({parametric:[{part:2,position:['u','v',z]}]})
 const procedural=await compile({...pair,source:plane(0),target:plane('u*v'),count:128})
 assert.equal(procedural.report.timeline[0].posePaths[0].radius,30)
 assert.equal((await model.data({set:procedural.data.acts[0].set,build})).byteLength,procedural.report.modelBytes)
 const shorter='assets/short.rvp'
 pack(shorter,80,100)
 await assert.rejects(compile({...pair,target:shorter}),/posePath: matched RVP counts differ/)
 await assert.rejects(compile({...shot,target:shorter}),/Matched RVP counts differ/)
 await compile({...pair,target:shorter,count:100})
 await assert.rejects(compile({...pair,target:undefined}),/posePath/)
 await assert.rejects(compile({...pair,set:{...pair.set,posePath:{...posePath,radius:0}}}),/posePath/)
 console.log('Pose video OK · staggered and ordinary poses, layers, RVP prefixes, full and compact MCP')
}finally{
 rmSync(home,{recursive:true,force:true})
}
