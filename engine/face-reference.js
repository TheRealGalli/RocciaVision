// Frontal masks only. Input is a set of hand-marked points, never an image or a file.
// Each [x,y] uses image axes (y down). Left and right as seen by the viewer.
// eyes: outer corners L,R. lids: top L,bottom L,top R,bottom R. brows: centres L,R.
// mouth: left corner,right corner,upper and lower inner edges at the centre.
const round = n => +n.toFixed(6) + 0
const clamp = (x,lo=-1) => round(Math.min(1,Math.max(lo,x)))
const fail = (where,why) => { throw new Error('face reference '+where+': '+why) }
const labels = ['MBP','A','EI','OU','FV','REST']

function measure(frame,where){
  for(const [key,n] of Object.entries({eyes:2,lids:4,brows:2,mouth:4})){
    const a=frame?.[key]
    if(!Array.isArray(a)||a.length!==n)fail(where+'.'+key,'expected '+n+' points')
    for(const p of a)if(!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1]))
      fail(where+'.'+key,'each point must be [x,y] with finite numbers')
  }
  // The eye axis fixes the scale and roll for each image, even during a blink.
  const [[x,y],[x1,y1]]=frame.eyes, d=Math.hypot(x1-x,y1-y)
  if(!(d>0&&Number.isFinite(d)))fail(where+'.eyes','mark two distinct outer corners')
  const u=(x1-x)/d,v=(y1-y)/d
  const local=([a,b])=>{
    const i=(a-x)/d,j=(b-y)/d
    if(!Number.isFinite(i)||!Number.isFinite(j)||Math.max(Math.abs(i),Math.abs(j))>10)
      fail(where,'check the scale of points against the eye corners')
    return [i*u+j*v,j*u-i*v]
  }
  const [l,r,top,bottom]=frame.mouth.map(local), lids=frame.lids.map(local)
  const gap=(a,b,key)=>{
    if(b[1]<a[1]-1e-8)fail(where+'.'+key,'mark the upper edge first')
    return Math.max(0,b[1]-a[1])
  }
  if(r[0]-l[0]<1e-6)fail(where+'.mouth','mark distinct corners, left then right')
  if((l[1]+r[1])/2<=0)fail(where,'expected mouth below the eye axis, check the order of the eye corners')
  if(lids[0][0]>=lids[2][0])fail(where+'.lids','mark the left eye first')
  const [a,b]=frame.brows.map(local)
  return {
    width:r[0]-l[0],opening:gap(top,bottom,'mouth'),
    // Use the upper edge as a reference so a falling jaw alone cannot cause a smile.
    lift:top[1]-(l[1]+r[1])/2,browHeight:-(a[1]+b[1])/2,
    leftGap:gap(lids[0],lids[1],'lids'),rightGap:gap(lids[2],lids[3],'lids')
  }
}

function series(input,path,warnings){
  const n=measure(input?.neutral,path+'neutral')
  if(Math.min(n.leftGap,n.rightGap)<1e-6)fail(path+'neutral.lids','use a neutral mask with both eyes open')
  if(!Array.isArray(input.frames)||!input.frames.length)fail(path+'frames','mark at least one frame')
  let previous=-1
  const frames=Array.from(input.frames,(f,i)=>{
    const where=path+'frames['+i+']'
    if(!Number.isFinite(f?.t)||f.t<0||f.t<=previous)fail(where+'.t','expected increasing nonnegative seconds')
    previous=f.t
    if(f.shape!==undefined&&!labels.includes(f.shape))fail(where+'.shape','choose '+labels.join(', '))
    const m=measure(f,where)
    const left=clamp(1-m.leftGap/n.leftGap,0), right=clamp(1-m.rightGap/n.rightGap,0)
    if(Math.abs(left-right)>.4)warnings.push(where+': the eyelids differ. The rig blinks both eyes together.')
    const blink=clamp((left+right)/2,0),brow=clamp((m.browHeight-n.browHeight)/.1)
    const smile=clamp((m.lift-n.lift)/(.15*n.width))
    return {t:f.t,opening:round(m.opening),width:round(m.width),widthRatio:round(m.width/n.width),
      openingRatio:round(m.opening/n.width),blink,brow,smile}
  })
  return {neutral:Object.fromEntries(Object.entries(n).map(([k,v])=>[k,round(v)])),frames}
}

// Ratios are measured in neutral mouth widths. Use a robust centre for each
// manually labelled shape. A still cannot distinguish teeth contact or silence.
function calibrate(samples,frames){
  const centres={MBP:[0,1],A:[.52,1],EI:[.17,1.2],OU:[.35,.64]}
  const median=a=>{
    a.sort((x,y)=>x-y)
    return (a[(a.length-1)>>1]+a[a.length>>1])/2
  }
  for(const shape of Object.keys(centres)){
    const examples=samples.filter((s,i)=>frames[i].shape===shape)
    if(examples.length)centres[shape]=[median(examples.map(s=>s.openingRatio)),median(examples.map(s=>s.widthRatio))]
  }
  return centres
}
function suggest(frame,centres){
  const {openingRatio:h,widthRatio:w}=frame
  if(h<=.045)return 'MBP'
  let best=Infinity,shape
  for(const [key,[a,b]] of Object.entries(centres)){
    // Closure mainly depends on the lip gap. A wide smile can still be closed.
    const delta=key==='MBP'?Math.abs(h-a)*2:Math.hypot(h-a,w-b)
    if(delta<best){best=delta;shape=key}
  }
  return shape
}

function compare(ref,rendered,warnings){
  const other=series(rendered,'rendered.',warnings)
  if(ref.length!==other.frames.length)fail('rendered.frames','match all reference times')
  const meanAbsolute={openingRatio:0,widthRatio:0,blink:0,brow:0,smile:0}
  const errors=other.frames.map((frame,i)=>{
    const target=ref[i],error={t:target.t}
    if(Math.abs(frame.t-target.t)>1e-6)fail('rendered.frames['+i+'].t','match reference time '+target.t)
    for(const k of Object.keys(meanAbsolute)){
      error[k]=round(frame[k]-target[k])
      meanAbsolute[k]+=Math.abs(error[k])
    }
    return error
  })
  for(const k of Object.keys(meanAbsolute))meanAbsolute[k]=round(meanAbsolute[k]/ref.length)
  return {errors,meanAbsolute}
}

// Times in seconds. Boundaries lie halfway between consecutive samples. The last
// sample lasts half a step (one frame at 25 fps for a single sample), or until end.
export function analyzeFaceReference(input){
  const warnings=[]
  const {neutral,frames}=series(input,'',warnings)
  const last=frames.at(-1).t
  const end=input.end===undefined?last+(frames.length===1 ? .04 : (last-frames.at(-2).t)/2):input.end
  if(!Number.isFinite(end)||end<=last)fail('end','expected seconds after the last sample')
  const centres=calibrate(frames,input.frames),poses=[],expressions=[]
  let from=frames[0].t
  for(const [i,m] of frames.entries()){
    const {t,blink,brow,smile}=m
    expressions.push({t,blink,brow,smile})
    m.suggested=suggest(m,centres)
    m.shape=input.frames[i].shape??m.suggested
    const to=i+1<frames.length?t+(frames[i+1].t-t)/2:end
    if(!(to>from))fail('frames['+i+'].t','times too close together')
    if(poses.at(-1)?.shape===m.shape)poses.at(-1).to=to
    else poses.push({shape:m.shape,from,to})
    from=to
  }
  const result={face:{expressions,poses},neutral,measurements:frames,warnings}
  if(input.rendered!==undefined)result.comparison=compare(frames,input.rendered,warnings)
  return result
}

// Estimate a rig from the target model's own level, orthographic front view.
// The bounds must enclose the entire model, without the backdrop or padding.
export function fitMaskRig({neutral,bounds}={}){
  const n=measure(neutral,'target.neutral')
  if(Math.min(n.leftGap,n.rightGap)<1e-6)fail('target.neutral','mark the open eyes')
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)
    fail('target.bounds','expected [left,top,width,height] of the 3D mask')
  const [x,y,w,h]=bounds, scale=900/Math.max(w,h)
  const project=([a,b])=>{
    if(a<x||a>x+w||b<y||b>y+h)fail('target.bounds','a point falls outside the mask')
    return [(a-x-w/2)*scale,(y+h/2-b)*scale]
  }
  const mid=(a,b)=>a.map((v,k)=>(v+b[k])/2)
  const [L,R]=neutral.eyes.map(project),[lt,lb,rt,rb]=neutral.lids.map(project)
  const [l,r,top,bottom]=neutral.mouth.map(project)
  neutral.brows.forEach(project)
  const left=mid(lt,lb),right=mid(rt,rb),mouth=mid(top,bottom)
  const halfWidth=((left[0]-L[0])+(R[0]-right[0]))/2
  if(L[0]>=left[0]||R[0]<=right[0]||right[0]<=left[0]||r[0]<=l[0])
    fail('target.neutral','mark eye corners outside the lid centres, mouth corners left to right')
  if(Math.abs(R[1]-L[1])>.06*(R[0]-L[0]))fail('target.neutral','use a level view of the target model')
  const height=(L[1]+R[1]-left[1]-right[1])/2
  return {mouth:mouth.map(round),mouthWidth:round(r[0]-l[0]),
    eyes:[round(mouth[0]+(right[0]-left[0])/2),round((left[1]+right[1])/2)],
    eyeWidth:round(2*halfWidth),eyeTilt:round(Math.atan2(height,halfWidth)*180/Math.PI)}
}
