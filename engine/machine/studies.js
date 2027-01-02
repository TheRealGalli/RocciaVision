// Fixed registry of deterministic, local solvers. No runtime imports from input.
import {check,keys} from './runtime.js'
import {gearMesh} from './mesh.js'
import {backlash} from './backlash.js'
import {solid} from './solid.js'
import {fluid} from './fluid.js'
import {aero} from './aero.js'
import {heat} from './heat.js'
import {magnet} from './magnet.js'
import {dielectric} from './dielectric.js'
import {gridFlight} from './grid-flight.js'
import {calibration} from './calibration.js'
import {fracture} from './fracture.js'
import {damage} from './damage.js'
import {cohesive} from './cohesive.js'
import {fragments} from './fragments.js'
import {shadeSurface,interfaceRay} from './optics.js'
import {piston} from './piston.js'

function coupledField(input){
 keys(input,['shape','dx','electric','magnetic','particles','gravity','hz','steps','every'])
 const {shape,dx,electric,magnetic,...flight}=input
 keys(electric,['epsilonR','fixed','charge'])
 keys(magnetic,['muR','field'])
 const e=dielectric({shape,dx,...electric})
 const b=magnet({shape,dx,...magnetic})
 check(b.converged,'unconverged magnetostatic solution, reduce contrast or refine the domain')
 const result=gridFlight({shape,dx,E:e.E,B:b.B,...flight})
 return {...result,field:{electricResidual:e.relativeResidual,magneticResidual:b.residual,
  energy:e.energy,fluxIn:b.fluxIn,fluxOut:b.fluxOut}}
}

// Loading is prescribed. Flight starts at the last deformed sample; release
// velocities are independent data, never inferred from dissipated energy.
function rupture(input){
 keys(input,['test','specimen','release'])
 const {test,specimen,release}=input
 keys(specimen,['area','nodes','bonds','frames'])
 const material=calibration(test)
 const {young,strength,toughness}=material
 const result=cohesive({...specimen,young,strength,toughness})
 const output={...result,material}
 if(release!==undefined){
  keys(release,['velocities','masses','partIds','gravity','seconds','fps','scale'])
  check(result.frames.length&&result.broken.length,'flight requires a fractured specimen')
  const positions=result.frames.at(-1).nodes
  output.flight=fragments({...release,groups:result.groups,positions})
 }
 return output
}

function pair(input){
 keys(input,['geometry','drive'])
 keys(input.geometry,['module','driver','driven','pressureDeg','phase'])
 keys(input.drive,['J1','J2','torque','load','stiffness','damping','gap','hz','steps','every'])
 const geometry=gearMesh({...input.geometry,torque:input.drive.torque})
 check(!geometry.warnings.length,'check tooth interference and continuous contact in gearMesh first')
 const run=backlash({...input.drive,r1:geometry.baseRadiusA,r2:geometry.baseRadiusB})
 return {...run,geometry}
}

const registry={gearMesh,backlash,pair,piston,solid,heat,fluid,aero,magnet,dielectric,gridFlight,
 coupledField,calibration,fracture,cohesive,damage,fragments,rupture,shadeSurface,interfaceRay}
export const studyKinds=Object.freeze(Object.keys(registry))
function peak(rows,read){
 let value=-Infinity,index=-1
 rows.forEach((v,i)=>{const a=read(v,i);if(a>value){value=a;index=i}})
 return {value,index}
}
const magnitude=v=>Math.hypot(...v)
function concise(kind,r){
 const {frames,profileA,profileB,ux,uy,E,B,H,volts,sections,fourier,stress,displacements,reactions,
  electrodes,groups,broken,bodies,set,flight,geometry,...out}=r
 if(frames)out.samples=frames.length
 if(kind==='damage'){
  const {nodes,velocities,groups,broken,...snapshot}=out.final
  out.final={...snapshot,count:nodes.length,maxSpeed:peak(velocities,magnitude)}
 }
 if(out.final?.particles){
  const {particles,...rest}=out.final
  out.final={...rest,count:particles.length,first:particles[0],maxSpeed:peak(particles,p=>magnitude(p.velocity))}
 }
 if(profileA)out.vertices=[profileA.length,profileB.length]
 if(geometry)out.geometry=concise('gearMesh',geometry)
 if(stress){
  out.peakStressPa=peak(stress,v=>v.vonMises)
  out.peakDisplacementM=peak(displacements,magnitude)
  out.reactionN=[0,1,2].map(j=>reactions.reduce((s,v)=>s+v[j],0))
 }
 if(ux)out.maxSpeed=peak(ux,(v,i)=>Math.hypot(v,uy[i]))
 if(B)out.peakTesla=peak(B,magnitude)
 if(E)out.peakVoltsPerMetre=peak(E,magnitude)
 if(electrodes)out.electrodeCount=electrodes.length
 if(sections)out.stations=sections.length
 if(groups)out.groupCount=groups.length
 if(broken)out.failedBonds=broken.length
 if(bodies)out.bodyCount=bodies.length
 if(set)out.tracks=set.motion.length
 if(flight)out.flight=concise('fragments',flight)
 return out
}
export function runStudy(study){
 keys(study,['kind','input','full'])
 const {kind,input,full=false}=study
 check(studyKinds.includes(kind),'unknown study, see machine-sim')
 check(typeof full==='boolean','full must be boolean')
 const result=registry[kind](input)
 const output=kind==='shadeSurface'?{radiance:result}:result
 const data=full?output:concise(kind,output)
 // Bound the protocol response. JS callers can request larger arrays from
 // individual solvers; never silently truncate a track or a field.
 let size=0
 function verify(value){
  check(++size<=300000,'study response too large, use summary or reduce resolution')
  if(value!==null&&typeof value==='object'){
   for(const k of Object.keys(value))verify(value[k])
  }else if(typeof value==='number')check(Number.isFinite(value),'non-finite study result')
 }
 verify(data)
 return {kind,result:data}
}
