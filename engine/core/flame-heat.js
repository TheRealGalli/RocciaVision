// Fixed emitter and receiver. Each point sees four time-independent heat
// fields. Their weights follow the animated fuel with thermal inertia.
// Integrate on the act's absolute video clock, including its incoming
// transition. Camera, shutter, score trim and seeking never retime the body.
import {staticReceiver} from './rain-relief.js'

const {min,max,ceil,floor,exp,expm1,sin,cos,fround,PI}=Math
const bounded=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi
const unit=x=>max(0,min(1,x))
const error=msg=>{throw Error('model: set.heatSource.flame '+msg)}

export function compileFlameHeat(spec,controls={}){
  if(spec?.flame!==true)error('must be true')
  const {inertia=.36,phaseChange=false,clock='shot'}=spec
  for(const key of Object.keys(spec))if(!['flame','inertia','phaseChange','clock'].includes(key))
    error('unknown property '+key)
  if(!bounded(inertia,.04,30))error('requires inertia in .04..30 seconds')
  if(!['shot','sequence'].includes(clock))error('clock must be shot or sequence')
  if(typeof phaseChange!=='boolean')error('phaseChange must be a boolean')
  if(phaseChange)for(const key of ['heat','frost','wet'])
    if(controls[key]!==undefined&&!bounded(controls[key],0,1))error('phaseChange requires a fixed set.'+key)
  return {flame:true,inertia,phaseChange,clock}
}

// Constant forcing is exact. Variable forcing is held over each positive
// substep. Split the video frames into equal parts to keep a one-frame
// peak confined to exactly that interval, even at fractional frame rates.
// At most 15 full steps are replayed from the nearest saved state.
const every=16,chunk=256
function advance(state,fuel,dt,tau){
  if(dt<=0)return
  const x=unit(fuel)*4,index=floor(x),fraction=x-index
  const release=-expm1(-dt/tau)
  const keep=min(dt,tau*release),add=dt-keep
  for(let i=0;i<4;i++){
    const target=.25*(i+1)*(i===index-1?1-fraction:i===index?fraction:0)
    const old=state[i]
    // Integral of H(t) = I+(H0-I) exp(-t/tau). Both terms stay
    // nonnegative. Store dose in equivalent full-drive seconds.
    state[i+4]+=keep*old+add*target
    state[i]=old+(target-old)*release
  }
}

export function flameTimeline(start,fps,tau,driver,initial){
  if(!bounded(start,0,900)||!bounded(fps,12,60)||!bounded(tau,.04,30))error('invalid timeline')
  if(typeof driver!=='function'&&!Number.isFinite(driver))error('non-finite intensity')
  const sub=ceil(120/fps)
  const tick=t=>{const x=t*fps*sub;return floor(x+4*Number.EPSILON*max(1,x))}
  const first=tick(start)
  const at=i=>i?(first+i)/sub/fps:start
  const fuel=[],states=[]
  const scratch=new Float64Array(8)
  let count=0
  function read(i){
    const block=floor(i/chunk),j=i%chunk
    if(i===count){
      const f=driver(at(i))
      if(!Number.isFinite(f))error('non-finite intensity at '+at(i))
      if(!j)fuel[block]=new Float32Array(chunk)
      fuel[block][j]=unit(f)
      count++
    }
    return fuel[block][j]
  }
  function full(i){
    advance(scratch,read(i),at(i+1)-at(i),tau)
  }
  return time=>{
    const t=max(start,min(900,time))
    if(initial)scratch.set(initial)
    else scratch.fill(0)
    if(t===start)return Array.from(scratch)
    if(typeof driver==='number'){
      advance(scratch,driver,t-start,tau)
      return Array.from(scratch)
    }
    const last=max(0,tick(t)-first),page=floor(last/every)
    const saved=min(page,states.length)
    if(saved)scratch.set(states[saved-1])
    let i=saved*every
    while(states.length<page){
      const end=i+every
      while(i<end)full(i++)
      states.push(scratch.slice())
    }
    while(i<last)full(i++)
    if(t>at(last))advance(scratch,read(last),t-at(last),tau)
    return Array.from(scratch)
  }
}

// Invert the emitter's rigid transform once. Its origin is the centre of
// the bed, so wind always bends the hot column in local XZ coordinates.
function receiverMatrix(matrix,com,floorY,fail){
  const {x,y,z,turn,tilt,roll,scale}=com,rad=PI/180
  const a=fround(turn*rad),b=fround(tilt*rad),c=fround(roll*rad)
  const out=[]
  for(let j=0;j<4;j++){
    const X=matrix[j]-(j===3?fround(x):0)
    const Y=matrix[j+4]-(j===3?fround(y):0)
    const Z=matrix[j+8]-(j===3?fround(z):0)
    const u=X*cos(a)-Z*sin(a),v=Z*cos(a)+X*sin(a)
    const r=Y*cos(b)+v*sin(b),s=v*cos(b)-Y*sin(b)
    out[j]=fround((u*cos(c)+r*sin(c))/fround(scale))
    out[j+4]=fround((r*cos(c)-u*sin(c))/fround(scale)-(j===3?floorY:0))
    out[j+8]=fround(s/fround(scale))
  }
  if(out.some(v=>!bounded(v,-1e12,1e12)))fail('transform exceeds range')
  return [out.slice(0,4),out.slice(4,8),out.slice(8)]
}

const bounds={floorY:[-10000,10000],width:[30,3000],height:[40,4000],
  wind:[-2000,2000],windAngle:[-1e6,1e6],life:[.2,8],cooling:[.6,1.6],
  tongues:[1,20],turbulence:[0,2],ringRadius:[0,3000]}
function profile(s,fail){
  for(const [k,[lo,hi]] of Object.entries(bounds))
    if(!bounded(s[k],lo,hi))fail('use a fixed flame.'+k+' in '+lo+'..'+hi)
  const ring=s.ringRadius
  if(ring>0&&(ring<1||s.ringTilt!==0||s.frontSpeed!==0))fail('only a bed or a level prelit ring is supported')
  const radius=ring?min(.5*s.width,.68*ring):s.width*((s.tongues<2 ? .42 : .556)+.24/floor(s.tongues))
  const angle=s.windAngle*PI/180
  const bend=ring?s.turbulence*(.13*radius+.027*s.height):.115*s.width*s.turbulence
  return [[radius,s.height,s.wind*cos(angle),s.wind*sin(angle)],[s.life,s.cooling,bend,ring]]
}

// Called after ordinary layer defaults, bindings and curves are expanded.
// Two models can receive the same flame, with independent matrices,
// thermal coefficients and doses. Geometry in the vertex buffer is untouched.
export function linkFlameHeat(layers,where='',live=false){
  const models=layers.filter(l=>l.heatSource?.flame)
  if(!models.length)return
  const fail=reason=>{throw Error(where+'heatSource.flame: '+reason)}
  if(live)fail('requires a finite offline timeline')
  const fires=layers.filter(l=>l.B.name==='flame')
  if(fires.length!==1||models.length>2)fail('use one flame and one or two static model layers')
  const fire=fires[0],source=layers.indexOf(fire)
  const names=Object.keys(fire.set)
  if(names.length>26||(names.length>24&&names[24]!=='emberDrag')||(names.length>25&&names[25]!=='sparksOnly'))fail('the reserved geometry rows are in use')
  if((fire.set.sparksOnly??0)!==0)fail('requires flame mode. Keep flame.sparksOnly fixed at 0')
  for(const k of ['x','y','z','turn','tilt','roll'])
    if(!bounded(fire.com[k],-1e8,1e8))fail('use a fixed flame transform')
  if(!bounded(fire.com.scale,.0001,1e6))fail('use a fixed positive flame scale')
  const shape=profile(fire.set,fail)
  models.forEach((l,index)=>{
    const {matrix}=staticReceiver(l,fail)
    if(l.heatSource.phaseChange&&l.wetSource)fail('phaseChange supports initial wet, remove wetSource')
    if(l.heatSource.clock==='sequence'&&(!Number.isFinite(l.set.firstPart)||!Number.isFinite(l.set.lastPart)))
      fail('clock sequence needs fixed part bounds')
    l.flameHeat={source,index,shape,clock:l.heatSource.clock,matrix:receiverMatrix(matrix,fire.com,fire.set.floorY,fail),
      inertia:l.heatSource.inertia,phaseChange:l.heatSource.phaseChange}
  })
}

// The same receiver can be framed by different cameras, even with the
// layer order reversed. Compare resolved geometry and physical settings.
// Brightness, emission, camera and the fuel envelope may all change.
const sequenceOf=new WeakMap()
// Compare the linked receivers without exposing their mutable accumulators.
export function sameFlameSequence(left,right){
  return sequenceOf.has(left)&&sequenceOf.get(left)===sequenceOf.get(right)
}
const identity=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
const pose=l=>['x','y','z','turn','tilt','roll','scale'].map(k=>l.com[k])
function signature(l,fire){
  const {given:g,set:s,flameHeat:h}=l
  // Scalar optical gain is independent of the stored thermal field unless
  // cumulative dose is converted to irreversible phase changes.
  return identity([g.scene,g.count??262144,pose(l),s.size,s.spin,s.firstPart,s.lastPart,
    pose(fire),h.matrix,h.shape,h.inertia,h.phaseChange,
    h.phaseChange?[s.heat,s.frost,s.wet,l.snowMap??null]:null])
}

// A scan after the director has arranged all cuts. Neither frame order nor
// a seek straight to the last shot may affect the initial conditions.
export function linkFlameSequences(acts){
  let previous=[]
  for(const a of acts){
    const layers=a.layers.filter(l=>l.flameHeat?.clock==='sequence')
    const joining=layers.length&&previous.length
    const fail=()=>error('clock sequence requires the same receivers, geometry, inertia and phase settings at '+a.w+' Use clock shot to restart.')
    if(joining&&layers.length!==previous.length)fail()
    const available=previous.slice()
    const next=layers.map(l=>{
      const h=l.flameHeat,fire=a.layers[h.source]
      const key=signature(l,fire)
      const j=available.findIndex(x=>x.key===key)
      if(joining&&j<0)fail()
      const group=joining?available.splice(j,1)[0].group:{spans:[],first:a.i,ready:0}
      const span={act:a,start:max(0,a.a0??a.from),fuel:fire.set.intensity}
      group.spans.push(span)
      h.first=group.first
      sequenceOf.set(h,group)
      return {key,group}
    })
    if(joining){
      const last=acts[a.i-1]
      // Only suppress automatic transition scatter for a matching point
      // allocation. User-directed transitions retain their own settings.
      if(a.layers.length===last.layers.length&&a.layers.every((l,j)=>{
        const before=last.layers[j]
        return l.B===before.B&&l.share===before.share&&(l.B.name==='flame'||
          l.flameHeat?.clock==='sequence'&&sequenceOf.get(l.flameHeat)===sequenceOf.get(before.flameHeat))
      }))a.heatJoin=true
    }
    previous=next
  }
}

function sequenceState(group,time,fps,tau,val){
  const spans=group.spans
  let lo=0,hi=spans.length
  while(lo+1<hi){
    const m=(lo+hi)>>1
    if(time<spans[m].start)hi=m
    else lo=m
  }
  const sample=(s,t)=>unit(typeof s.fuel==='number'?s.fuel:val(s.fuel,s.act,t,s.act.w+'set.intensity',false,null))
  while(group.ready<=lo){
    const i=group.ready,span=spans[i],prior=spans[i-1]
    const {start,act:a,fuel}=span
    const incoming=typeof fuel==='number'?fuel:t=>sample(span,t)
    let drive=incoming
    if(prior&&a.a1>start){
      // A dissolve has one emitter. Mix the two clamped input powers with
      // the global quintic envelope before integrating the shared response.
      drive=t=>{
        if(t>=a.a1)return sample(span,t)
        if(t<=start)return sample(prior,t)
        const x=(t-start)/(a.a1-start),q=x*x*x*(10+x*(6*x-15))
        const old=sample(prior,t)
        return old+q*(sample(span,t)-old)
      }
    }
    // Split the reservoir exactly at the boundary, including non-frame
    // cuts. The outgoing interval ends before the incoming input starts.
    span.read=flameTimeline(start,fps,tau,drive,prior?.read(start))
    group.ready++
  }
  return spans[lo].read(time)
}

const timelines=new WeakMap()
export function writeFlameHeat(link,p,at,A,T,fps,val,plan=false){
  // The flame's unused control slots 24..55 (P+82 to P+89) store two
  // 3x4 rest-to-bed transforms and two shape rows. P+90.xyz carry the
  // phase speed and ember controls. P+91 stores the slow motion clock.
  const source=at+10*link.source
  const offset=source+82+3*link.index
  for(let i=0;i<3;i++)p[offset+i]=link.matrix[i]
  p[source+88]=link.shape[0]
  p[source+89]=link.shape[1]
  const metadata=[offset,source+88,link.phaseChange?24:16,0]
  if(plan)return [[0,0,0,0],[0,0,0,0],metadata]
  if(link.clock==='sequence'){
    const group=sequenceOf.get(link)
    if(!group)error('sequence has not been linked')
    const state=sequenceState(group,T,fps,link.inertia,val)
    return [state.slice(0,4),state.slice(4),metadata]
  }
  let read=timelines.get(link)
  if(!read){
    const driver=A.layers[link.source].set.intensity
    const input=typeof driver==='number'?driver:t=>val(driver,A,t,A.w+'set.intensity',false,null)
    read=flameTimeline(max(0,A.a0??A.from),fps,link.inertia,input)
    timelines.set(link,read)
  }
  const state=read(T)
  return [state.slice(0,4),state.slice(4),metadata]
}

// Average hot core, not a collision test against individual sparks. The
// four heights use the same fuel contraction as w_flame. The mean drag,
// narrowing and the cooling profile follow its local rise coordinate.
export const flameHeatWGSL=`
fn rv_flame_exposure(row:u32,rest:vec3f)->vec2f{
  let rvHeatTag=u.b[row+2u];
  let base=u32(rvHeatTag.x);
  let rvHeatShape=u32(rvHeatTag.y);
  let src=vec4f(rest,1.);
  let local=vec3f(dot(src,u.b[base]),dot(src,u.b[base+1u]),dot(src,u.b[base+2u]));
  let shape=u.b[rvHeatShape];
  let flow=u.b[rvHeatShape+1u];
  let height=shape.y;
  let life=flow.x;
  let ringRadius=flow.w;
  if(local.y<=-.045*height||local.y>=1.72*height){return vec2f(0.);}
  let fuel=vec4f(.25,.5,.75,1.);
  let h=height*(vec4f(.44)+.56*fuel);
  let rise=max(vec4f(0.),vec4f(local.y)/h);
  let age=min(vec4f(1.),rise/1.72)*life;
  let drag=.19*life;
  let glide=age-drag*(vec4f(1.)-exp(-age/drag));
  let dx=vec4f(local.x)-shape.z*glide;
  let dz=vec4f(local.z)-shape.w*glide;
  let pinch=smoothstep(vec4f(0.),vec4f(1.),.87*rise);
  let edge=shape.x*(vec4f(1.)-.79*pinch)+flow.z*smoothstep(vec4f(0.),vec4f(1.),1.38*rise);
  var d2=dx*dx+dz*dz;
  if(ringRadius>0.){
    let gap=sqrt(d2)-ringRadius*(vec4f(1.)-.17*pinch);
    d2=gap*gap;
  }
  let overlap=vec4f(1.)-smoothstep(vec4f(0.),edge*edge,d2);
  let cool=rise*flow.y/(vec4f(.88)+.12*fuel);
  let buoyancy=vec4f(1.)-smoothstep(vec4f(.1),vec4f(1.16),cool);
  let cover=smoothstep(-.045*height,0.,local.y)
            *(vec4f(1.)-smoothstep(vec4f(1.44),vec4f(1.72),rise));
  let strength=overlap*buoyancy*cover;
  return vec2f(dot(p(row),strength),dot(p(row+1u),strength));
}
`

// A separate tag in heatRow+2.z keeps legacy track IDs 0..4 and
// their phase-change variants 8..12 available in the very same shader.
export function flameHeatState(phase){
  const transfer=phase?`
       if(u.b[heatRow+2u].z>=24.){
         let dose=clamp(rvHeatAmount,0.,1.)*rvHeatSample.y;
         let melted=rv_heat_ease((dose-.035)/.265);
         let removed=rv_heat_ease((dose-.47)/.56);
         rvTransfer=vec4f(melted,removed,0.,1.);
       }`:''
  return `if(u.b[heatRow+2u].z>=16.){
       let rvHeatSample=rv_flame_exposure(heatRow,C[k].xyz);${transfer}
       rvHeatLocal=true;
       rvHeatAmount=clamp(rvHeatAmount,0.,1.)*rvHeatSample.x;
     }else`
}
