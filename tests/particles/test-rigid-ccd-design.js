// A sphere and a free slab pass completely through each other within one
// discrete tick. The nominal exploded path uses their relative displacement.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y,tol=1e-10)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=tol,x+' != '+y)
const hz=100,seconds=1/hz,at=1.25
const ballSpeed=18,slabSpeed=-2,closing=ballSpeed-slabSpeed,restitution=.5
const ballMass=1200*4*Math.PI*.02**3/3,slabMass=800*.02*.08*.06
const impulse=(1+restitution)*closing/(1/ballMass+1/slabMass)
const impactTime=.080/closing
function fixture(unit,k){
 const design={unit,tolerance:0,frame:{center:[-40,10,-5].map(x=>x*k),span:300*k},parts:[
  {name:'ball',part:7,at:[-110*k,20*k,-10*k],radius:20*k,density:1200},
  {name:'slab',part:41,at:[0,20*k,-10*k],size:[20*k,80*k,60*k],density:800}
 ]}
 const body=v=>({velocity:[v,0,0],restitution,friction:0})
 return {design,hz,fps:hz,seconds,at,floor:null,gravity:[0,0,0],maxSubsteps:1,
  properties:{ball:body(ballSpeed),slab:body(slabSpeed)},exchange:{}}
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=fixture(unit,k)
 const travel=closing*seconds*1000*k
 const explode={steps:[{parts:['ball'],axis:'x',travel}]}
 const model=design3d({design:spec.design,explode,detail:'full'})
 assert(model.pass)
 near(model.parts[0].mass,ballMass)
 near(model.parts[1].mass,slabMass)
 const {path}=model.explode
 assert.equal(path.status,'interference')
 assert.equal(path.blocked,1)
 near(path.first.enter,.4)
 near(path.first.exit,.7)
 const entry=seconds*path.first.enter
 near(entry,impactTime)
 // With a single endpoint check, both bodies are already clear again.
 const discrete=await rigidScene(spec)
 assert.equal(discrete.report.diagnostics.impacts,0)

 const scene=await rigidScene({...spec,linearCCD:true})
 const {report:r}=scene
 assert.equal(r.diagnostics.impacts,1)
 assert.equal(r.diagnostics.linearCCD.splits,1)
 assert.equal(r.exchange.events.length,1)
 const [hit]=r.exchange.events
 assert.equal(hit.tick,1)
 assert.deepEqual(new Set([hit.a,hit.b]),new Set(['ball','slab']))
 assert.deepEqual(hit.partsA,hit.a==='ball'?[7]:[41])
 assert.deepEqual(hit.partsB,hit.b==='ball'?[7]:[41])
 near(hit.localTime,entry,1e-8)
 near(hit.time,at+impactTime,1e-8)
 near(hit.sampleTime,at+seconds)
 near(hit.speedMps,closing)
 near(hit.impulseNs,impulse,1e-8)
 near(r.events[0].impulse,impulse,1e-8)
 // The moving slab's left face is at -18 mm when the ball arrives.
 near(hit.pointMetres[0],-.010+slabSpeed*impactTime,2e-7)
 near(hit.pointMetres[1],.020)
 near(hit.pointMetres[2],-.010)
 assert.deepEqual(scene.source,model.source)
 assert.equal(scene.tracks.length,2)
 for(const track of scene.tracks){
  const q=track.poses.at(-1).slice(3)
  near(Math.hypot(...q.slice(0,3)),0)
  near(Math.abs(q[3]),1)
 }
}
console.log('design_3d linear CCD OK · free sphere and slab, mm/cm/m, one tick, SI impulse',impulse)
