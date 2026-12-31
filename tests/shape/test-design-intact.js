// Free rotation about the local Z axis. Eight CPU steps and five pose knots.
// Compare the same physical point on both sides of each material interface.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'

const design={unit:'mm',frame:{center:[75,450,-50],span:1500},parts:[
 {name:'block',part:7,at:[110,600,-90],size:[800,350,240],rotate:[23,-31,47],density:100},
 {name:'bead',part:0,at:[-600,100,-90],radius:20,density:500}
]}
const {parts:[box],frame}=design3d({design,detail:'full'})
const speed=6,velocity=[.2,-.12,.08]
const spec={design,at:1.75,hz:50,fps:25,seconds:.16,floor:null,gravity:[0,0,0],
 properties:{block:{angularVelocity:box.axes[2].map(x=>speed*x),velocity},bead:{velocity:[.1,0,0]}}}
const reduce={positionTolerance:.001,angleTolerance:.00001}
const single={body:'block',firstPart:50,cuts:[[.17,.69],[],[]],energy:5,mode:'groups',bonds:{radius:.05}}
const progressive={...single,progressive:true,accumulate:true}
const grid={body:'block',firstPart:50,cuts:[[.17,.69],[.37],[]],energy:5}
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const play=(scene,compact)=>createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(scene,{compact}))))

// In this torque-free case local Z is a principal axis. The uncut reference
// should follow a circular arc plus uniform translation in the model frame.
function point([x,y,z],t=0){
 const c=Math.cos(speed*t),s=Math.sin(speed*t)
 const [X,Y,Z]=box.axes
 return box.pivot.map((v,k)=>v+frame.scale*(
  X[k]*(c*x-s*y)+Y[k]*(s*x+c*y)+Z[k]*z+1000*velocity[k]*t))
}
function seams(scene,fracture){
 const cells=new Map(scene.source.rigidBodies.map(b=>[b.firstPart,b]))
 const [xs,ys]=fracture.cuts.map(cuts=>[0,...cuts,1])
 const pairs=[]
 for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
  const id=fracture.firstPart+j*(xs.length-1)+i
  const x=(xs[i]+xs[i+1]-1)*400,y=(ys[j]+ys[j+1]-1)*175
  assert(distance(cells.get(id).position,point([x,y,0]))<1e-9)
  if(i+2<xs.length)pairs.push([id,id+1,[(xs[i+1]-.5)*800,y,120]])
  if(j+2<ys.length)pairs.push([id,id+xs.length-1,[x,(ys[j+1]-.5)*350,-120]])
 }
 return pairs
}

for(const options of [{},{reduce}]){
 const whole=await rigidScene({...spec,...options})
 for(const fracture of [progressive,single,grid]){
  const scene=await rigidScene({...spec,fracture,...options})
  assert.equal(scene.report.diagnostics.impacts,0)
  assert.deepEqual(scene.report.breaks,[])
  assert.deepEqual(scene.report.origin,[-45,-270,30])
  assert.equal(scene.report.units,600)
  // The distant bead ensures actual reduction even if cell poses are locked.
  if(options.reduce)assert(scene.report.reduction.reduced>0)
  const pairs=seams(scene,fracture)
  assert.equal(pairs.length,fracture===grid?7:2)
  // Every cell keeps its material ID while sharing one motion. The bead
  // has an independent track even though it also moves at constant speed.
  const tracks=new Map(scene.motion.map(j=>[j.firstPart,j.rigid]))
  const common=tracks.get(fracture.firstPart)
  assert(Number.isInteger(common)&&Number.isInteger(tracks.get(0)))
  assert.notEqual(common,tracks.get(0))
  for(const [a,b] of pairs){
   assert.equal(tracks.get(a),common)
   assert.equal(tracks.get(b),common)
  }
  const label=(fracture.progressive?'progressive':fracture.mode??'all')+(options.reduce?' reduced':' full')
  const players=[false,true].map(compact=>[play(scene,compact),play(whole,compact)])
  let knotGap=0,betweenGap=0,offset=0
  // Eleven arbitrary seeks include all knots, half and quarter intervals.
  for(const ms of [0,20,40,60,80,100,120,140,160,50,10]){
   const t=ms/1000
   const readings=players.map(([pieces,reference])=>{
    pieces.sample(spec.at+t)
    reference.sample(spec.at+t)
    return pairs.map(([a,b,local])=>{
     const rest=point(local),expected=reference.transform(box.part,rest)
     const left=pieces.transform(a,rest),right=pieces.transform(b,rest)
     assert(distance(expected,point(local,t))<.0002)
     const gap=distance(left,right),error=Math.max(distance(left,expected),distance(right,expected))
     if(ms%40===0)knotGap=Math.max(knotGap,gap)
     else betweenGap=Math.max(betweenGap,gap)
     offset=Math.max(offset,error)
     return [left,right,expected]
    })
   })
   assert.deepEqual(readings[0],readings[1])
  }
  console.log(label,{knotGap,betweenGap,offset})
  assert.equal(knotGap,0,label+' opened a seam at a knot')
  assert.equal(betweenGap,0,label+' opened a seam during interpolation')
  // Seven decimal places in the output quaternion and distinct reduction
  // knots on the uncut reference affect off-centre markers slightly.
  assert(offset<.0002,label+' departed from the uncut reference')
 }
}
