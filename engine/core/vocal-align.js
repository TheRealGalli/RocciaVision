// Refine timed Italian words against an isolated voice envelope. A valley can help
// locate a lip closure, but it cannot identify a vowel. Spelling still supplies
// all mouth shapes. No ASR, file access or model is required by this module.
import {compileFace} from './face.js'

const {min,max,abs,round,ceil,floor}=Math
const clip=(x,a,b)=>min(b,max(a,x))
const contact=s=>s==='MBP'||s==='FV'
const r3=v=>+v.toFixed(3)
const Hz=100 // integer centiseconds on the video clock

function envelope(signal,report){
  const {fps,values}=signal||{}
  if(!Number.isFinite(fps)||fps<10||fps>2000||!(Array.isArray(values)||ArrayBuffer.isView(values))||!values.length)
    throw new Error('signal: expected fps 10..2000 and a non-empty array of levels')
  for(const x of values) if(!Number.isFinite(x)||x<0||x>1) throw new Error('signal.values: levels must be in 0..1')
  const n=max(1,round(values.length*Hz/fps)),e=new Float64Array(n)
  // 30 ms smoothing suppresses isolated excursions without blurring the attacks.
  for(let i=0;i<n;i++){
    const a=clip(round((i-1)*fps/Hz),0,values.length-1),b=min(values.length,max(a+1,round((i+2)*fps/Hz)))
    for(let j=a;j<b;j++) e[i]+=values[j]/(b-a)
  }
  const sorted=e.slice().sort(),lo=sorted[floor(.08*n)],hi=max(sorted[floor(.95*n)],sorted[n-1]*.45)
  const base=min(lo,hi*.65)
  report.levels={floor:r3(lo),high:r3(hi)}
  if(hi<.01) report.warnings.push('Very low level. Check the isolated voice.')
  if(hi && lo>hi*.5) report.warnings.push('Little contrast. The voice may be compressed or mixed with other sounds.')
  for(let i=0;i<n;i++) e[i]=clip((e[i]-base)/max(hi-base,.001),0,1)

  // Hysteresis preserves quiet endings. Bridge only short stops inside words.
  const windows=[]
  let start=-1,last=-1
  for(let i=0;i<n;i++){
    if(start<0 && e[i]>.14) start=i
    if(start<0) continue
    if(e[i]>.07) last=i
    if(i-last>=13 || i===n-1){
      if(last-start>=3) windows.push({a:start,b:last+1})
      start=-1
    }
  }
  return {e,windows,n}
}

// Whisper can split l’ + a vowel into separate tokens or emit Arabic digits.
// Join elisions only when the apostrophe is present and the two tokens touch.
function spoken(text){
  text=text.trim()
  if(!/^(0|[1-9]\d?)$/.test(text)) return text
  const n=Number(text)
  const small=['zero','uno','due','tre','quattro','cinque','sei','sette','otto','nove',
    'dieci','undici','dodici','tredici','quattordici','quindici','sedici','diciassette','diciotto','diciannove']
  if(n<20) return small[n]
  const tens=['','','venti','trenta','quaranta','cinquanta','sessanta','settanta','ottanta','novanta'][floor(n/10)]
  return (n%10===1||n%10===8?tens.slice(0,-1):tens)+(n%10?small[n%10]:'')
}

function prepare(words,{windows,n},report){
  if(!Array.isArray(words)) throw new Error('words: expected an array of timed words')
  const units=[]
  let prefix
  for(const [index,w] of words.entries()){
    if(!w||typeof w.text!=='string'||!Number.isFinite(w.from)||!Number.isFinite(w.to)||
       (w.probability!==undefined&&!(Number.isFinite(w.probability)&&w.probability>=0&&w.probability<=1)))
      throw new Error('words['+index+']: expected text, from, to and optional probability 0..1')
    if(w.probability<.5) report.lowConfidence.push(index)
    const next=words[index+1]
    if(/^[ldcnst]$/i.test(w.text.trim()) && /^['’][aeiouàèéìòù]/i.test(next?.text?.trim?.()) &&
       abs(w.to-next.from)<.05 && w.to>=w.from && next.to>next.from && w.from<=next.from){
      prefix=w
      continue
    }
    const joined=!!prefix
    const skip=()=>{
      if(joined) report.skipped.push(index-1)
      report.skipped.push(index)
    }
    const original=prefix?.from??w.from
    const text=(prefix?.text||'')+spoken(w.text)
    prefix=null
    let a=round(original*Hz),b=round(w.to*Hz)
    if(!w.text.trim() || b<0 || a>=n || b<a){skip();continue}
    const parts=compileFace({words:[{text,from:0,to:1}]}).poses
    if(!parts.length){skip();continue}
    const count=parts.length
    if(b-a<4*count || b-a>max(65,30*count)) report.unusualDuration.push(index)
    // Short, even zero-length Whisper tokens can borrow time from neighbours.
    const extra=max(0,ceil((6*count-(b-a))/2))
    a=max(0,a-extra); b=min(n,b+extra)
    const active=windows.filter(v=>v.a<b+7 && v.b>a-7)
    if(!active.length){skip();continue}
    // Avoid stretching a first word all the way across an instrumental intro.
    // Whisper commonly assigns that gap to the first token of the next phrase.
    const first=active.find(v=>v.b>a && v.a<b) || active[0]
    const last=active.findLast(v=>v.b>a && v.a<b) || active.at(-1)
    const begin=contact(parts[0].shape)?7:3
    a=max(a,first.a-begin)
    b=min(b,last.b+3)
    if(abs(first.a-a)<10) a=max(0,first.a-begin)
    if(abs(last.b-b)<9) b=min(n,last.b+3)
    if(b-a<3){skip();continue}
    if(joined) report.joined.push(index-1)
    units.push({index,a,b,text,count,prob:w.probability??.8,from:original,to:w.to})
  }
  units.sort((p,q)=>p.a-q.a)
  const groups=[]
  for(const u of units){
    const g=groups.at(-1)
    if(!g||u.a-g.b>16) groups.push({a:u.a,b:u.b,words:[u]})
    else{
      g.words.push(u)
      g.a=min(g.a,u.a)
      g.b=max(g.b,u.b)
    }
  }
  for(const g of groups){
    g.words.sort((p,q)=>p.from-q.from||p.to-q.to||p.index-q.index)
    for(let i=1;i<g.words.length;i++) if(g.words[i].from<g.words[i-1].to) report.overlaps++
  }
  return groups
}

// Reserve room for short words between two longer neighbours. The forward
// and backward bounds preserve order even with overlapping Whisper stamps.
function predicted(group,report){
  const {a,b,words}=group
  const total=words.reduce((n,w)=>n+w.count,0),per=min(5,(b-a)/total)
  if(per<3) report.rushed.push({from:a/Hz,to:b/Hz})
  const parts=[]
  let start=a,left=total
  for(let i=0;i<words.length;i++){
    const w=words[i],next=words[i+1]
    left-=w.count
    const cut=next ? (w.b*(.25+w.prob)+next.a*(.25+next.prob))/(.5+w.prob+next.prob) : b
    const end=clip(cut,start+per*w.count,b-per*left)
    const ps=compileFace({words:[{text:w.text,from:start/Hz,to:end/Hz}]}).poses
    for(const [j,p] of ps.entries()){
      parts.push({shape:p.shape,from:p.from*Hz,to:p.to*Hz,word:w,first:j===0,last:j===ps.length-1})
    }
    start=end
  }
  return parts
}

// A short dynamic-programming search, in order, over possible boundaries.
// A seal belongs in the trough just before a rising vowel. High energy is
// preferred in the middle of vowels. The transcript remains a timing prior.
function fit(group,e,report){
  const parts=predicted(group,report)
  const {a,b}=group
  if(parts.length>b-a) return parts
  const shortest=min(4,floor((b-a)/parts.length))
  let row=[{t:a,cost:0}]
  for(let i=0;i<parts.length;i++){
    const p=parts[i],q=parts[i+1],span=p.to-p.from
    const from=a+(i+1)*shortest,to=b-(parts.length-i-1)*shortest
    const aroundSeal=p.shape==='MBP'||q?.shape==='MBP'
    const spread=aroundSeal?14:p.last?6:8
    const center=clip(round(p.to),from,to),radius=q?(aroundSeal?18:p.last?9:11):0
    const line=[]
    for(let t=max(from,center-radius);t<=min(to,center+radius);t++){
      const before=e[max(0,t-3)],after=e[min(e.length-1,t+3)],level=e[min(e.length-1,t)]
      let boundary=((t-p.to)/spread)**2*(.55+.45*p.word.prob)
      if(q){
        if(contact(p.shape)) boundary+=1.8*before-1.1*after
        else if(contact(q.shape)) boundary+=1.6*after-.65*before
        else boundary+=1.3*level-.45*(before+after)
      }
      let best
      for(const prev of row){
        const len=t-prev.t
        if(len<shortest) continue
        const mid=e[(prev.t+t)>>1]
        const inside=(mid+e[prev.t+floor(len*.25)]+e[t-ceil(len*.25)])/3
        const duration=.55*((len-span)/max(4,span*(aroundSeal ? .7 : .42)))**2
        const energy=contact(p.shape)?inside*(p.shape==='MBP'?2.8:1.05):-1.2*inside
        const cost=prev.cost+boundary+duration+energy
        if(!best||cost<best.cost) best={t,prev,cost}
      }
      if(best) line.push(best)
    }
    if(!line.length){
      report.rushed.push({from:a/Hz,to:b/Hz})
      return parts
    }
    row=line
  }
  let best=row[0]
  for(let i=parts.length-1;i>=0;i--){
    parts[i].to=best.t
    parts[i].from=best.prev.t
    best=best.prev
  }
  return parts
}

// Clip to audible phrases. Padding gives a plosive time to seal before the first
// vowel. Long rests stay neutral even when the transcript spans them.
function mouth(groups,env,report){
  const {windows,n}=env,poses=[]
  let cursor=0,maxMove=0
  for(const g of groups){
    for(const p of fit(g,env.e,report)){
      if(p.first){
        const move=abs(p.from/Hz-p.word.from)
        maxMove=max(maxMove,move)
        if(move>.16) report.shifted.push(p.word.index)
      }
      while(cursor<windows.length && windows[cursor].b+3<=p.from) cursor++
      for(let j=cursor;j<windows.length && windows[j].a-7<p.to;j++){
        const w=windows[j],a=max(round(p.from),w.a-(contact(p.shape)?7:3),0),b=min(round(p.to),w.b+3,n)
        if(b-a<3){if(b>a) report.subframe++;continue}
        poses.push({shape:p.shape,from:a/Hz,to:b/Hz})
      }
    }
  }
  report.maxStartShift=r3(maxMove)
  return poses
}

// Find strong, sustained stretches missed by the transcript. A slight EI opening
// (smallest open jaw on this rig) near a real phrase is only a fallback. Report
// the spans separately from transcript-driven poses, never invent a lyric.
function gaps(poses,{e,n},report){
  const covered=new Uint8Array(n)
  for(const p of poses) covered.fill(1,round(p.from*Hz),round(p.to*Hz))
  const extra=[]
  let voiced=0,matched=0
  for(let i=0;i<n;i++) if(e[i]>.22){voiced++; matched+=covered[i]}
  report.coverage=voiced?r3(matched/voiced):0
  for(let i=0;i<n;){
    if(covered[i] || e[i]<.3){i++;continue}
    const a=i
    let strong=0,peak=i,b=i
    while(i<n&&!covered[i]&&i-b<=5){
      if(e[i]>=.3){strong++;b=i+1}
      if(e[i]>e[peak]) peak=i
      i++
    }
    if(strong<12 || e[peak]<.45) continue
    const near=covered.subarray(max(0,a-85),min(n,b+85)).includes(1)
    const count=extra.length
    if(near){
      // A restrained pulse for each local stress rather than holding a vowel
      // throughout a long section with missing lyrics.
      for(let t=a;t<b;t+=24){
        let at=t
        for(let k=t+1;k<min(b,t+24);k++) if(e[k]>e[at]) at=k
        if(e[at]<.4||!covered.subarray(max(0,at-85),min(n,at+86)).includes(1)) continue
        const start=max(a,at-6,round((extra.at(-1)?.to??-1)*Hz)+6),end=min(b,at+8)
        if(end-start>=6) extra.push({shape:'EI',from:start/Hz,to:end/Hz})
      }
    }
    report.uncovered.push({from:a/Hz,to:b/Hz,peak:r3(e[peak]),fallback:extra.length>count})
  }
  return poses.concat(extra).sort((a,b)=>a.from-b.from)
}

// Keep the brows on phrase accents, with a much slower mouth-corner movement.
// Blink near a quiet beat when possible. Deterministic timing for random seeks.
function expressionKeys({e,n}){
  const prefix=new Float64Array(n+1)
  for(let i=0;i<n;i++) prefix[i+1]=prefix[i]+e[i]
  const mean=(i,r)=>{
    const a=clip(i-r,0,n),b=clip(i+r+1,0,n)
    return (prefix[b]-prefix[a])/max(1,b-a)
  }
  const blinks=[]
  for(let prev=0;prev+258<n;){
    const target=prev+round(407+81*Math.sin((blinks.length+1)*2.12))
    let best=Infinity,at=-1
    for(let i=prev+252;i<=min(n-22,target+130);i++){
      const cost=mean(i,11)*1.6+((target-i)/145)**2
      if(cost<best){best=cost;at=i}
    }
    if(at<0||at>n-22||at<target-125)break
    blinks.push(at)
    prev=at
  }
  const ticks=new Set([0,n])
  for(let i=16;i<n-8;i+=18)ticks.add(i)
  for(const t of blinks) for(const k of [-8,0,3,14])ticks.add(t+k)
  return [...ticks].sort((a,b)=>a-b).map(i=>{
    const blink=blinks.some(t=>i>=t&&i<=t+3)?1:0
    const close=blinks.find(t=>i>=t-8&&i<t)
    const open=blinks.find(t=>i>t+3&&i<=t+14)
    const level=mean(i,18),slow=mean(i,54),pulse=mean(i+4,7)-level
    const fade=min(1,i/22,(n-i)/22)
    const brow=clip(.75*pulse+.58*(level-slow)+.16*level,-.35,.55)
    const smile=clip(.21*slow+.055*Math.sin(i/110)*level,0,.24)
    return {t:i/Hz,blink:r3(close!==undefined?(i-close+8)/8:open!==undefined?(open+14-i)/11:blink),
      brow:r3(brow*fade),smile:r3(smile*fade)}
  })
}

export function alignVoice(words,signal){
  const report={warnings:[],lowConfidence:[],unusualDuration:[],skipped:[],shifted:[],rushed:[],
    joined:[],overlaps:0,subframe:0,uncovered:[]}
  const env=envelope(signal,report),groups=prepare(words,env,report)
  const poses=gaps(mouth(groups,env,report),env,report)
  report.words=words.length
  report.usedWords=groups.reduce((n,g)=>n+g.words.length,report.joined.length)
  report.windows=env.windows.length
  if(!report.windows) report.warnings.push('No sustained voice detected. Check the stem level and crop.')
  if(!report.usedWords) report.warnings.push('No usable timed words. Verify that words and signal share a clock.')
  if(report.lowConfidence.length) report.warnings.push('Check low-probability words before trusting their mouth shapes.')
  if(report.skipped.length) report.warnings.push('Some tokens lack visible sounds, usable times or voice activity.')
  if(report.shifted.length || report.rushed.length) report.warnings.push('Review large time corrections and fast passages.')
  if(report.uncovered.length) report.warnings.push('Strong vocal intervals lack words. EI fallback pulses are approximate.')
  return {poses,expressions:expressionKeys(env),report}
}
