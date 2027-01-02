// Fixed-step runtime. No file, device, wall clock or render dependencies.
// Inputs and outputs are SI, +Y up, angles in unwrapped radians.
import {compileDrive,driveEnergy} from './drive.js'
import {compileTransmission} from './transmission.js'
import {compileField} from './fields.js'
import {compileCoil} from './coil.js'
import {compileCrank} from './crank.js'
import {compileThermal} from './thermal.js'
import {compileSignal} from './controls.js'
import {advanceSwarm} from './swarm.js'
import {uniformStepper} from './uniform.js'
import {compileClock} from './clock.js'

export function check(ok,msg){if(!ok)throw new RangeError('machine: '+msg)}
export function keys(value,allowed){
 check(value && typeof value==='object' && !Array.isArray(value),'expected a JSON object')
 for(const k of Object.keys(value))check(allowed.includes(k),'unknown key '+k)
}
function finite(x){check(Number.isFinite(x),'non-finite result, check units and step size');return x}
const zero=[0,0,0]
export function compileMachine(recipe){
 keys(recipe,['hz','motor','initial','voltage','load','transmission','thermal','crank','field','coil','probes','gravity','particles'])
 const {hz=240,motor,initial={angle:0,omega:0,current:0},voltage=0,load=0,transmission=[],thermal,crank,
  field={},coil,probes=[],gravity=zero,particles=[]}=structuredClone(recipe)
 check(Number.isInteger(hz)&&hz>=1&&hz<=1000000,'hz must be an integer in 1..1000000')
 const dt=1/hz
 check(motor!==undefined||particles.length||probes.length,'supply a motor, particles or probes')
 if(motor===undefined)for(const k of ['voltage','load','transmission','thermal','crank','initial','coil'])
  check(!Object.hasOwn(recipe,k),k+' requires motor')
 const gear=compileTransmission(transmission)
 if(motor!==undefined)compileDrive(motor)
 const total=motor&&{...motor,inertia:motor.inertia+gear.inertia,friction:(motor.friction??0)+gear.friction}
 const drive=motor&&compileDrive(total),link=crank===undefined?null:compileCrank(crank)
 const cool=thermal===undefined?null:compileThermal(thermal),volts=compileSignal(voltage),torque=compileSignal(load)
 const base=compileField(field),loop=coil===undefined?null:compileCoil(coil)
 check(Array.isArray(probes)&&probes.length<=32,'expected up to 32 probes')
 check(Array.isArray(particles)&&particles.length<=4096,'expected up to 4096 particles')
 check(new Set(particles.map(p=>p.id)).size===particles.length,'duplicate particle ID')
 const weight=1+(field.charges?.length??0)+(field.dipoles?.length??0)+(loop?(coil.segments??64):0)
 // A single call cannot request unlimited numbers of pair evaluations.
 function budget(n){
  check(Number.isInteger(n)&&n>=0&&n<=100000,'steps must be an integer in 0..100000')
  check((particles.length+probes.length)*weight*(n+1)<=4000000,'reduce steps, probes, particles or field sources')
 }
 budget(0)
 const sample=current=>position=>{
  const {E,B}=base(position)
  if(loop){
   const b=loop(position,current)
   for(let j=0;j<3;j++)B[j]=finite(B[j]+b[j])
  }
  return {E,B}
 }
 // Validate all initial conditions without evaluating fields off the initial pose.
 advanceSwarm(particles,dt,()=>({E:zero,B:zero}),gravity)
 let rotor=drive?drive(initial,0,0):null
 let temperature=cool?cool(undefined,0,0):undefined
 let cloud=particles,tick=0,work=0,external=0,loss=0,maxPhase=0
 const startEnergy=drive?driveEnergy(total,rotor):0
 function snapshot(){
  const time=tick/hz,out={tick,time}
  if(drive){
   const {angle,omega,current}=rotor
   out.motor={...rotor,torque:finite(motor.k*current),backEmf:finite(motor.k*omega)}
   out.shafts=[{id:'motor',angle,omega},...gear.pose(angle,omega)]
   const stored=finite(driveEnergy(total,rotor))
   out.energy={stored,input:work,load:external,loss,residual:finite(work-external-loss-(stored-startEnergy))}
   if(cool)out.temperature=temperature
   if(link)out.crank=link(angle,omega)
  }
  if(probes.length)out.probes=probes.map(sample(rotor?.current))
  if(cloud.length)out.particles=structuredClone(cloud)
  return out
 }
 // Damping is part of the continuous equation. Sampling a braking torque
 // only at display frames gives unstable feedback on light shafts.
 let brake=0,integrate=drive,maxFriction=total?.friction
 function validate(control){
  keys(control,drive?['voltage','load','brake']:[])
  for(const key of Object.keys(control)){
   const v=finite(control[key])
   if(key==='brake')check(v>=0&&total.friction+v<=1e15,'invalid viscous brake')
   else check(Math.abs(v)<=1e100,'control out of range')
  }
 }
 // A failed probe, thermal update or field sample rolls back the entire batch.
 const uniform=particles.length&&weight===1?base(zero):null
 let fast
 function step(n=1,control={},angleLimit=Infinity){
  budget(n)
  validate(control)
  if(!n)return snapshot()
  const saved=[rotor,temperature,cloud,tick,work,external,loss,maxPhase,brake,integrate,maxFriction]
  try{
   return advance(n,control,angleLimit)
  }catch(error){
   ;[rotor,temperature,cloud,tick,work,external,loss,maxPhase,brake,integrate,maxFriction]=saved
   fast=undefined
   throw error
  }
 }
 function advance(n,control,angleLimit){
  if(uniform){
   if(!fast){
    const magnetic=Math.hypot(...uniform.B)
    if(magnetic)for(const p of cloud)maxPhase=Math.max(maxPhase,finite(Math.abs(p.charge/p.mass)*magnetic*dt))
    fast=uniformStepper(cloud,dt,uniform,gravity)
   }
   cloud=fast(n)
   if(!drive){tick+=n;return snapshot()}
  }
  let path=0
  if(drive&&brake!==(control.brake??0)){
   brake=control.brake??0
   maxFriction=Math.max(maxFriction,total.friction+brake)
   integrate=brake?compileDrive({...total,friction:total.friction+brake}):drive
  }
  for(let i=0;i<n;i++){
   const time=(tick+.5)/hz
   let next=rotor,mid=rotor,heat=0,inJ=0,outJ=0
   if(drive){
    const V=control.voltage??volts(time),T=control.load??torque(time)
    // Integrate local displacement, independent of the shaft's absolute origin.
    const local={...rotor,angle:0}
    mid=integrate(local,dt/2,V,T)
    next=integrate(local,dt,V,T)
    const travel=next.angle
    if(angleLimit!==Infinity){
     path+=Math.abs(mid.angle)+Math.abs(travel-mid.angle)
     check(path<angleLimit,'shaft travelled a half turn or more per sample, reduce every or increase hz')
    }
    next.angle=finite(rotor.angle+travel)
    const avg=(f)=>(f(rotor)+4*f(mid)+f(next))/6
    heat=finite(avg(s=>motor.resistance*s.current**2+(total.friction+brake)*s.omega**2))
    inJ=finite(V*dt*avg(s=>s.current))
    outJ=finite(T*travel)
    // For stiff windings Simpson samples can miss most of the initial transient.
    // Integrate V = Ri + L di/dt + k dθ/dt over this constant-input interval.
    // Avoid the ill-conditioned subtraction for short steps.
    if(dt*motor.resistance/motor.inductance>.5){
     inJ=finite(V*((V*dt-motor.k*travel)-motor.inductance*(next.current-rotor.current))/motor.resistance)
     heat=finite(Math.max(0,inJ-outJ-(driveEnergy(total,next)-driveEnergy(total,rotor)))/dt)
    }
   }
   const at=sample(mid?.current)
   let phase=maxPhase,index=0
   const moved=cloud.length&&!uniform?advanceSwarm(cloud,dt,p=>{
    const f=at(p),body=cloud[index++]
    phase=Math.max(phase,finite(Math.abs(body.charge/body.mass)*Math.hypot(...f.B)*dt))
    return f
   },gravity):cloud
   const temp=cool?cool(temperature,heat,dt):undefined
   const sums=[work+inJ,external+outJ,loss+heat*dt].map(finite)
   ;[work,external,loss]=sums
   maxPhase=phase; cloud=moved; rotor=next; temperature=temp; tick++
  }
  return snapshot()
 }
 const warnings=()=>{
  const flags=[]
  if(drive&&Math.max(motor.resistance/motor.inductance,maxFriction/total.inertia,
   motor.k/Math.sqrt(total.inertia*motor.inductance))*dt>.5)
   flags.push('Fast drive transient: increase hz to resolve peak current, field and thermal history.')
  if(maxPhase>.1)flags.push('Under-resolved magnetic rotation: increase hz and compare trajectories.')
  if(drive&&Math.abs(work-external-loss-driveEnergy(total,rotor)+startEnergy)>1e-4*Math.max(1e-12,Math.abs(work),Math.abs(external),loss,startEnergy))
   flags.push('Energy quadrature residual exceeds 0.01%: increase hz.')
  return flags
 }
 snapshot()
 return {hz,step,snapshot,budget,warnings,validate}
}

export function realtimeMachine(recipe,maxSteps=8){
 const machine=compileMachine(recipe),clock=compileClock({hz:machine.hz,maxSteps})
 return (seconds,control={})=>{
  machine.validate(control)
  let state
  const timing=clock(seconds,n=>{state=machine.step(n,control)})
  return {...timing,state,warnings:machine.warnings()}
 }
}
