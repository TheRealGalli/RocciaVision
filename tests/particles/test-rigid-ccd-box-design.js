// One free-flight step. The centres have common Y/Z drift and close at
// 20 m/s on X. Their orientations are fixed only until the first impact.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'

const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=tol,x+' != '+y)
const hz=100,seconds=1/hz,at=.5,angle=Math.atan2(3,4)*180/Math.PI
const velocities=[[18,.5,-.25],[-2,.5,-.25]]
const speed=velocities[0][0]-velocities[1][0]
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,tolerance:0,frame:{center:xyz([-30,10,-10]),span:300*k},parts:[
  {name:'striker',part:7,at:xyz([-100,-10,0]),size:xyz([24,18,20]),rotate:[0,0,-angle],density:1250},
  {name:'gate',part:41,at:[0,0,0],size:xyz([20,100,60]),rotate:[0,0,angle],density:800}
 ]}
 const body=velocity=>({velocity,restitution:.5,friction:0})
 return {design,hz,fps:hz,seconds,at,floor:null,gravity:[0,0,0],maxSubsteps:1,
  properties:{striker:body(velocities[0]),gate:body(velocities[1])},exchange:{}}
}

// The gate's face normal is (4/5,3/5,0). Initial projected separation is
// 86 mm, with half spans 10 and 12*0.28 + 9*0.96 = 12 mm. First touch
// thus requires 80 mm along X. At entry the striker's leading edge is
// at (-5,-10,0) mm in the translating gate frame, inside its face.
const impactTime=.080/speed
for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=fixture(unit,k)
 const travel=speed*seconds*1000*k
 const explode={steps:[{parts:['striker'],axis:'x',travel}]}
 const model=design3d({design:spec.design,explode,detail:'full'})
 assert(model.pass)
 near(model.parts[0].mass,.024*.018*.020*1250)
 near(model.parts[1].mass,.020*.100*.060*800)
 const {path}=model.explode
 assert.equal(path.status,'interference')
 assert.equal(path.blocked,1)
 near(path.first.enter,.4)
 near(path.first.exit,.675)
 const entry=seconds*path.first.enter
 near(entry,impactTime)
 const discrete=await rigidScene(spec)
 assert.equal(discrete.report.diagnostics.impacts,0)
 const scene=await rigidScene({...spec,linearCCD:true})
 const {report,tracks,motion}=scene
 assert(report.diagnostics.linearCCD.splits>=1,'expected a split during the first tick in '+unit)
 const [hit]=report.exchange.events
 assert(hit&&hit.tick===1&&hit.impulseNs>0)
 assert.deepEqual(new Set([hit.a,hit.b]),new Set(['striker','gate']))
 near(hit.localTime,entry,1e-8)
 near(hit.time,at+impactTime,1e-8)
 near(hit.sampleTime,at+seconds)
 assert(hit.time<hit.sampleTime)
 assert.deepEqual(scene.source,model.source)

 // Locate the actual sub-tick knot, not a pose interpolated between
 // endpoints. Native point positions include both drift and frame origin.
 const player=createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(scene,{compact:true}))))
 player.sample(hit.time)
 const contactOffsets=[[15,0,0],[-5,-10,0]]
 for(const [i,{part,pivot}] of model.parts.entries()){
  const binding=motion.find(j=>j.firstPart===part)
  assert(binding)
  const track=tracks[binding.rigid]
  const index=track.times?.findIndex(t=>Math.abs(t-hit.localTime)<1e-10)
  assert(index>0&&index<track.poses.length-1,'missing native impact pose for '+part)
  const pose=track.poses[index]
  const center=player.transform(part,pivot)
  const marker=pivot.map((x,j)=>x+contactOffsets[i][j]*k*model.frame.scale)
  const contact=player.transform(part,marker)
  for(let j=0;j<3;j++){
   const expected=pivot[j]+velocities[i][j]*hit.localTime/model.frame.metresPerUnit
   near(pose[j],expected,1e-5)
   near(center[j],expected,1e-5)
   near(contact[j],[51,-54,27][j],.001)
  }
 }
 // Off-centre contact can impart spin. The nominal exit time describes
 // the unimpeded path only, not a second collision or a final orientation.
}
console.log('design_3d box CCD OK · oblique translation in mm/cm/m, 4 ms contact and native pose')
