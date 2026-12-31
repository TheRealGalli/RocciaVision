// One face, one continuous edit. The expression bank uses image sides, while
// MediaPipe and the shape keys use performer sides on a non-mirrored take.
import {expressionBank, recordExpression, readExpression} from './core/expression-bank.js'

const pairs='browDown browOuterUp cheekSquint eyeBlink eyeLookDown eyeLookIn eyeLookOut eyeLookUp eyeSquint eyeWide jaw mouthDimple mouthFrown mouthLowerDown mouthPress mouthSmile mouthStretch mouthUpperUp noseSneer mouth'
const sides=['Left','Right']
const labels=new Set(['_neutral','browInnerUp','cheekPuff','jawForward','jawOpen','mouthClose','mouthFunnel','mouthPucker',
  'mouthRollLower','mouthRollUpper','mouthShrugLower','mouthShrugUpper',...pairs.split(' ').flatMap(k=>sides.map(s=>k+s))])
const check=(ok,message)=>{if(!ok)throw Error('face_curves: '+message)}
const numeric=Number.isFinite,rate=f=>numeric(f)&&f>=1&&f<=240
const round=x=>+x.toFixed(5)
const maxFrames=36000
const rowsOK=rows=>check(Array.isArray(rows)&&rows.length>0&&rows.length<=maxFrames,'expected 1..36000 input frames')
function validate(values) {
  const keys=Object.keys(values)
  check(keys.length&&keys.some(k=>k!=='_neutral')&&keys.every(k=>labels.has(k)),'use known MediaPipe blendshape names')
  check(Object.values(values).every(x=>numeric(x)&&x>=0&&x<=1),'blendshape scores must be in [0,1]')
  return values
}

function categories(frame) {
  let a=frame.blendshapes
  if(frame.faceBlendshapes!==undefined){
    check(a===undefined&&Array.isArray(frame.faceBlendshapes)&&frame.faceBlendshapes.length<=1,'expected a single face')
    if(!frame.faceBlendshapes.length)return null
    a=frame.faceBlendshapes[0]?.categories
  }
  if(a===null)return null
  if(Array.isArray(a)){
    const row=Object.create(null)
    for(const c of a){
      const k=c?.categoryName??c?.category_name
      check(typeof k==='string'&&!Object.hasOwn(row,k),'invalid or duplicate blendshape category')
      row[k]=c.score
    }
    return validate(row)
  }
  check(a&&typeof a==='object','supply blendshapes or faceBlendshapes')
  return validate(a)
}

function timed(input) {
  const frames=Array.isArray(input)?input:input.frames
  rowsOK(frames)
  const times=[],rows=[]
  for(const frame of frames){
    check(frame&&[frame.t,frame.timestampMs].filter(v=>v!==undefined).length===1,'supply t in seconds or timestampMs')
    const t=frame.t===undefined&&numeric(frame.timestampMs)?frame.timestampMs/1000:frame.t
    check(numeric(t)&&t>=0&&t>(times.at(-1)??-1),'timestamps must increase strictly')
    times.push(t)
    rows.push(categories(frame))
  }
  const deltas=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
  const fps=input.fps??(deltas.length?1/deltas[Math.floor((deltas.length-1)/2)]:30)
  check(input.fps!==undefined||fps>=5,'specify the actual source fps for sparse timestamps')
  check(rate(fps),'source fps must be in 1..240')
  // Integer milliseconds alternate between 33 and 34 ms at 30 fps. Snap
  // quantised timestamps only when the explicit nominal clock fits the take.
  const local=times.map(t=>t-times[0])
  if(input.fps!==undefined){
    const grid=local.map(t=>Math.round(t*fps)/fps)
    if(grid.every((t,i)=>Math.abs(local[i]-t)<=.00100001&&(!i||t>grid[i-1])))
      return {times:grid,rows,duration:grid.at(-1)+1/fps,fps}
  }
  return {times:local,rows,duration:local.at(-1)+1/fps,fps}
}

function mapExpression(record) {
  const {duration}=readExpression(record)
  const {channels,fps}=record
  const rows=record.rows.map(values=>{
    const row=Object.fromEntries(channels.map((k,i)=>[k,values[i]])),shapes={}
    if('opening' in row)shapes.jawOpen=row.opening
    if('width' in row){
      shapes.mouthStretchLeft=shapes.mouthStretchRight=Math.max(0,row.width)
      shapes.mouthPucker=Math.max(0,-row.width)
    }
    for(const [i,s] of sides.entries()){
      const other=sides[1-i]
      if('blink'+s in row)shapes['eyeBlink'+other]=row['blink'+s]
      for(const [name,up,down] of [['brow','browOuterUp','browDown'],['smile','mouthSmile','mouthFrown']]){
        if(!(name+s in row))continue
        shapes[up+other]=Math.max(0,row[name+s])
        shapes[down+other]=Math.max(0,-row[name+s])
      }
    }
    check(Object.keys(shapes).length,'head angles alone do not animate facial shape keys')
    return validate(shapes)
  })
  return {rows,fps,duration}
}

function source(input) {
  check(input&&typeof input==='object','expected a measured track or timed frames')
  const {format,channels}=input
  if(format==='roccia-expression-1'){
    rowsOK(input.rows)
    check(rate(input.fps),'invalid expression fps')
    return mapExpression(input)
  }
  if(format==='roccia-performance-1'){
    rowsOK(input.frames)
    check(rate(input.fps),'invalid performance fps')
    const bank=expressionBank(input,{smooth:0})
    return {duration:bank.duration,fps:bank.fps,bank}
  }
  if(format==='vision-acting-detail-1'||format==='vision-contours-1'){
    const detail=format==='vision-acting-detail-1'
    const data=detail?input.values:input.rows,fps=detail?input.key?.[5]:input.fps
    rowsOK(data)
    check(rate(fps)&&Array.isArray(channels)&&channels.length<=100&&new Set(channels).size===channels.length,'invalid capture header')
    const indexes=channels.flatMap((k,i)=>labels.has(k)?[i]:[])
    const rows=data.map(r=>{
      if(r===null)return null
      check(Array.isArray(r)&&r.length===channels.length,'invalid capture row')
      return validate(Object.fromEntries(indexes.map(i=>[channels[i],r[i]])))
    })
    return {rows,fps,duration:rows.length/fps}
  }
  check(!format,'unsupported input format')
  return timed(input)
}

// Use separate blur radii for faster articulators. Never borrow samples from
// outside the requested cut. Full eyelid and lip contacts survive smoothing.
function smoothFrames(rows,channels,sigma) {
  if(sigma===0)return rows
  const kernels=channels.map(k=>{
    const s=sigma*(/^eyeBlink/.test(k) ? .35 : /^(mouth|jaw)/.test(k) ? .5 : 1)
    if(s<.1)return [1]
    return Array.from({length:Math.ceil(s*2.5)+1},(_,n)=>Math.exp(-.5*(n/s)**2))
  })
  return rows.map((row,i)=>row.map((v,j)=>{
    const k=channels[j]
    if(i===0||i===rows.length-1||k==='jawOpen'&&v<=.02||/^(eyeBlink|mouthClose)/.test(k)&&v>=.9)return v
    const kernel=kernels[j],radius=kernel.length-1
    if(!radius)return v
    let sum=0,total=0
    for(let n=Math.max(0,i-radius);n<=Math.min(rows.length-1,i+radius);n++){
      const w=kernel[Math.abs(i-n)]
      sum+=rows[n][j]*w
      total+=w
    }
    return round(sum/total)
  }))
}

export function faceCurves(input,{fps=30,from=0,to,smooth=.03}={}){
  check(Number.isInteger(fps)&&fps>=1&&fps<=120&&numeric(smooth)&&smooth>=0&&smooth<=.12,'use 1..120 fps and 0..0.12 s smoothing')
  let track=source(input)
  if(to===undefined)to=track.duration
  check(numeric(from)&&numeric(to)&&from>=0&&to>from&&to<=track.duration+1e-8,'select an interval inside the track')
  const count=Math.ceil((to-from)*fps-1e-8)
  check(count>0&&count<=maxFrames,'choose a shorter interval or lower fps, maximum 36000 output frames')
  let start=from,end=to,bridged=0
  if(track.bank){
    const bank=track.bank
    track=mapExpression(recordExpression(input,{label:'shape keys',from,to},bank))
    start=0
    end=to-from
    bridged=bank.gaps.filter(g=>g.to>from&&g.from<to).length
  }
  const samples=[]
  let channels,missing=0
  for(const [i,row] of track.rows.entries()){
    const t=track.times?.[i]??i/track.fps
    if(t<start-1e-9||t>=end-1e-9)continue
    if(!row){missing++;continue}
    const keys=Object.keys(row).filter(k=>k!=='_neutral')
    channels??=keys
    check(channels.length===keys.length&&keys.every(k=>channels.includes(k)),'blendshape list changed inside the take')
    if(samples.length){
      const gap=t-samples.at(-1).t
      check(gap<=1/track.fps+.12+1e-8,'tracking loss longer than 120 ms, split the interval')
      if(missing||gap>1.5/track.fps)bridged++
    }else check(!missing&&t-start<=1/track.fps+1e-8,'missing start of take')
    missing=0
    samples.push({t,values:channels.map(k=>row[k])})
  }
  check(samples.length&&!missing&&end-samples.at(-1).t<=1/track.fps+1e-8,'missing end of take')
  let j=0
  const rows=Array.from({length:count},(_,i)=>{
    const t=start+i/fps
    while(j+1<samples.length&&samples[j+1].t<=t)j++
    const a=samples[j],b=samples[j+1]??a
    const f=a===b?0:Math.max(0,(t-a.t)/(b.t-a.t))
    return a.values.map((v,k)=>round(v+(b.values[k]-v)*f))
  })
  return {format:'roccia-face-curves-1',source:input.format??'timed-blendshapes',from,to,fps,smooth,bridged,
    channels,rows:smoothFrames(rows,channels,smooth*fps)}
}

// A compact approximation for existing Vision rigs. Only drive controls
// supported by the input. Preserve the existing pose for everything else.
export function asExpression(curves,label='take') {
  const {rows,channels,from,to,fps}=curves
  const map=[]
  function add(name,positive,negative) {
    const a=channels.indexOf(positive),b=channels.indexOf(negative)
    if(a>=0||b>=0)map.push([name,r=>(r[a]??0)-(r[b]??0)])
  }
  add('opening','jawOpen')
  for(const [i,side] of sides.entries()){
    const src=sides[1-i]
    add('blink'+side,'eyeBlink'+src)
    add('smile'+side,'mouthSmile'+src,'mouthFrown'+src)
    add('brow'+side,'browOuterUp'+src,'browDown'+src)
  }
  const stretch=channels.flatMap((name,i)=>name.startsWith('mouthStretch')?[i]:[])
  const pucker=channels.indexOf('mouthPucker')
  if(stretch.length||pucker>=0)map.push(['width',r=>stretch.reduce((v,i)=>v+r[i]/stretch.length,0)-(r[pucker]??0)])
  check(map.length,'no compatible expression channels, use shape_keys')
  const out={format:'roccia-expression-1',label,from,to,fps,channels:map.map(([k])=>k),
    rows:rows.map(r=>map.map(([,fn])=>round(fn(r))))}
  readExpression(out)
  return out
}
