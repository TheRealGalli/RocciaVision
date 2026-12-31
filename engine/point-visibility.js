// Sparse, deterministic reference from the unencoded RGBA frames. No images in the report.
// Track one faint and one strong local extremum per tile and polarity. A 3x3 search
// absorbs subpixel shifts from scaling. These are visible marks, not particle IDs.
const cols=9,rows=16,slots=cols*rows*4
const ratio=(a,b)=>b?Math.round(a/b*10000)/10000:null
const seconds=n=>Math.round(n*1000/30)/1000

// Require contrast on both axes to reject long straight edges.
function peak(y,i,w,r,sign){
  const center=y[i],dy=r*w
  return Math.min(sign*(center-(y[i-r]+y[i+r])*.5),sign*(center-(y[i-dy]+y[i+dy])*.5))
}

export function reference(w,h){
  const r=Math.max(2,Math.round(w/270)),depth=2*r+1
  const lines=Array.from({length:depth},()=>new Uint8Array(w))
  const probes=new Int32Array(slots),priorities=new Uint32Array(slots)
  return (rgba,sink)=>{
    if(rgba.byteLength!==4*w*h)throw Error('Unexpected RGBA frame size')
    probes.fill(0);priorities.fill(0)
    // Only the center row and its neighbours are needed at any given time.
    for(let b=-r,k=0;b<h-r;b++){
      const bottom=lines[(b+r)%depth]
      for(let x=0;x<w;x++,k+=4)bottom[x]=(54*rgba[k]+183*rgba[k+1]+19*rgba[k+2]+128)>>8
      if(b<r)continue
      const top=lines[(b-r)%depth],prev=lines[(b-1)%depth],line=lines[b%depth],next=lines[(b+1)%depth]
      const row=Math.floor(b*rows/h)*cols
      for(let x=r,i=b*w+x;x<w-r;x++,i++){
        const c=line[x],left=line[x-1],right=line[x+1]
        const s=c>left&&c>=right?1:c<left&&c<=right?-1:0
        if(!s||s*(c-prev[x])<=0||s*(c-next[x])<0)continue
        const delta=Math.floor(Math.min(s*(c-(line[x-r]+line[x+r])*.5),s*(c-(top[x]+bottom[x])*.5)))
        if(delta<20)continue
        const slot=(row+Math.floor(x*cols/w))*4+(s<0?2:0)+(delta<65?1:0)
        // Spatial hash instead of selecting only the brightest points.
        const score=(Math.imul(i^(i>>>12),0x9e3779b1)>>>0)||1
        if(score<=priorities[slot])continue
        priorities[slot]=score
        // Pack normalized center (11 bits/axis), polarity and contrast in 32 bits.
        const u=Math.floor((x+.5)*2048/w),v=Math.floor((b+.5)*2048/h)
        probes[slot]=s*((v<<19)|(u<<8)|delta)
      }
    }
    let n=0
    for(let i=0;i<slots;i++)if(probes[i])probes[n++]=probes[i]
    // A synchronous sink copies directly into its own page before the next sample.
    if(sink){sink.push(probes.subarray(0,n));return}
    return probes.slice(0,n)
  }
}

// A small affected region can disappear into a good global average. Require
// six distinct, majority-affected tiles within the same 3 by 3 neighbourhood.
function concentrated(counts,damage){
  for(let y=0;y<=rows-3;y++)for(let x=0;x<=cols-3;x++){
    let hit=0
    for(let b=y;b<y+3;b++)for(let i=b*cols+x;i<b*cols+x+3;i++){
      if(damage[i]*2>counts[i]&&++hit===6)return true
    }
  }
  return false
}

export function visibility(w=720,h=1280){
  const r=Math.max(2,Math.round(w/270))
  let total=0,lost=0,faded=0,frames=0,measured=0,weakFrames=0,worst=null,run
  const counts=new Uint16Array(rows*cols),damage=new Uint16Array(rows*cols)
  let matched=0,retained=0,localizedFrames=0
  const windows=[]
  let intervals=0
  function endRun(){
    if(!run)return
    intervals++
    windows.push(run)
    windows.sort((a,b)=>b.peak-a.peak||b.last-b.first-a.last+a.first||a.first-b.first)
    if(windows.length>8)windows.pop()
    run=null
  }
  function add(probes,luma){
    if(luma.length!==w*h)throw Error('Unexpected luma frame size')
    const n=frames++,count=probes.length
    if(!count){endRun();return}
    const used=new Set()
    counts.fill(0);damage.fill(0)
    let missing=0,dim=0,example,faint
    for(const encoded of probes){
      const p=Math.abs(encoded),s=Math.sign(encoded),contrast=p&255
      const x=Math.min(w-r-2,Math.max(r+1,Math.floor((((p>>8)&2047)+.5)*w/2048)))
      const y=Math.min(h-r-2,Math.max(r+1,Math.floor(((p>>19)+.5)*h/2048)))
      const tile=Math.floor(y*rows/h)*cols+Math.floor(x*cols/w)
      counts[tile]++
      // Two close marks can become one after rescaling. Count a peak only once.
      let best=0,index
      for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
        const k=j*w+i,c=luma[k]
        if(used.has(k)||s*(c-luma[k-1])<=0||s*(c-luma[k+1])<0||
          s*(c-luma[k-w])<=0||s*(c-luma[k+w])<0)continue
        const score=peak(luma,k,w,r,s)
        if(score>best){best=score;index=k}
      }
      if(best<Math.max(8,contrast*.15)){missing++;damage[tile]++;example??=[x,y]}
      else{
        used.add(index)
        // Diagnostic only. Do not normalize the measured signal, which would
        // hide genuine attenuation. Sharpening elsewhere cannot offset a loss.
        retained+=Math.min(contrast,Math.floor(best))
        matched+=contrast
        if(best<Math.max(12,contrast*.35)){dim++;damage[tile]++;faint??=[x,y]}
      }
    }
    total+=count;lost+=missing;faded+=dim;measured++
    const local=missing+dim>=6&&concentrated(counts,damage)
    if(local)localizedFrames++
    const risk=(missing+.5*dim)/count
    if(!worst||risk>worst.risk)worst={frame:n,at:seconds(n),probes:count,lost:missing,faded:dim,risk,example:example??faint}
    if(missing/count>.05||risk>.15||local){
      weakFrames++
      if(!run)run={first:n,from:seconds(n),peak:0}
      run.last=n;run.to=seconds(n+1);run.peak=Math.max(run.peak,ratio(missing+.5*dim,count))
    }else endRun()
  }
  function finish(){
    endRun()
    const reasons=reviewReasons({probes:total,measured,frames,weakFrames,lost,faded})
    return {status:reasons.length?'review':'pass',reasons,frames,measured,probes:total,lost,faded,
      lostFraction:ratio(lost,total),fadedFraction:ratio(faded,total),weakFrames,localizedFrames,matchedContrastRatio:ratio(retained,matched),
      worst:worst&&{...worst,risk:ratio(worst.risk,1)},intervals,ranges:windows.slice(),
      simulation:{size:[w,h],fps:30,codec:'H.264',targetKbps:2500,reference:'RGBA before encoding'},
      ...(reasons.length?{advice:reasons.includes('point-loss')?
        'Verifica i punti più fini. Aumenta diametro o contrasto nelle zone critiche e ripeti l’esportazione.':
        'Troppo pochi punti isolati per una misura affidabile. Verifica i dettagli a vista.'}:{})}
  }
  return {add,finish}
}

export function reviewReasons({probes,measured,frames,weakFrames,lost,faded}){
  const reasons=[]
  if(probes<24||measured<frames*.2)reasons.push('insufficient-detail')
  if(weakFrames||lost>probes*.02||faded>probes*.12)reasons.push('point-loss')
  return reasons
}
