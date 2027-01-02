import {compileCrank} from './crank.js'
import {compileDrive} from './drive.js'
import {compileSignal} from './controls.js'

// Slider-crank with rotor inertia J, a rigid massless rod, and point piston
// mass m. y is measured up from the shaft in metres. Positive load F (N)
// acts downwards, like a weight. b is guide damping in N s/m. No gas law,
// gravity, dry friction, impacts, flex or bearing play are implicit here.
// With q=dy/dθ and M=J+m q², the mechanical equation is
// M ω' + M_θ ω²/2 = k i - B ω - b q² ω - F q.
// Set s=√M ω. Then √M s' equals the right side and kinetic energy is s²/2.
// This variable makes a power-balanced midpoint step possible without
// differentiating the crank geometry twice.
const fields=['motor','crank','mass','friction','load','voltage','hz','steps','every','initial']
const budget=250000

function check(ok,message){
  if(!ok)throw new RangeError('piston: '+message)
}

function record(input){
  check(input&&typeof input==='object'&&!Array.isArray(input)&&
    [null,Object.prototype].includes(Object.getPrototypeOf(input)),'expected a JSON object')
  const result=Object.create(null)
  for(const key of Reflect.ownKeys(input)){
    const d=Object.getOwnPropertyDescriptor(input,key)
    check(fields.includes(key)&&d.enumerable&&Object.hasOwn(d,'value')&&d.value!==undefined,
      'unexpected or non-data parameter '+String(key))
    result[key]=d.value
  }
  return result
}

function signal(input,name){
  // Read only numeric JSON data. Do not execute accessors on signal arrays.
  function copy(a,pair){
    check(Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&
      (pair?a.length===2:a.length>0&&a.length<=256)&&Reflect.ownKeys(a).length===a.length+1,
      name+' requires dense [seconds,value] pairs')
    return Array.from({length:a.length},(_,j)=>{
      const d=Object.getOwnPropertyDescriptor(a,j)
      check(d?.enumerable&&Object.hasOwn(d,'value'),name+' requires plain data')
      return pair?d.value:copy(d.value,true)
    })
  }
  return compileSignal(Array.isArray(input)?copy(input,false):input)
}

export function piston(config){
  const {motor,crank,mass,friction:b=0,voltage=0,load=0,hz=240,steps=1,every=1,
    initial={angle:0,omega:0,current:0}}=record(config)
  check(Number.isInteger(hz)&&hz>=1&&hz<=1e6,'hz must be an integer in 1..1000000')
  check(Number.isInteger(steps)&&steps>=0&&steps<=100000,'steps must be an integer in 0..100000')
  check(Number.isSafeInteger(every)&&every>=1&&Math.ceil(steps/every)<4096,
    'every must be positive, maximum 4096 frames')
  check(Number.isFinite(mass)&&mass>=0&&mass<=1e15,'mass must be in 0..1e15 kg')
  check(Number.isFinite(b)&&b>=0&&b<=1e15,'friction must be in 0..1e15 N s/m')
  const drive=compileDrive(motor),pose=compileCrank(crank)
  const {resistance:R,inductance:L,k,inertia:J,friction:B=0}=motor
  const {radius:r,length,phase=0}=crank
  check(r>=1e-12&&length<=1e8&&Math.abs(phase)<=1e8,'crank dimensions or phase out of range')
  const V=signal(voltage,'voltage'),F=signal(load,'load')
  let {angle,current,omega}=drive(initial,0,0)
  check(Math.abs(angle)<=1e8,'initial angle out of range')

  function geometry(theta){
    const p=pose(theta,1),q=p.velocity
    return {y:p.slider[1],q,root:Math.sqrt(J+mass*q*q),h:p.slider[1]-p.pin[1]}
  }
  let g=geometry(angle),s=g.root*omega,work=0,external=0,loss=0
  const energy=()=>.5*(s*s+L*current*current)
  const start=energy()
  check(Number.isFinite(start),'initial energy overflow')

  // Electrical and mechanical damping and the coupling set an upper bound
  // on the linear rates. q² <= 4 r². Also refine fast turns adaptively.
  const rate=Math.max(R/L,B/J,b*4*r*r/(J+mass*4*r*r),k/Math.sqrt(J*L))
  const sub=Math.max(1,Math.ceil(4*rate/hz))
  check(steps===0||steps*sub<=budget,'fast transient exceeds integration budget, shorten duration')
  let attempts=0,accepted=0,span=0,coarse=false
  function advance(time,dt,depth=0){
    check(++attempts<=budget&&depth<=16,'integration budget exceeded, shorten duration or reduce speed')
    const h=dt/2,v=V(time+h),f=F(time+h)
    check(Math.abs(v)<=1e100&&Math.abs(f)<=1e100,'control out of range')
    const D=L+h*R,A=(L*current+h*v)/D
    // Solve the 2x2 midpoint speed/current system at a trial displacement.
    // The secant dy/dθ for load and friction is evaluated via the difference
    // of cosines and the rationalized difference of the rod projections.
    let delta=dt*s/g.root
    for(let n=0;n<12&&Math.abs(delta)<=.1;n++){
      const half=delta/2,mid=angle+half
      const next=geometry(angle+delta),u=geometry(mid).root
      const q=delta===0?g.q:-r*Math.sin(mid+phase)*(Math.sin(half)/half)*
        ((g.y+next.y)/(g.h+next.h))
      const drag=B+b*q*q
      const w=(u*s+h*(k*A-f*q))/(u*u+h*(drag+h*k*k/D))
      const travel=dt*w
      check(Number.isFinite(travel),'nonfinite shaft speed')
      if(Math.abs(travel-delta)<=1e-13*Math.max(1e-9,Math.abs(travel))&&Math.abs(travel)<=.1){
        const i=A-h*k*w/D
        const ds=dt*(k*i-drag*w-f*q)/u
        // Update by increments to retain very small changes about equilibrium.
        s+=ds
        current+=dt*(v-R*i-k*w)/L
        angle+=delta
        g=next
        check(Math.abs(angle)<=1e8&&Math.max(Math.abs(s/g.root),Math.abs(current))<=1e100,
          'state out of range')
        work+=dt*v*i
        external+=f*q*travel
        loss+=dt*(R*i*i+drag*w*w)
        span+=Math.abs(delta)
        accepted++
        return
      }
      delta=travel
    }
    advance(time,h,depth+1)
    advance(time+h,h,depth+1)
  }

  const frames=[]
  function sample(tick){
    const stored=energy(),residual=work-external-loss-(stored-start)
    check(Number.isFinite(residual),'energy overflow')
    const omega=s/g.root
    frames.push({tick,time:tick/hz,angle,omega,current,position:g.y,velocity:g.q*omega,
      inertia:g.root*g.root,energy:{stored,input:work,loss,load:external,residual}})
    if(span>=Math.PI/2)coarse=true
    span=0
  }
  sample(0)
  const dt=1/(hz*sub)
  for(let tick=1;tick<=steps;tick++){
    for(let j=0;j<sub;j++)advance((tick-1)/hz+j*dt,dt)
    if(tick===steps||tick%every===0)sample(tick)
  }
  const warnings=[]
  if(coarse)warnings.push('Large travel between output samples: decrease every or increase hz.')
  return {hz,frames,final:frames.at(-1),warnings,substeps:accepted}
}
