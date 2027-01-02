// Fixed-step RLC and linear voice coil, SI. The optional coil is a real load
// from circuit.output to ground. KCL sees its interval-average current.
import {design3d} from '../design-3d.js'
import {compileCircuit,compileLoadedCircuit} from './circuit.js'
import {compileActuator} from './actuator.js'
import {compileSignal} from './controls.js'
import {check,keys} from './runtime.js'

export function simulateNetwork(request){
 const video=request.detail==='video'
 keys(request,['machine','steps','every','detail',...(video?['model']:[])])
 const {machine,steps=1,every=1,detail='summary'}=request
 const {hz=240,circuit,actuator,voltage=0,load=0,initial={position:0,velocity:0,current:0}}=machine
 const moving=actuator!==undefined,wired=circuit!==undefined
 keys(machine,['hz',...(wired?['circuit']:['voltage']),...(moving?['actuator','initial','load']:[])])
 check(Number.isInteger(hz)&&hz>=1&&hz<=1e6,'hz must be an integer in 1..1000000')
 check(Number.isInteger(steps)&&steps>=0&&steps<=100000,'invalid steps')
 check(Number.isSafeInteger(every)&&every>0,'every must be positive')
 check(['frames','summary','video'].includes(detail),'network requires frames, summary or video')
 let track
 if(video){
  check(moving&&steps>0&&steps/hz<=900,'video needs a linear actuator and 0 < duration <= 900')
  check(initial.position===0,'start the linear actuator at zero displacement for video')
  keys(request.model,['design','bindings'])
  const {design,bindings}=request.model
  check(Array.isArray(bindings)&&bindings.length>0&&bindings.length<=32,'expected 1..32 actuator bindings')
  const {source,pass,parts,frame}=design3d({design})
  check(pass,'unresolved design or failed checks')
  const used=new Set()
  const motion=bindings.map(binding=>{
   keys(binding,['part','axis','shaft'])
   const {part,axis,shaft}=binding
   const target=parts.find(p=>p.name===part)
   check(target&&!used.has(part)&&shaft==='actuator'&&['x','y','z'].includes(axis),'invalid actuator binding')
   used.add(part)
   return {firstPart:target.part,rigid:{fps:Math.max(1,Math.min(480,hz/every)),times:[],poses:[]}}
  })
  const add=(time,position)=>{
   const distance=position/frame.metresPerUnit
   check(Number.isFinite(distance)&&Math.abs(distance)<=1e8,'position outside native track range')
   for(const [i,{rigid}] of motion.entries()){
    const pose=[0,0,0,0,0,0,1]
    pose['xyz'.indexOf(bindings[i].axis)]=distance
    rigid.times.push(time)
    rigid.poses.push(pose)
   }
  }
  track={add,video:{source,set:{motion}}}
 }
 const dt=1/hz,h=dt/2,V=compileSignal(voltage),force=compileSignal(load)
 const advance=moving?compileActuator(actuator):null
 let state=moving?advance(initial,0,0):null
 const {mass:m,spring:S,friction:B,k,resistance:R,inductance:L}=actuator??{}
 const warnings=[]
 let solve,drop,width=0
 if(wired){
  keys(circuit,moving?['elements','output']:['elements'])
  const {elements,output}=circuit
  if(moving){
   // Eliminate midpoint speed U and current I from both linear equations:
   // U=(m*v+h*(k*I-S*x-F))/D, V=(R+L/h)*I-L*i/h+k*U.
   const D=m+h*(B+h*S)
   const impedance=R+L/h+k*k*h/D
   drop=F=>k*(m*state.velocity-h*(S*state.position+F))/D-L*state.current/h
   solve=compileLoadedCircuit(elements,dt,output,impedance)
   check(elements.some(e=>e.a===output||e.b===output),'output must be an existing node')
  }else solve=compileCircuit(circuit,dt)
  width=elements.length+Number(moving)+new Set(elements.flatMap(e=>[e.a,e.b])).size
  check(steps*width**2<=60e6,'reduce steps or circuit size')
 }
 const frames=detail==='frames'?[]:null
 const count=1+Math.ceil(steps/every)
 if(frames||video)check(count<=4096&&count*(video?request.model.bindings.length:width+1)<=32768,'too much output, increase every')
 const stored=()=>moving?(m*state.velocity**2+S*state.position**2+L*state.current**2)/2:0
 const start=stored()
 let input=0,loss=0,external=0,net=null,final
 if(moving&&Math.max(R/L,B/m,Math.sqrt(S/m),k/Math.sqrt(m*L))*dt>.5)
  warnings.push('Fast actuator transient: increase hz and compare trajectories.')
 for(let tick=0;tick<=steps;tick++){
  const time=tick/hz
  if(tick){
   const mid=(tick-.5)/hz,F=force(mid)
   if(wired)net=solve(time,drop?.(F))
   if(moving){
    const volts=wired?net.volts[circuit.output]:V(mid)
    const next=advance(state,dt,volts,F)
    const I=(state.current+next.current)/2,U=(state.velocity+next.velocity)/2
    if(wired)check(Math.abs(I-net.amps['@actuator'])<=1e-8*Math.max(1,Math.abs(I)),'ill-conditioned actuator current')
    input+=dt*volts*I
    external+=dt*F*U
    loss+=dt*(R*I**2+B*U**2)
    state=next
   }
  }
  if(video&&(tick===steps||tick%every===0))track.add(time,state.position)
  if(tick===steps||(frames&&tick%every===0)){
   final={tick,time}
   if(wired)final.circuit=net
   if(moving){
    const energy=stored()
    const residual=input-external-loss-(energy-start)
    check(Number.isFinite(residual),'actuator energy overflow')
    final.actuator=state
    final.energy={stored:energy,input,load:external,loss,residual}
   }
   frames?.push(final)
  }
 }
 return {hz,final,warnings,...(frames?{frames}:{}),...(video?{video:track.video}:{})}
}
