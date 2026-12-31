import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {fn} from '../../engine/formula.js'
import {directAct} from '../../engine/particle-score.js'
import {kickMotionAt} from '../../engine/core/stage.js'
import {restView,choreograph,automaticView} from '../../engine/cinema.js'
import {writeParticleRows} from '../../engine/particle-pack.js'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-cinema-'))
const video={size:[256,320],fps:30,duration:9,music:{timing:{hits:{kick:[1,4,8]}}}}
const source={parametric:[{position:['cos(u*tau)*300','v*700','sin(u*tau)*300']}]}
const shots=[{source,count:4096,target:{text:'A'}},{from:3,environment:'menger'},{from:6,source,count:4096,camera:'locked',set:{turn:15}}]
const before=structuredClone(shots)
const compile=(direction,shots0=shots)=>compileParticleVideo(home,home,{video,direction,shots:shots0})
const rad=Math.PI/180
function sheet(yaw,angle,{mirror=false,closed=false,thickness=0,scatter=false}={}){
 const a=yaw*rad,b=angle*rad,{sin,cos}=Math
 const normal=[sin(a)*cos(b),sin(b),cos(a)*cos(b)]
 const right=[cos(a),0,-sin(a)],up=[-sin(a)*sin(b),cos(b),-cos(a)*sin(b)]
 const rows=new Float32Array(400*12)
 for(let i=0;i<400;i++){
   const x=(i%20-9.5)*35,y=(Math.floor(i/20)-9.5)*26
   const sign=closed?(i%2?-1:1):mirror&&x<0?-1:1
   const z=closed?sign*2:thickness*Math.sin(i*15)
   const xyz=right.map((r,j)=>r*x+up[j]*y+normal[j]*z)
   rows.set([...xyz,1,...normal.map(v=>sign*v),0,1,1,1,0],i*12)
 }
 if(scatter)for(let i=0;i<4;i++)rows.set([899,899,-899],i*12)
 return {rows,normal}
}
// Evaluate the actual shot curves against the known surface direction.
// Small, deterministic CPU sweep. No rendered film or extra GPU uploads.
function checkAngles(){
 const {sin,cos}=Math
 let worst=1,count=0
 for(const a of [-155,-90,-35,35,90,155,180])for(const b of [-90,-70,-30,0,30,70,90]){
   const {rows,normal:[x,y,z]}=sheet(a,b,{scatter:true})
   const view=restView(rows)
   assert(view.normal&&!view.mirrored)
   assert(view.radius<450)
   const [act]=choreograph([{world:'model',set:{spin:0}}],[{}],{acts:[{from:0,to:6}]},new Set(),{},false,[view])
   const [roll,tilt,turn,az,el]=[act.set.roll,act.set.tilt,act.set.turn,act.camera.turn,act.camera.tilt].map(expr=>fn(expr,['p']))
   for(let i=0;i<=60;i++){
     const t=i/60,r=roll(t)*rad,k=tilt(t)*rad,h=(az(t)-turn(t))*rad,e=el(t)*rad
     const X=x*cos(r)-y*sin(r),Y=x*sin(r)+y*cos(r)
     const dot=cos(e)*(sin(h)*X+cos(h)*(Y*sin(k)+z*cos(k)))+sin(e)*(Y*cos(k)-z*sin(k))
     worst=Math.min(worst,dot)
     count++
   }
 }
 console.log('Sheet views',count,'minimum facing',worst)
 assert(worst>.4)
}
try{
 checkAngles()
 assert.equal(restView(sheet(127,-31,{mirror:true}).rows).mirrored,true)
 assert.equal(restView(sheet(127,-31,{closed:true}).rows).mirrored,false)
 assert.equal(restView(sheet(127,-31,{thickness:180}).rows).normal,undefined)
 assert.equal(restView(sheet(0,0).rows).normal,undefined)
 for(const opts of [{set:{turn:0}},{camera:'locked'},{motion:{tilt:10}},{set:{worldLight:0}},
   {curves:[{target:'layers.0.set.roll'}]},{target:'assets/next.rvp'}])assert(!automaticView(opts))
 const iris='assets/iris.rvp'
 writeParticleRows(home,iris,sheet(129,-33).rows)
 const off=await compile('cinema',[{source:iris,effect:'still',mark:'pixel',set:{high:12,bright:.18}},
   {source:iris,from:3,set:{turn:19}},{source:iris,from:6,camera:'locked'}])
 assert.equal(off.report.timeline[0].restView.yaw,-129)
 assert.equal(off.report.timeline[0].restView.elevation,-33)
 assert.equal(off.data.acts[0].world[0].set.turn,-129)
 assert.equal(off.data.acts[0].world[0].set.high,12)
 assert.equal(off.data.acts[0].world[0].set.bright,.18)
 assert(!off.report.timeline[1].restView&&!off.report.timeline[2].restView)
 assert.equal(off.data.acts[1].world[0].set.turn,19)
 const keys=[[0,0],[.1,2],[.4,4],[.65,4],[.95,-1],[1,-3]]
 const curve=directAct({world:'model'},{curves:[{target:'set.y',keys,easing:'pchip'}]})
 const f=fn(curve.set.y,['p'])
 for(const [j,[t,v]] of keys.entries()){
   assert(Math.abs(f(t)-v)<1e-8)
   if(!j)continue
   const [a,u]=keys[j-1]
   for(let n=0;n<100;n++){
     const x=f(a+(t-a)*n/100)
     assert(x>=Math.min(u,v)-1e-9&&x<=Math.max(u,v)+1e-9)
   }
 }
 assert((f(.10001)-f(.09999))/.00002>5)
 assert.equal(f(-1),0)
 assert.equal(f(2),-3)
 const hits=[[1,.5],[1.5,1],[1.55,1]]
 assert.equal(kickMotionAt(hits,1),0)
 assert(Math.abs(kickMotionAt(hits,1.1)-.5)<1e-8)
 assert.equal(kickMotionAt(hits,2),0)
 for(let n=0;n<120;n++){
   const k=kickMotionAt(hits,2-n/60)
   assert(k>=0&&k<=1)
 }
 const points=new Float32Array(512*12)
 for(let n=0;n<512;n++)points.set([(n%32-15.5)*22,0,Math.floor(n/32)*40-300,1,
   0,n%32<16?1:-1,0,0,1,1,1,n%32<16?0:1],n*12)
 const file='assets/folds.rvp'
 writeParticleRows(home,file,points)
 const mixed=await compile('cinema',[{source:file},{from:3,source:file,count:256,set:{twoSided:0}},
   {from:6,source:file,camera:'locked',light:{shoulder:0}}])
 assert.equal(mixed.report.timeline[0].restView.mirrored,true)
 assert.equal(mixed.report.timeline[1].restView.samples,256)
 assert(!mixed.report.timeline[2].restView)
 assert.equal(mixed.data.acts[0].world[0].set.twoSided,1)
 assert.equal(mixed.data.acts[0].world[0].set.worldLight,1)
 assert.equal(mixed.data.acts[1].world[0].set.twoSided,0)
 assert.equal(mixed.data.acts[2].light.shoulder,0)
 assert.equal(mixed.data.acts[2].camera.tilt,0)
 const manual=await compile('manual',[{source:file}])
 assert.equal(manual.data.acts[0].set.worldLight,undefined)
 assert.equal(manual.data.acts[0].light?.shoulder,undefined)
 const {data,report}=await compile('cinema')
 assert.deepEqual(shots,before)
 assert.equal(report.frames,270)
 const [a,b,c]=data.acts
 assert.equal(a.marks.shape,'letters')
 assert.equal(a.world[1].name,'mist')
 assert.match(a.world[0].set.turn,/smooth/)
 assert.match(a.camera.distance,/kick/)
 assert.ok(b.travel.seconds>0&&b.travel.seconds<3)
 assert.equal(c.camera.turn,0)
 assert.equal(c.world[0].set.turn,15)
 assert.equal((await compile('manual')).data.acts[0].world,'model')
 await assert.rejects(compile('bogus'),/manual/)
 const tiny=await compile('cinema',[{environment:'fog'},{from:.2,environment:'nave'},{from:.42,environment:'sea'}])
 assert.ok(tiny.data.acts[1].travel.seconds<.2)
 const stage=await openVideo(data,home)
 try{
   assert.notDeepEqual(stage.sheet(.1,0)[2],stage.sheet(1.3,0)[2])
   assert.equal(stage.signal('kick',1),1)
   assert.equal(stage.signal('kickMotion',1),0)
   assert(Math.abs(stage.signal('kickMotion',1.1)-1)<1e-6)
   assert.equal(stage.sheet(1.1,0)[1][0],1)
   const start=Buffer.from(await stage.pixels(.3))
   for(const t of [1.32,2.96,4.5,6.1])assert(!start.equals(Buffer.from(await stage.pixels(t))))
   assert.deepEqual(start,Buffer.from(await stage.pixels(.3)))
 }finally{await stage.free();closeChip()}
 const list=mode=>JSON.parse(execFileSync(process.execPath,['mcp/server.js'],{env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:mode},encoding:'utf8',input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n'})).result.tools.map(t=>t.name)
 const normal=list(''),full=list('full')
 assert.ok(full.length>normal.length && full.includes('live')&&!normal.includes('live'))
 for(const n of ['asset','particles','particle_video','particle_catalog','sheet','render','check','letters'])assert(normal.includes(n))
 console.log('Cinema GPU, score, MCP',normal.length,full.length)
}finally{fs.rmSync(home,{recursive:true,force:true})}
