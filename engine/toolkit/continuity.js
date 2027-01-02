import {readReview,sampleEvidence,quality} from './continuity/quality.js'

// Fixed cadence samples. No decoding, filesystem access, playback or external state.
export const info = {
  description:'Misura tagli, ripetizioni, bordi di blocchi, esposizione, lampi e movimento su griglie 8 bit a cadenza costante.',
  example:{width:2,height:2,fps:25,frames:[[30,30,30,30],[230,230,230,230],[30,30,30,30]]}
}

const defaults = {cut:0.20, exposure:0.16, freezeSeconds:0.5, flash:0.25, flashArea:0.10, flashSeconds:0.16}
// Guard inclusive comparisons against roundoff without accepting a zero change.
const reaches = (value, threshold) => value>0 && value+1e-12>=threshold
function check(ok, message) {
  if (!ok) throw new RangeError('continuity: ' + message)
}
function record(obj, names, label) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(obj)), label + ' deve essere un oggetto JSON')
  const result = Object.create(null)
  for (const k of Reflect.ownKeys(obj)) {
    const d = Object.getOwnPropertyDescriptor(obj,k)
    check(names.includes(k) && d.enumerable && Object.hasOwn(d,'value') && d.value !== undefined,
      label + '.' + String(k) + ' non valido')
    result[k] = d.value
  }
  return result
}
function array(a, min, max, label) {
  check(Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype && a.length >= min && a.length <= max,
    label + ': attesi ' + (min===max ? min : min+'..'+max) + ' elementi')
  check(Reflect.ownKeys(a).length === a.length+1, label + ': array JSON incompleto o con proprietà aggiuntive')
}
function item(a, i, label) {
  const d = Object.getOwnPropertyDescriptor(a,i)
  check(d?.enumerable && Object.hasOwn(d,'value'),label+'['+i+'] deve essere un dato JSON')
  return d.value
}

function decode(frame, n, channels, i) {
  const label = 'frames['+i+']'
  array(frame,n*channels,n*channels,label)
  const raw = new Uint8Array(frame.length)
  for (let k=0;k<raw.length;k++) {
    const v = item(frame,k,label)
    check(Number.isInteger(v) && v>=0 && v<=255,label+'['+k+']: atteso un intero 0..255')
    raw[k] = v
  }
  const y = new Float64Array(n)
  let sum=0, black=0, white=0
  for (let k=0;k<n;k++) {
    const j = 3*k
    // Integer weights keep pure black and white exact in RGB.
    const code = channels===1 ? raw[k]*10000 : 2126*raw[j]+7152*raw[j+1]+722*raw[j+2]
    y[k] = code/2550000
    sum += code
    if (code===0) black++
    if (code===2550000) white++
  }
  return {raw,y,mean:sum/(2550000*n),black:black/n,white:white/n}
}

// Repeated steps in sample space, not a diagnosis of codec artefacts.
// Keep the original raw scores. A bright speck on each of two boundaries
// can pass their mean contrast test on a sparse 24 x 14 review grid.
function seams(y,w,h,size) {
  function axis(length, lines, step, pitch) {
    if (length<=2*size) return null
    let ref=0, count=0
    const borders=[]
    for (let i=1;i<length;i++) {
      const border=i%size===0
      let sum=0, covered=0
      for (let j=0,k=i*step;j<lines;j++,k+=pitch) {
        const jump=Math.abs(y[k]-y[k-step])
        sum+=jump
        if (!border || !reaches(jump,0.04)) continue
        // A step has two relatively flat sides. A one-cell line has a
        // second equally large jump. Never cross into the next scanline.
        const left=Math.abs(y[k-step]-y[k-2*step])
        const right=i+1<length ? Math.abs(y[k+step]-y[k]) : 0
        if (Math.max(left,right)<=jump/2+1e-12) covered++
      }
      if (border) borders.push({mean:sum/lines,covered})
      else { ref+=sum/lines; count++ }
    }
    const interior=ref/count, boundary=borders.reduce((a,b)=>a+b.mean,0)/borders.length
    let support=0, sustained=0
    for (const b of borders) {
      if (!reaches(b.mean-interior,0.04)) continue
      support++
      if (3*b.covered>=2*lines) sustained++
    }
    const required=Math.max(2,Math.ceil(borders.length/2))
    return {interior,boundary,support,excess:Math.max(0,boundary-interior),sustained,required}
  }
  const vertical=axis(w,h,1,w), horizontal=axis(h,w,w,1)
  const detected=[vertical,horizontal].some(a=>a && a.sustained>=a.required && reaches(a.excess,0.04))
  return {vertical,horizontal,detected}
}

// Global integer shift. Evaluate a common interior at bounded cost and then
// check the winning shift against every channel over the full overlap.
function register(a,b,w,h,c,r,stride) {
  if (!r) return null
  let best=Infinity, second=Infinity, baseline=0, dx=0, dy=0, samples=0
  for (let v=-r;v<=r;v++) for (let u=-r;u<=r;u++) {
    let sad=0, count=0
    for (let y=r;y<h-r;y+=stride) for (let x=r;x<w-r;x+=stride) {
      const i=y*w+x
      sad+=Math.abs(a.y[i]-b.y[i+v*w+u])
      count++
    }
    samples=count
    if (!u && !v) baseline=sad
    if (sad<best) {
      second=best; best=sad; dx=u; dy=v
    } else second=Math.min(second,sad)
  }
  if (baseline<0.015*samples || best>0.4*baseline) return null
  let residual=0, low=1, high=0
  for (let y=Math.max(0,-dy);y<Math.min(h,h-dy);y++) {
    for (let x=Math.max(0,-dx);x<Math.min(w,w-dx);x++) {
      const idx=y*w+x, j=idx*c
      low=Math.min(low,a.y[idx]); high=Math.max(high,a.y[idx])
      for (let k=0;k<c;k++) residual+=Math.abs(a.raw[j+k]-b.raw[j+(dy*w+dx)*c+k])
    }
  }
  residual/=255*c*(w-Math.abs(dx))*(h-Math.abs(dy))
  if (high-low<0.03 || residual>0.04 || residual>0.4*baseline/samples) return null
  const gap = (second-best)/baseline
  return gap<0.03 ? {ambiguous:true,residual} : {dx,dy,residual,ambiguous:false}
}

function compare(a,b,i,c,t) {
  const n=a.y.length, delta=b.mean-a.mean
  let abs=0, structure=0, color=0, changed=0, rise=0, fall=0
  for (let k=0;k<n;k++) {
    const d=b.y[k]-a.y[k]
    if (reaches(d,t.flash)) rise++
    if (reaches(-d,t.flash)) fall++
    structure+=Math.abs(d-delta)
    let diff=0, chroma=0
    for (let j=k*c;j<(k+1)*c;j++) {
      const channel=(b.raw[j]-a.raw[j])/255
      diff+=Math.abs(channel)
      if (c===3) chroma+=Math.abs(channel-d)
    }
    abs+=diff/c
    color+=chroma/c
    if (reaches(diff/c,t.cut/2)) changed++
  }
  return {index:i,delta,mae:abs/n,structure:structure/n,chroma:color/n,changed:changed/n,
    rise:rise/n,fall:fall/n,shift:null}
}

// A pulse needs a coherent leading edge AND a return of the same pixels.
// Consume both edges so alternating plateaus do not double count a flash.
function pulses(images,pairs,fps,t) {
  const flashes=[], edges=new Set(), n=images[0].y.length
  const maxFrames=Math.floor(t.flashSeconds*fps+1e-10)
  for (let i=1;i<images.length-1;i++) {
    const edge=pairs[i-1]
    const sign=edge.rise>=edge.fall?1:-1
    const area=Math.max(edge.rise,edge.fall)
    if (area<t.flashArea || Math.min(edge.rise,edge.fall)>area*0.2 || edge.shift) continue
    const before=images[i-1], pulse=images[i]
    for (let j=i+1;j<images.length && j<=i+maxFrames;j++) {
      const back=pairs[j-1]
      if ((sign>0 ? back.fall : back.rise)<t.flashArea) continue
      let restored=0, magnitude=0, error=0
      for (let k=0;k<n;k++) {
        const d=sign*(pulse.y[k]-before.y[k])
        const drop=sign*(images[j-1].y[k]-images[j].y[k])
        if (reaches(d,t.flash) && reaches(drop,t.flash) && Math.abs(images[j].y[k]-before.y[k])<=t.flash/3) {
          restored++; magnitude+=d
        }
      }
      if (restored/n<t.flashArea || restored/n+1e-12<area*0.8) continue
      for (let k=0;k<before.raw.length;k++) error+=Math.abs(images[j].raw[k]-before.raw[k])
      if (error/(255*before.raw.length)>0.08) continue
      flashes.push({start:i,endExclusive:j,time:i/fps,duration:(j-i)/fps,
        polarity:sign>0?'bright':'dark',area:restored/n,amplitude:magnitude/restored})
      edges.add(i); edges.add(j)
      i=j
      break
    }
  }
  return {flashes,edges}
}

function cutList(list,count) {
  array(list,0,count-1,'intentionalCuts')
  let previous=0
  return Array.from({length:list.length},(_,i)=>{
    const index=item(list,i,'intentionalCuts')
    check(Number.isInteger(index)&&index>previous&&index<count,
      'intentionalCuts['+i+']: atteso indice crescente da 1 a '+(count-1))
    previous=index
    return index
  })
}

export function run(input) {
  if(input&&Object.hasOwn(input,'review')) {
    const {review,intentionalCuts=[]}=record(input,['review','intentionalCuts'],'input')
    const data=readReview(review)
    return {quality:quality(data,cutList(intentionalCuts,data.frames))}
  }
  const {width:w,height:h,fps,frames,channels:c=1,radius=3,thresholds={},detail='summary',blockSize=8,
    quality:requested=false,intentionalCuts} =
    record(input,['width','height','fps','frames','channels','radius','thresholds','detail','blockSize','quality','intentionalCuts'],'input')
  for (const [k,v] of [['width',w],['height',h]]) check(Number.isInteger(v)&&v>=1&&v<=512,k+' deve essere intero 1..512')
  check(Number.isFinite(fps)&&fps>=1&&fps<=240,'fps deve essere compreso fra 1 e 240')
  check(c===1||c===3,'channels deve essere 1 o 3')
  check(Number.isInteger(radius)&&radius>=0&&radius<=4,'radius deve essere intero 0..4')
  check(Number.isInteger(blockSize)&&blockSize>=2&&blockSize<=64,'blockSize deve essere intero 2..64')
  check(detail==='summary'||detail==='full','detail deve essere summary o full')
  const t={...defaults,...record(thresholds,Object.keys(defaults),'thresholds')}
  for (const [k,v] of Object.entries(t)) {
    const max=k==='freezeSeconds'?3600:k==='flashSeconds'?0.25:1
    check(Number.isFinite(v)&&v>0&&v<=max,'thresholds.'+k+' deve essere in (0, '+max+']')
  }
  array(frames,2,2048,'frames')
  check(typeof requested==='boolean','quality deve essere booleano')
  check(requested||intentionalCuts===undefined,'intentionalCuts richiede quality:true sui campioni')
  const declared=requested ? cutList(intentionalCuts===undefined?[]:intentionalCuts,frames.length) : []
  const n=w*h, count=frames.length
  check(n*count<=1_000_000,'frames supera 1000000 pixel totali')
  const images=Array.from({length:count},(_,i)=>decode(item(frames,i,'frames'),n,c,i))
  const r=Math.min(radius,Math.floor(w/4),Math.floor(h/4))
  const stride=Math.max(1,Math.ceil(Math.sqrt((w-2*r)*(h-2*r)*(2*r+1)**2/20000)))
  const pairs=[]
  for (let i=1;i<count;i++) {
    const a=images[i-1], b=images[i], p=compare(a,b,i,c,t)
    if (p.structure>=0.015) p.shift=register(a,b,w,h,c,r,stride)
    pairs.push(p)
  }
  const {flashes,edges}=pulses(images,pairs,fps,t)
  const cuts=[], exposureJumps=[], freezes=[], shifts=[]
  let duplicates=0, start=0, activity=0, peakActivity=0, comparable=0
  for (let i=1;i<=count;i++) {
    const p=pairs[i-1]
    if (p?.mae===0) duplicates++
    else {
      const duration=(i-start)/fps
      if (i-start>=2 && duration+1e-12>=t.freezeSeconds)
        freezes.push({start,endExclusive:i,time:start/fps,duration,wholeSequence:i-start===count})
      start=i
    }
    if (!p) break
    const at={index:i,time:i/fps}
    if (edges.has(i)) p.kind='flash'
    else if (p.shift) {
      p.kind=p.shift.ambiguous?'ambiguous':'translation'
      shifts.push({...at,...p.shift})
    } else if (p.changed>=0.35 && reaches(Math.max(p.structure,p.chroma),t.cut)) {
      p.kind='cut'
      cuts.push({...at,structure:p.structure,chroma:p.chroma,changed:p.changed})
    } else if (reaches(Math.abs(p.delta),t.exposure)) {
      p.kind='exposure'
      exposureJumps.push({...at,delta:p.delta})
    } else p.kind=p.mae===0?'duplicate':'other'
    if (p.kind!=='cut' && p.kind!=='flash') {
      const amount=Math.max(p.structure,p.chroma)
      activity+=amount; comparable++
      peakActivity=Math.max(peakActivity,amount)
    }
  }
  const exposure=images.map(({mean,black,white})=>({mean,black,white}))
  const measurable=Math.max(w,h)>2*blockSize
  const grid=measurable ? images.map(f=>seams(f.y,w,h,blockSize)) : []
  const blocking={blockSize,measurable,indices:grid.flatMap((f,i)=>f.detected?[i]:[])}
  const result={width:w,height:h,channels:c,fps,count,duration:count/fps,thresholds:t,
    cuts,flashes,freezes,exposureJumps,duplicates,static:duplicates===count-1,blocking,
    exposure:{min:Math.min(...exposure.map(f=>f.mean)),max:Math.max(...exposure.map(f=>f.mean)),
      mean:exposure.reduce((s,f)=>s+f.mean,0)/count,
      maxBlack:Math.max(...exposure.map(f=>f.black)),maxWhite:Math.max(...exposure.map(f=>f.white))},
    motion:{radius:r,stride,comparable,meanActivity:comparable?activity/comparable:null,
      peakActivity:comparable?peakActivity:null,shifts}}
  if (requested) result.quality=quality(sampleEvidence(result),declared,pairs)
  if (detail==='full') Object.assign(result,{frames:exposure,transitions:pairs,seams:grid})
  return result
}
