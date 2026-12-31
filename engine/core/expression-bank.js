// Reuse a recorded performance on another rig. Image-left always means the
// viewer's left. The neutral pose is zero on every channel, including width.
// Positive angles are clockwise roll, nose down and nose towards image-right.
const channels={
  blinkLeft:[0,1],blinkRight:[0,1],browLeft:[-1,1],browRight:[-1,1],
  smileLeft:[-1,1],smileRight:[-1,1],roll:[-25,25],nod:[-20,20],
  yaw:[-35,35],opening:[0,1],width:[-1,1]
}
const keys=Object.keys(channels), degrees=180/Math.PI
const {min,max,atan,exp}=Math,finite=Number.isFinite
const check=(ok,message)=>{if(!ok)throw new Error('expressionBank: '+message)}
const limit=(v,lo=0,hi=1)=>max(lo,min(hi,v))
const build=fn=>Object.fromEntries(keys.map(k=>[k,limit(fn(k),...channels[k])||0]))
export const neutralExpression=()=>build(()=>0)

function value(p,k) {
  const x=p[k]===undefined?0:p[k]
  check(finite(x),k+' must be finite')
  return x
}
function factors(input,fallback) {
  const valid=x=>check(finite(x)&&x>=0,'use finite nonnegative channel factors')
  if(typeof input==='number') {
    valid(input)
    return ()=>input
  }
  check(input && typeof input==='object' && !Array.isArray(input),'use a number or channel factors')
  for(const k of Object.keys(input)) {
    check(Object.hasOwn(channels,k),'unknown channel '+k)
    valid(input[k])
  }
  return k=>Object.hasOwn(input,k)?input[k]:fallback
}
// A partial weight map touches *only* its named channels. A second smile can
// be layered over the take without disturbing lip contact, head pose or eyes.
export function mixExpressions(a,b,weight=.5) {
  const amount=factors(weight,0)
  return build(k=>{
    const t=limit(amount(k))
    return value(a,k)*(1-t)+value(b,k)*t
  })
}
export function scaleExpression(pose,intensity=1) {
  const gain=factors(intensity,1)
  return build(k=>value(pose,k)*gain(k))
}

// Project the nose crest onto the unrolled eye basis in *pixels*. The local
// reader stores normalized image coordinates, often in a vertical recording.
// These two angles are estimates of relative movement, not camera calibration.
function nosePosition(f,w,h) {
  function mean(points) {
    if(!Array.isArray(points)||!points.length)return
    let x=0,y=0
    for(const p of points) {
      if(!finite(p?.[0])||!finite(p?.[1]))return
      x+=p[0];y+=p[1]
    }
    return [w*x/points.length,h*y/points.length]
  }
  let a=mean(f.eye1),b=mean(f.eye2)
  const tip=mean(Array.isArray(f.nose)?f.nose.slice(-2):null)
  if(!a||!b||!tip)return {}
  if(a[0]>b[0])[a,b]=[b,a]
  const u=b[0]-a[0],v=b[1]-a[1],d=u*u+v*v
  if(d<1e-12)return {}
  const x=tip[0]-(a[0]+b[0])/2,y=tip[1]-(a[1]+b[1])/2
  return {yaw:(x*u+y*v)/d,nod:(y*u-x*v)/d}
}

function observation(f,w,h) {
  const m=f?.motion
  if(!m||f.lost)return null
  const p={...nosePosition(f,w,h),roll:m.roll,width:m.lipWidth,opening:m.opening}
  for(const [i,side] of ['Left','Right'].entries()) {
    p['blink'+side]=m.lids?.[i]
    p['brow'+side]=m.brows?.[i]
    // The lip centre descends when talking. Only the residual lift is a smile.
    const c=m.corners?.[i]
    if(finite(c))p['smile'+side]=c-.32*(finite(m.opening)?m.opening:0)
  }
  return keys.some(k=>finite(p[k]))?p:null
}

function calibration(samples,reference,manual) {
  function quantile(rows,k,q) {
    const values=rows.map(p=>p?.[k]).filter(finite).sort((a,b)=>a-b)
    if(!values.length)return
    const x=(values.length-1)*q,i=Math.floor(x)
    return values[i]+(values[min(i+1,values.length-1)]-values[i])*(x-i)
  }
  const base={}
  for(const k of keys) {
    // By default estimate open lids and a closed mouth separately. A short
    // user-selected neutral interval overrides the automatic percentiles.
    const q=manual ? .5 : k.startsWith('blink') ? .75 : k==='opening' ? .06 : .5
    base[k]=quantile(reference,k,q)
  }
  const width=max(.25,base.width??.8)
  const span=max(.34*width,(quantile(samples,'opening',.98)??0)-(base.opening??0))
  function normalize(p,k) {
    if(!finite(p[k])||!finite(base[k]))return 0
    const d=p[k]-base[k]
    if(k.startsWith('blink'))return (-d/max(.035,base[k])-.06)/.66
    if(k.startsWith('brow'))return d/.115
    if(k.startsWith('smile'))return d/(.15*width)
    if(k==='width')return d/(.28*width)
    if(k==='opening')return d/span
    if(k==='roll')return d*degrees
    return atan(d/(k==='nod' ? .54 : .48))*degrees
  }
  return samples.map(p=>p && build(k=>normalize(p,k)))
}

// A symmetric window removes tracking jitter without temporal lag. Blinks and
// lip contacts need a much shorter kernel. Never smooth through a cut or loss.
function smoothRun(rows,start,end,sigma) {
  if(!sigma||end-start<2)return
  const src=rows.slice(start,end),radius=Math.ceil(2*sigma)
  for(let i=0;i<src.length;i++)rows[start+i]=build(k=>{
    // Keep an observed lip contact closed, even between two strong vowels.
    if(k==='opening'&&src[i][k]===0)return 0
    if(k.startsWith('blink')&&src[i][k]===1)return 1
    const s=sigma*(k.startsWith('blink') ? .35 : k==='opening'||k==='width' ? .48 : .8)
    let sum=0,total=0
    for(let j=max(0,i-radius);j<=min(src.length-1,i+radius);j++) {
      const w=j===i?1:exp(-.5*((i-j)/s)**2)
      sum+=src[j][k]*w;total+=w
    }
    return sum/total
  })
}

export function expressionBank(track,{neutral,gap=.12,fade=.16,smooth=.04}={}) {
  const {fps,frames,sections,size=[1,1]}=track??{}
  check(finite(fps)&&fps>0&&fps<=240,'expected a frame rate up to 240 fps')
  check(Array.isArray(frames)&&frames.length,'expected ordered frames')
  check(Array.isArray(size)&&size.length===2&&size.every(v=>finite(v)&&v>0),'expected [width,height]')
  check([gap,fade,smooth].every(v=>finite(v)&&v>=0)&&smooth<=.5,'gap, fade and smooth must be nonnegative seconds, smooth up to .5')
  const n=frames.length,duration=n/fps,starts=new Set([0,n])
  if(sections!==undefined){
    check(Array.isArray(sections),'expected an array of sections')
    for(const section of sections) {
      check(Number.isInteger(section?.first)&&section.first>=0&&section.first<n,'invalid section boundary')
      starts.add(section.first)
    }
  }
  const range=(from,to)=>finite(from)&&finite(to)&&from>=0&&to>from&&to<=duration+1e-8
  const raw=Array.from(frames,f=>observation(f,...size))
  let ref=raw
  if(neutral!==undefined) {
    check(Array.isArray(neutral)&&neutral.length===2&&range(...neutral),'use neutral: [from,to] in seconds')
    ref=raw.filter((p,i)=>p && i/fps>=neutral[0] && i/fps<neutral[1])
    check(ref.length,'the neutral interval has no measurements')
  }
  const rows=calibration(raw,ref,neutral!==undefined)
  const gaps=[]
  for(let i=0;i<n;) {
    const start=i,missing=!rows[i]
    do{i++}while(!starts.has(i)&&(!rows[i])===missing)
    if(!missing){smoothRun(rows,start,i,smooth*fps);continue}
    const left=starts.has(start)?null:rows[start-1]
    const right=starts.has(i)?null:rows[i]
    const bridge=!!(left&&right&&i-start<=gap*fps+1e-8&&!frames.slice(start,i).some(f=>f?.lost==='multiple'))
    gaps.push({from:start/fps,to:i/fps,bridged:bridge})
  }
  // Fill after smoothing both sides. A long loss relaxes towards neutral
  // on each side, never carrying a blink across the missing sequence.
  for(const g of gaps) {
    const start=Math.round(g.from*fps),end=Math.round(g.to*fps)
    const a=starts.has(start)?null:rows[start-1],b=starts.has(end)?null:rows[end]
    const span=min(fade*fps,(end-start+1)/(a&&b?2:1))
    for(let i=start;i<end;i++) {
      const left=i-start+1,right=end-i
      if(g.bridged)rows[i]=mixExpressions(a,b,left/(left+right))
      else if(a&&left<span)rows[i]=scaleExpression(a,1-left/span)
      else if(b&&right<span)rows[i]=scaleExpression(b,1-right/span)
      else rows[i]=neutralExpression()
    }
  }
  function at(t,intensity=1) {
    check(finite(t),'expected seconds')
    if(t<0||t>duration)return neutralExpression()
    const frame=min(n-1,t*fps),i=Math.floor(frame+1e-9)
    const pose=starts.has(i+1)||frame<=i?rows[i]:mixExpressions(rows[i],rows[i+1],frame-i)
    return scaleExpression(pose,intensity)
  }
  function interval(label,from=0,to=duration) {
    check(typeof label==='string'&&label.trim()&&range(from,to),'expected a label and an interval inside the edit')
    const length=to-from
    // Half-open source interval. At the endpoint hold the last included frame.
    const last=max(from,(Math.ceil(to*fps-1e-9)-1)/fps)
    return {label,from,to,duration:length,at(t,intensity=1){
      check(finite(t),'expected local seconds')
      return t<0||t>length+1e-9?neutralExpression():at(min(from+t,last),intensity)
    }}
  }
  return {fps,duration,gaps,at,interval}
}

// A small, portable motion clip, independent of geometry, footage and audio.
// Keys are sampled at the recorded rate. No crossing gaps or edits by default.
export function recordExpression(track,{label,from,to,select=keys},bank=expressionBank(track)){
  check(Object.keys(channels).length>=select?.length && Array.isArray(select)&&select.length>0&&
    new Set(select).size===select.length&&select.every(k=>Object.hasOwn(channels,k)),'select distinct known channels')
  const clip=bank.interval(label,from,to)
  check(!bank.gaps.some(g=>!g.bridged&&from<g.to&&to>g.from),'the interval contains a lost performance')
  check(!track.sections?.some(s=>s.first>0&&s.first/bank.fps>from&&s.first/bank.fps<to),'split this interval at the cut')
  const n=Math.ceil(clip.duration*bank.fps-1e-8)
  const rows=Array.from({length:n},(_,i)=>{
    const pose=clip.at(i/bank.fps)
    return select.map(k=>+pose[k].toFixed(5))
  })
  return {format:'roccia-expression-1',label,from,to,fps:bank.fps,channels:select.slice(),rows}
}
export function readExpression(record){
  const {format,label,from,to,fps,channels:select,rows}=record??{}
  check(format==='roccia-expression-1'&&typeof label==='string'&&label.trim()&&finite(fps)&&fps>0&&finite(from)&&finite(to)&&to>from,'invalid expression header')
  check(Array.isArray(select)&&select.length&&select.every(k=>Object.hasOwn(channels,k))&&new Set(select).size===select.length,'invalid expression channels')
  check(Array.isArray(rows)&&rows.length>0&&Math.ceil((to-from)*fps-1e-8)===rows.length&&
    rows.every(r=>Array.isArray(r)&&r.length===select.length&&r.every(finite)),'invalid expression rows')
  function apply(base,t,weight=1){
    check(finite(t),'expected local seconds')
    if(t<0||t>=to-from)return scaleExpression(base)
    const v=Math.min(rows.length-1,t*fps),i=Math.floor(v),a=rows[i],b=rows[Math.min(i+1,rows.length-1)]
    const amount=factors(weight,0)
    const patch={},mix={}
    for(const [j,k] of select.entries()){
      patch[k]=a[j]+(b[j]-a[j])*(v-i)
      mix[k]=amount(k)
    }
    return mixExpressions(base,patch,mix)
  }
  return {label,duration:to-from,apply}
}
