// Eighteen physics ticks. The rotor spins freely about local Z. A separate
// impact at tick 9 adds a pose away from both regular sampling grids.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'

const design={unit:'mm',frame:{center:[45,80,-24],span:900},parts:[
 {name:'rotor',part:7,at:[110,220,-30],size:[120,90,80],rotate:[23,-31,47],density:1000},
 {name:'pad',part:0,at:[-300,10,-20],size:[180,20,180],density:1000},
 {name:'ball',part:31,radius:30,density:1200}
],constraints:[{a:'ball.bottom',b:'pad.top',offset:[0,70,0]}]}
const {parts:[rotor],frame}=design3d({design,detail:'full'})
const speed=80,[X,Y,Z]=rotor.axes
const spec={design,at:1.75,hz:120,fps:20,seconds:.15,floor:null,gravity:[0,0,0],exchange:{},
 properties:{rotor:{angularVelocity:Z.map(x=>speed*x)},pad:{fixed:true},ball:{velocity:[0,-1,0]}}}
const fracture={body:'rotor',firstPart:50,cuts:[[.17,.69],[],[]],energy:5}
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
function point(x,t){
 const c=Math.cos(speed*t),s=Math.sin(speed*t)
 return rotor.pivot.map((v,k)=>v+frame.scale*(x*(c*X[k]+s*Y[k])+40*Z[k]))
}
const reduce={positionTolerance:.01,angleTolerance:.0001}
function replay(scene,ids){
 const player=createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(scene,{compact:true}))))
 assert.deepEqual(player.origin,[-45,-80,24])
 assert.equal(player.units,1000) // one model unit per millimetre
 let error=0
 for(let i=0;i<=36;i++){
  const t=i/(2*spec.hz)
  player.sample(spec.at+t)
  for(const [j,x] of [-60,12,60].entries()){
   const actual=player.transform(ids[j],point(x,0))
   error=Math.max(error,distance(actual,point(x,t)))
  }
 }
 return error
}

let impact
for(const cuts of [false,true]){
 const input=cuts?{...spec,fracture}:spec
 const ids=cuts?[50,51,52]:[7,7,7]
 const coarse=await rigidScene(input)
 const r=coarse.report
 assert.equal(r.diagnostics.impacts,1)
 assert.equal(r.diagnostics.limitedTicks,0)
 assert.equal(r.events[0].tick,9)
 assert.deepEqual(r.breaks,[])
 assert.equal(r.fps,20)
 assert.equal(r.hz,120)
 assert.equal(r.poses,10)
 // The first interval spans four radians. Halfway through, the short
 // quaternion arc places the end marker on the opposite side of the rotor.
 const alias=replay(coarse,ids)
 assert(Math.abs(alias-120)<.0001)
 const {sampling}=r
 assert(sampling,'missing sampling recommendation at 80 rad/s and 20 fps')
 assert.equal(sampling.recommendedFps,30)
 assert(Math.abs(sampling.peakRadPerSec-speed)<1e-8)
 assert(sampling.peakRadPerSec>=Math.PI*r.fps)
 assert(sampling.peakRadPerSec<Math.PI*sampling.recommendedFps)
 // Include the off-grid impact and the final short interval. Count the
 // sphere and every cell before sharing, never the fixed pad.
 const ticks=[0,4,8,9,12,16,18]
 assert.equal(sampling.poses,ticks.length*(cuts?4:2))
 const quiet=await rigidScene({...input,reduce,eventLimit:0})
 assert.deepEqual(quiet.report.sampling,sampling)
 assert.deepEqual(quiet.report.events,[])
 assert(quiet.report.poses<r.poses)

 const fine=await rigidScene({...input,fps:sampling.recommendedFps})
 const result=fine.report
 assert.equal(result.fps,30)
 assert(!Object.hasOwn(result,'sampling'))
 assert.equal(result.poses,2*ticks.length)
 assert.equal(sampling.poses,fine.motion.length*ticks.length)
 for(const track of fine.tracks)assert.deepEqual(track.times,ticks.map(t=>t/spec.hz))
 const error=replay(fine,ids)
 assert(error<.0001,'rotor marker error '+error+' mm')
 // The reporting clock changes. The solver clock, SI contact, shape,
 // damage and original material IDs must be identical.
 for(const field of ['hz','at','seconds','parts','events','breaks','diagnostics','fracture','damage','origin','units'])
  assert.deepEqual(result[field],r[field],field)
 assert.deepEqual(result.exchange,{...r.exchange,fps:30})
 assert.deepEqual(fine.source,coarse.source)
 const [hit]=result.exchange.events
 assert.deepEqual([hit.a,hit.b,hit.speedMps],['pad','ball',1])
 assert(hit.impulseNs>0)
 if(impact)assert.deepEqual(hit,impact)
 impact=hit
 console.log(cuts?'cut':'whole',{alias,error,poses:sampling.poses,impulseNs:hit.impulseNs})
}
