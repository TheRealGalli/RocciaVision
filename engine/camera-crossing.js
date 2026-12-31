import {prepareAxis} from './camera-tempo.js'

// Use the most permissive per-shot rates, even with a long lens. This is
// an advisory for strong surges, not a second limiter on authored motion.
const limits={turn:12,tilt:7,distance:160,x:60,y:52}
const names=Object.keys(limits)
const steps=48

// The caller passes only identified guided cameras after any retiming.
// Skip explicit dollies, slides, orbits, fixed shots and custom controls.
function view(act,camera){
  if(!camera||camera.camera!=='locked'||!Array.isArray(camera.curves))return
  const {motion,bindings=[]}=camera
  if(!motion||!Array.isArray(bindings)||bindings.some(b=>typeof b?.target!=='string'||b.target.startsWith('camera.'))||
     Object.keys(motion).some(k=>!['turn','tilt','distance','lens','target'].includes(k)))return
  const target=motion.target??[0,0,0]
  if(!Array.isArray(target)||target.length!==3||target[2]!==0||
     ![...target,motion.turn,motion.tilt,motion.distance,motion.lens].every(Number.isFinite))return
  const initial={...motion,x:target[0],y:target[1],focus:motion.distance}
  const axes={}
  let times
  for(const c of camera.curves){
    if(typeof c?.target!=='string'||!c.target.startsWith('camera.'))continue
    const key=c.target.slice(7),keys=c.keys
    if((!Object.hasOwn(limits,key)&&key!=='focus')||axes[key]||
       c.easing!=='c2'||(c.time??'p')!=='p'||!Array.isArray(keys)||keys.length!==4||
       !keys.every(k=>Array.isArray(k)&&k.length===2&&k.every(Number.isFinite)))return
    times??=keys.map(k=>k[0])
    if(times[0]!==0||times[3]!==1||!(0<times[1]&&times[1]<times[2]&&times[2]<1)||
       !keys.every(([t],i)=>t===times[i])||keys[0][1]!==initial[key])return
    axes[key]=prepareAxis(keys)
  }
  if(!axes.turn||!axes.tilt||!axes.distance||!axes.focus||
     axes.focus.keys.some((k,i)=>k[1]!==axes.distance.keys[i][1]))return
  const {from,to,cue}=act
  if(!(to>from)||cue&&typeof cue.progress!=='function')return
  return t=>{
    const p=cue?cue.progress(t):Math.min(1,Math.max(0,(t-from)/(to-from)))
    return names.map(k=>axes[k]?axes[k].position(p):initial[k])
  }
}

// Stage blends camera parameters with a quintic, then builds the view.
// Secants give a measured lower bound on the peak, including cue warping.
// A small pose difference across a very short overlap is not actionable.
function surge(a,b,start,end){
  let previous,peak
  for(let i=0;i<=steps;i++){
    const u=i/steps,t=start+u*(end-start),w=u*u*u*(10+u*(6*u-15))
    const x=a(t),y=b(t)
    const pose=x.map((v,k)=>v+w*(y[k]-v))
    if(previous)for(const [k,name] of names.entries()){
      const speed=Math.abs(pose[k]-previous.pose[k])*steps/(end-start)
      const own=Math.max(Math.abs(x[k]-previous.x[k]),Math.abs(y[k]-previous.y[k]))*steps/(end-start)
      const ratio=speed/Math.max(limits[name],own)
      if(ratio>(peak?.ratio??2.5)&&Math.abs(y[k]-x[k])>=.25*limits[name])
        peak={name,speed,ratio}
    }
    previous={pose,x,y}
  }
  return peak
}

export function cameraCrossingWarnings(acts,cameras){
  const warnings=[]
  const views=acts.map((a,i)=>view(a,cameras[i]))
  for(let i=1;i<acts.length;i++){
    const {a0,a1,tr}=acts[i]
    if(tr?.cut||!views[i-1]||!views[i]||!(a1>a0)||
       cameras[i-1].motion.lens!==cameras[i].motion.lens)continue
    const peak=surge(views[i-1],views[i],a0,a1)
    if(!peak)continue
    const unit=peak.name==='turn'||peak.name==='tilt'?'degrees/s':'units/s'
    warnings.push('During the transition from shot '+(i-1)+' to shot '+i+', camera.'+peak.name+' reaches at least '+
      Math.floor(peak.speed)+' '+unit+'. Preview the transition or bring the camera poses closer.')
  }
  return warnings
}
