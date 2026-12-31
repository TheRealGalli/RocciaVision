// Fixed-tick camera response and particle poses. No wall clock, RNG or assets.
import {compileParticleMotion} from '../core/particle-motion.js'

const {sin,cos,hypot,min,max,exp,PI}=Math
const TAU=2*PI, ZERO=[0,0,0], EMPTY=[]
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
function number(n,name,lo=-1e8,hi=1e8){
  if(!Number.isFinite(n)||n<lo||n>hi)throw RangeError('animation: invalid '+name)
  return n
}

// Mutable local pose per actor, immutable scalar curves shared by model.
// The fixed-step scheduler samples integral ticks. Interpolation stays
// with the ordinary rig, including shortest-arc rotation and hierarchy.
export function createMotionLayer(motion,track){
  const {hz,outputs,curves}=track
  const pose=Object.create(null)
  const bindings=outputs.map(({id,field,axis,index})=>{
    const joint=motion[id],key=joint.name??String(id)
    if(!['rotate','shift','scale'].includes(field)||!Number.isInteger(axis)||axis<0||axis>2)
      throw RangeError('animation: invalid motion channel')
    const part=pose[key]??=Object.create(null)
    const vector=part[field]??=joint[field].slice()
    return {vector,axis,values:curves[index]}
  })
  let last=-1
  function readMotion(seconds){
    const i=Math.min(curves[0].length-1,Math.round(seconds*hz))
    if(last===i)return i
    for(const b of bindings)b.vector[b.axis]=b.values[i]
    last=i
    return i
  }
  readMotion(0)
  return {pose,weight:1,readMotion,committed:0,held:true}
}

// Exact critically damped step towards a constant target. Impulses change
// velocity, keeping position continuous even across consecutive shots.
function spring(w){
  let x=0,v=0
  return {
    clear(){x=v=0},
    step(t,target,impulse=0){
      const d=x-target, a=v+impulse, b=a+w*d, k=exp(-w*t)
      v=(a-w*t*b)*k
      x=target+(d+b*t)*k
      return x
    }
  }
}

/**
 * step(dt, state) returns the same object each tick. Offset is local metres
 * right/up/back. Angles and delta FOV are radians. Add to the render view
 * only. Retain the motor pose for collision and keep the aim ray in sync
 * with the rendered reticle. Call reset() after respawn or teleport.
 *
 * yaw=0 faces -Z, positive yaw faces +X, positive pitch looks up.
 * velocity is world m/s. fire, landed and damage (HP) are one-tick events.
 * Walking phase is distance-based in radians. Recoil is a normalized signal
 * for animating parts. Both remain available with camera intensity at zero.
 * All comfort controls are in [0,1]. Zero intensity locks the camera.
 */
export function createMotion(options={}){
  const level=name=>number(options[name]??1,name,0,1)
  const intensity=level('intensity'), bob=level('bob'), roll=level('roll')
  const fov=level('fov'), shake=level('shake')
  const gait=spring(21), lean=spring(19), bank=spring(24), nod=spring(24)
  const zoom=spring(20), kick=spring(36), impact=spring(27), hurt=spring(22)
  const view={offset:[0,0,0],pitch:0,yaw:0,roll:0,fov:0,phase:0,recoil:0}
  let vy=0, prevYaw, prevPitch
  function reset(){
    for(const s of [gait,lean,bank,nod,zoom,kick,impact,hurt])s.clear()
    prevYaw=prevPitch=undefined
    vy=view.pitch=view.yaw=view.roll=view.fov=view.phase=view.recoil=0
    view.offset.fill(0)
    return view
  }
  function step(dt,state={}){
    number(dt,'dt',0,1)
    if(!dt)return view
    const velocity=state.velocity??ZERO
    const x=number(velocity[0],'vx'), y=number(velocity[1],'vy'), z=number(velocity[2],'vz')
    const yaw=number(state.yaw??0,'yaw'), pitch=number(state.pitch??0,'pitch')
    const damage=number(state.damage===true?10:state.damage===false?0:state.damage??0,'damage',0)
    const speed=hypot(x,z)
    const lateral=x*cos(yaw)+z*sin(yaw)
    const turn=yaw-(prevYaw??yaw)
    const rate=Math.atan2(sin(turn),cos(turn))/dt
    const rise=(pitch-(prevPitch??pitch))/dt
    prevYaw=yaw
    prevPitch=pitch

    const moving=state.grounded&&!state.sliding&&!state.dashing
    const amplitude=gait.step(dt,moving?min(1,speed/7):0)*bob
    if(moving)view.phase=(view.phase+TAU*min(2.6,speed/4)*dt)%TAU
    const side=lean.step(dt,clamp(lateral/8,-1,1))
    const turnLean=bank.step(dt,clamp(rate/6,-1,1))
    const tilt=nod.step(dt,clamp(rise/5,-1,1))
    const wide=zoom.step(dt,state.dashing ? 1 : state.sliding ? .5 : min(.32,speed*.04))
    const landing=state.landed?clamp(-vy/14,.15,1):0
    vy=y
    const dip=impact.step(dt,0,landing*6.5)
    const hit=hurt.step(dt,0,min(1,damage/35)*50)
    view.recoil=Math.tanh(kick.step(dt,0,state.fire?80:0))

    if(intensity){
      const walk=sin(view.phase)*amplitude, stepY=sin(2*view.phase)*amplitude
      const recoil=view.recoil*shake, shock=Math.tanh(hit)*shake
      view.offset[0]=intensity*(.015*walk+.012*side)
      view.offset[1]=intensity*(.018*stepY-.10*Math.tanh(10*dip)*shake)
      view.offset[2]=intensity*(.023*recoil+.028*shock)
      view.pitch=intensity*(.034*recoil-.027*shock-.005*tilt-.002*stepY)
      view.yaw=intensity*(-.006*turnLean+.009*shock)
      view.roll=intensity*roll*(-.033*side-.018*turnLean+.005*walk+.037*shock)
      view.fov=intensity*fov*.14*wide
    }
    return view
  }
  return {step,reset,view}
}

function wave(value,period,phase){
  const turn=(value%period)/period+phase
  return .5-.5*cos(TAU*turn)
}

/**
 * Compile a stateless layer weight, before gain and bias. Cycle takes
 * elapsed simulation seconds. Stride takes accumulated travel in metres
 * and an optional amplitude in [0,1]. Both phases are fractions of a turn.
 * Event envelopes take (simulation seconds, latest event seconds). A
 * missing event is silent. Zero is a valid timestamp, including at spawn.
 */
export function createPoseDriver(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))throw TypeError('animation: expected pose layer')
  const signal=spec.signal
  if(signal==='cycle'||signal==='stride'){
    const phase=number(spec.phase===undefined?0:spec.phase,'phase',0,1)
    if(signal==='stride'){
      const length=number(spec.length,'length',Number.MIN_VALUE,Infinity)
      return (distance,amount=1)=>number(amount,'amount',0,1)*
        wave(number(distance,'distance',0,Infinity),length,phase)
    }
    const period=number(spec.period,'period',Number.MIN_VALUE,Infinity)
    return time=>wave(number(time,'time'),period,phase)
  }
  if(['impact','contact','jump','land','dash','shot'].includes(signal)){
    const duration=number(spec.duration,'duration',Number.MIN_VALUE,Infinity)
    const label=signal+' time'
    return (time,eventTime)=>{
      number(time,'time')
      if(eventTime==null)return 0
      const age=time-number(eventTime,label)
      if(age===0)return 1
      if(age<0||time>=eventTime+duration)return 0
      // Reversed smoothstep with zero slope at both ends.
      const u=clamp(1-age/duration,0,1)
      return u*u*(3-2*u)
    }
  }
  throw RangeError('animation: expected cycle, stride, impact, contact, jump, land, dash or shot signal')
}

// Vision's local rotation order is X, Y, Z in degrees. Quaternion is xyzw.
function quaternion(out,angles){
  const h=PI/360
  const x=angles[0]*h,y=angles[1]*h,z=angles[2]*h
  const cx=cos(x),cy=cos(y),cz=cos(z),sx=sin(x),sy=sin(y),sz=sin(z)
  out[0]=cz*cy*sx-sz*sy*cx
  out[1]=cz*sy*cx+sz*cy*sx
  out[2]=sz*cy*cx-cz*sy*sx
  out[3]=cz*cy*cx+sz*sy*sx
}

// Spherical blend along the shortest arc. Additive rotations are deltas in
// the joint's local frame, composed after the preceding layers.
function blend(q,r,w,add){
  const x=q[0],y=q[1],z=q[2],v=q[3]
  const dot=add?r[3]:x*r[0]+y*r[1]+z*r[2]+v*r[3]
  let a=1-w, b=w
  if(Math.abs(dot)<.999999){
    const t=Math.acos(Math.abs(dot)), inv=1/sin(t)
    a=sin((1-w)*t)*inv
    b=sin(w*t)*inv
  }
  if(dot<0)b=-b
  const i=b*r[0], j=b*r[1], k=b*r[2], l=b*r[3]
  if(add){
    q[0]=x*(a+l)+v*i+y*k-z*j
    q[1]=y*(a+l)+v*j+z*i-x*k
    q[2]=z*(a+l)+v*k+x*j-y*i
    q[3]=v*(a+l)-x*i-y*j-z*k
  }else{
    q[0]=a*x+i
    q[1]=a*y+j
    q[2]=a*z+k
    q[3]=a*v+l
  }
  const norm=hypot(q[0],q[1],q[2],q[3])
  for(let n=0;n<4;n++)q[n]/=norm
}

function vector(v,name,positive=false){
  if(v?.length!==3)throw TypeError('animation: expected XYZ for '+name)
  for(let i=0;i<3;i++)number(v[i],name,positive?1e-8:-1e8)
}

// All pivots refer to the untransformed cloud. Each joint writes three
// vec4 rows in exactly the ordering consumed by Vision's particle shader.
function localMatrix(m,q,s,p,d){
  const x=q[0],y=q[1],z=q[2],w=q[3]
  m[0]=(1-2*(y*y+z*z))*s[0]
  m[1]=2*(x*y-z*w)*s[1]
  m[2]=2*(x*z+y*w)*s[2]
  m[4]=2*(x*y+z*w)*s[0]
  m[5]=(1-2*(x*x+z*z))*s[1]
  m[6]=2*(y*z-x*w)*s[2]
  m[8]=2*(x*z-y*w)*s[0]
  m[9]=2*(y*z+x*w)*s[1]
  m[10]=(1-2*(x*x+y*y))*s[2]
  for(let i=0;i<3;i++){
    const r=i*4
    m[r+3]=p[i]+d[i]-m[r]*p[0]-m[r+1]*p[1]-m[r+2]*p[2]
  }
}

function compose(out,slot,parent,m){
  const base=slot*12
  for(let i=0;i<3;i++){
    const r=4*i, p=12*parent+r
    for(let n=0;n<4;n++){
      const v=parent<0?m[r+n]:
        out[p]*m[n]+out[p+1]*m[n+4]+out[p+2]*m[n+8]+(n===3?out[p+3]:0)
      out[base+r+n]=number(v,'transform')
    }
    // The row components have already passed the finite ±1e8 bound.
    // Avoid a full scaled norm in both the physics and display loops.
    const x=out[base+r],y=out[base+r+1],z=out[base+r+2]
    if(x*x+y*y+z*z<1e-16)throw RangeError('animation: degenerate transform')
  }
}

/**
 * Numeric Vision set.motion joint array. Shifts and pivots are in rest
 * coordinates. Rotate uses degrees. Unnamed joints use their input index.
 * Use sample([{weight, additive, pose:{name:{rotate,shift,scale}}}]) after
 * setting channels from game state. Each sample starts from the authored
 * pose. Layers apply in order, preserving unspecified channels. Additive
 * shifts sum, scales multiply, rotations compose. Supply XYZ or uniform
 * positive scale. No string evaluation in the game loop.
 *
 * GPU layout is ranges[firstPart,lastPart] inclusive, matrices 3x4 rows
 * per slot sorted by part. point(partId, xyz, out) can update in place.
 * boundsRadius(restRadius) encloses all animated and untouched points for
 * culling. Supply the rest bound about the model origin in local RVP units.
 * Buffers stay valid between samples, including after an invalid sample.
 *
 * With interpolate:true, frame(alpha) blends the last two accepted local
 * poses before composing the hierarchy. The result is a borrowed read-only
 * view, valid until the next sample or frame call. Simulation queries always use the
 * last tick. Call snap() after spawn or teleport to discard the transition.
 * Static rigs require no additional buffers and frame() returns the rig.
 */
export function createRig(spec,{interpolate=false,constrain}={}){
  if(typeof interpolate!=='boolean')throw TypeError('animation: expected boolean interpolate')
  if(!Array.isArray(spec))throw TypeError('animation: expected set.motion array')
  const joints=compileParticleMotion(spec)
  if(joints.physical)throw TypeError('animation: strings need an offline video')
  const ranges=new Uint32Array(2*joints.length), matrices=new Float32Array(12*joints.length)
  const work=new Float64Array(matrices.length)
  const slots=[], names=new Set()
  for(const j of joints){
    slots[j.id]=j.slot
    j.key=spec[j.id].name??String(j.id)
    if(names.has(j.key))throw Error('animation: ambiguous name '+j.key)
    names.add(j.key)
    for(const k of ['rotate','pivot','shift','scale'])vector(j[k],k,k==='scale')
    j.base=new Float64Array(4)
    quaternion(j.base,j.rotate)
    j.parentSlot=j.parentId===undefined?-1:slots[j.parentId]
    ranges[2*j.slot]=j.first
    ranges[2*j.slot+1]=j.last
  }
  const q=new Float64Array(4), delta=new Float64Array(4), m=new Float64Array(12)
  const shift=new Float64Array(3), scale=new Float64Array(3)
  // Per joint: rotation quaternion, XYZ scale, XYZ translation. Rotate the
  // staging buffer into history only after all matrices have been validated.
  let previous,current,pending,lastAlpha=-1,snapped=false
  if(interpolate){
    previous=new Float64Array(10*joints.length)
    current=new Float64Array(previous.length)
    pending=new Float64Array(previous.length)
  }
  // Initial world validation also visits dormant layers, so malformed
  // offsets are reported before the first movement or combat event.
  function evaluate(layers,validateInactive,commit=false){
    if(!Array.isArray(layers)||layers.length>32)throw RangeError('animation: expected up to 32 layers')
    for(let k=0;k<layers.length;k++){
      const layer=layers[k]
      if(!layer?.pose||typeof layer.pose!=='object')throw TypeError('animation: expected pose')
      number(layer.weight??1,'weight',0,1)
      for(const key in layer.pose)if(Object.hasOwn(layer.pose,key)&&!names.has(key))
        throw Error('animation: unknown joint '+key)
    }
    for(let i=0;i<joints.length;i++){
      const j=joints[i]
      for(let n=0;n<3;n++){
        q[n]=j.base[n]
        shift[n]=j.shift[n]
        scale[n]=j.scale[n]
      }
      q[3]=j.base[3]
      for(let k=0;k<layers.length;k++){
        const layer=layers[k], w=layer.weight??1
        if((!w&&!validateInactive)||!Object.hasOwn(layer.pose,j.key))continue
        const part=layer.pose[j.key], add=layer.additive===true
        if(validateInactive&&(!part||typeof part!=='object'||Array.isArray(part)))
          throw TypeError('animation: expected joint transform')
        if(part.rotate!==undefined){
          vector(part.rotate,'rotate')
          if(w){
            quaternion(delta,part.rotate)
            blend(q,delta,w,add)
          }
        }
        if(part.shift!==undefined){
          vector(part.shift,'shift')
          for(let n=0;n<3;n++)shift[n]+=w*(part.shift[n]-(add?0:shift[n]))
        }
        if(part.scale!==undefined){
          const uniform=typeof part.scale==='number'
          if(uniform)number(part.scale,'scale',1e-8)
          else vector(part.scale,'scale',true)
          for(let n=0;n<3;n++){
            const value=uniform?part.scale:part.scale[n]
            scale[n]=(1-w)*scale[n]+w*(add?scale[n]*value:value)
          }
        }
      }
      constrain?.(j.id,q,scale,shift,commit)
      localMatrix(m,q,scale,j.pivot,shift)
      compose(work,j.slot,j.parentSlot,m)
      if(interpolate){
        const o=10*i
        pending.set(q,o)
        pending.set(scale,o+4)
        pending.set(shift,o+7)
      }
    }
  }
  // Evaluate the physical joint immediately before a shot. An accepted
  // shot can add recoil to this same tick. The speculative pose must not
  // promote interpolation history or overwrite the displayed matrices.
  let preview
  function previewPose(layers){
    evaluate(layers,false)
    preview??=reader(new Float32Array(matrices.length))
    preview.matrices.set(work)
    return preview
  }
  function sample(layers=EMPTY,validateInactive=false){
    evaluate(layers,validateInactive,true)
    if(interpolate){
      // A render at an exact fixed-step boundary needs the last committed
      // rows. Cache them in the existing display buffer without recomposing.
      visual.matrices.set(matrices)
      const spare=previous
      previous=current
      current=pending
      pending=spare
      snapped=true
      for(let i=0;i<current.length;i++){
        if(!Object.is(previous[i],current[i])){snapped=false;break}
      }
      lastAlpha=0
    }
    matrices.set(work)
    return rig
  }
  function snap(){
    // The next successful sample promotes current to previous as usual.
    snapped=true
    lastAlpha=-1
    return rig
  }
  function interpolateRows(alpha){
    for(let i=0;i<joints.length;i++){
      const j=joints[i],o=10*i
      for(let k=0;k<4;k++){
        q[k]=previous[o+k]
        delta[k]=current[o+k]
      }
      // Exactly reproduce the preceding tick at alpha=0, including
      // quaternion round-off and signed zero in the uploaded f32 rows.
      if(alpha>0)blend(q,delta,alpha,false)
      for(let k=0;k<3;k++){
        const a=previous[o+4+k],b=previous[o+7+k]
        scale[k]=alpha>0?a*(1-alpha)+current[o+4+k]*alpha:a
        shift[k]=alpha>0?b*(1-alpha)+current[o+7+k]*alpha:b
      }
      localMatrix(m,q,scale,j.pivot,shift)
      compose(work,j.slot,j.parentSlot,m)
    }
    visual.matrices.set(work)
  }
  function frame(alpha=1){
    number(alpha,'alpha',0,1)
    if(!interpolate||alpha===1)return rig
    if(lastAlpha===alpha||snapped&&lastAlpha>=0)return visual
    if(snapped)visual.matrices.set(matrices)
    else{
      try{interpolateRows(alpha)}
      catch(error){
        // Reciprocal parent/child scales can be individually admissible
        // at both ticks yet exceed the transform limit between them.
        // Leave the physics pair intact and use its nearer valid endpoint.
        if(!(error instanceof RangeError)||!alpha)throw error
        if(alpha<=.5)interpolateRows(0)
        else visual.matrices.set(matrices)
      }
    }
    lastAlpha=alpha
    return visual
  }
  function index(part){
    if(!Number.isInteger(part))return -1
    let lo=0, hi=joints.length
    while(lo<hi){
      const i=(lo+hi)>>1
      if(part<ranges[2*i])hi=i
      else if(part>ranges[2*i+1])lo=i+1
      else return i
    }
    return -1
  }
  // Bind all geometric queries to one matrix buffer. Rendering cannot
  // redirect the simulation's hit volumes or change its visibility bounds.
  function reader(matrices){
    function point(part,xyz,out=[0,0,0]){
      const slot=index(part), x=xyz[0], y=xyz[1], z=xyz[2]
      for(let i=0;i<3;i++){
        const p=slot*12+4*i
        out[i]=slot<0?xyz[i]:matrices[p]*x+matrices[p+1]*y+matrices[p+2]*z+matrices[p+3]
      }
      return out
    }
    // Largest eigenvalue of A*A^T is bounded by the maximum absolute row
    // sum. Tight on rotations, conservative even for inherited shear. Use
    // the actual f32 rows sent to the GPU, plus tolerance for dot rounding.
    function scaleBound(i){
      const a=matrices
      const x=a[i],y=a[i+1],z=a[i+2]
      const u=a[i+4],v=a[i+5],w=a[i+6]
      const l=a[i+8],m=a[i+9],n=a[i+10]
      const xy=Math.abs(x*u+y*v+z*w),xz=Math.abs(x*l+y*m+z*n),yz=Math.abs(u*l+v*m+w*n)
      return Math.sqrt(max(x*x+y*y+z*z+xy+xz,u*u+v*v+w*w+xy+yz,l*l+m*m+n*n+xz+yz))
    }
    function stretch(part){
      const slot=index(part)
      return slot<0?1:scaleBound(slot*12)
    }
    function boundsRadius(restRadius){
      let radius=number(restRadius,'rest radius',0,1e30)
      const a=matrices
      for(let i=0;i<a.length;i+=12){
        const bound=hypot(a[i+3],a[i+7],a[i+11])+scaleBound(i)*restRadius
        radius=max(radius,bound*1.000001)
      }
      return radius
    }
    return {ranges,matrices,index,point,boundsRadius,stretch}
  }
  const visual=interpolate?reader(new Float32Array(matrices.length)):null
  const rig=reader(matrices)
  // Replay a completed draw without redirecting the live or interpolated
  // pose. Joint ranges and the point/stretch readers are identical.
  rig.createPoseBuffer=()=>reader(new Float32Array(matrices.length))
  // Bind once per solid. Query the two committed poses without touching
  // interpolation caches, speculative recoil buffers or GPU precision.
  if(interpolate){
    rig.arcChain=part=>{
      const chain=[]
      for(let slot=index(part);slot>=0;){
        const i=joints.findIndex(j=>j.slot===slot),j=joints[i]
        chain.unshift({offset:10*i,pivot:j.pivot,id:j.id,key:j.key})
        slot=j.parentSlot
      }
      return chain
    }
    rig.arcStart=()=>snapped?current:previous
    rig.arcEnd=()=>current
  }
  rig.sample=sample
  rig.previewPose=previewPose
  rig.frame=frame
  rig.snap=snap
  return sample().snap()
}
