// The render receipt retains only the first four indices of each event.
// Never synthesize missing event locations from a count or a rate.
function requireValue(ok,key) {
  if (!ok) throw new RangeError('continuity: review.'+key+' non valido')
}
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max

// Receipts may include optional measurements (regions, endpoints, etc.).
// Copy only JSON data, rejecting getters before reading any value.
function receiptData(input) {
  let remaining=8192
  function visit(x,depth) {
    requireValue(--remaining>=0&&depth<=10,'dimensioni')
    if (x===null||typeof x==='boolean'||typeof x==='string'||Number.isFinite(x)) return x
    const list=Array.isArray(x)
    requireValue(x&&typeof x==='object'&&(list ? Object.getPrototypeOf(x)===Array.prototype :
      [Object.prototype,null].includes(Object.getPrototypeOf(x))),'dati')
    const keys=Reflect.ownKeys(x), out=list?[]:Object.create(null)
    requireValue(keys.length<=8192 && (!list||keys.length===x.length+1),'dimensioni')
    for(const key of keys) {
      if(list&&key==='length') continue
      const d=Object.getOwnPropertyDescriptor(x,key)
      requireValue(typeof key==='string'&&d.enumerable&&Object.hasOwn(d,'value')&&
        (!list||key===String(out.length)),'dati')
      out[key]=visit(d.value,depth+1)
    }
    return out
  }
  return visit(input,0)
}

export function readReview(input) {
  const r=receiptData(input)
  requireValue(r&&!Array.isArray(r)&&typeof r==='object','dati')
  const {frames,fps,duplicates,freezes,gridSeams,pixelSeams,endpoints}=r
  requireValue(integer(frames,1,18000),'frames')
  requireValue(Number.isFinite(fps)&&fps>=1&&fps<=60,'fps')
  requireValue(r.sampling?.frameStep===1,'sampling.frameStep')
  requireValue(integer(duplicates,0,frames-1),'duplicates')
  requireValue(r.static===(frames===1?null:duplicates===frames-1),'static')
  function events(e,key,min=0,max=frames-1) {
    requireValue(integer(e?.count,0,Math.max(0,max-min+1))&&Array.isArray(e.first)&&
      e.first.length===Math.min(e.count,4),key)
    let prev=min-1
    for(const [i,index] of e.first.entries()) {
      requireValue(integer(index,prev+1,max-(e.count-i-1)),key+'.first')
      prev=index
    }
    return {count:e.count,first:e.first}
  }
  const cuts=events(r.cuts,'cuts',1), exposure=events(r.exposureJumps,'exposureJumps',1)
  const flashes=events(r.flashes,'flashes',1,frames-2)
  const holds=events(freezes,'freezes',0,frames-2)
  const minHold=Math.max(2,Math.ceil(fps*0.5-1e-10))
  requireValue(holds.count===0 ? freezes.longestFrames===0 :
    integer(freezes.longestFrames,minHold,frames)&&
    duplicates>=freezes.longestFrames-1+(holds.count-1)*(minHold-1),'freezes.longestFrames')
  requireValue(cuts.count+exposure.count+2*flashes.count+duplicates<frames,'conteggi')
  const starts=[...cuts.first,...exposure.first,...flashes.first]
  requireValue(new Set(starts).size===starts.length,'indici')
  const grid=events(gridSeams,'gridSeams')
  requireValue(typeof gridSeams.measurable==='boolean'&&(gridSeams.measurable||!grid.count),'gridSeams.measurable')
  let pixels=null
  if (pixelSeams!==undefined) {
    pixels=events(pixelSeams,'pixelSeams')
    const only=events(pixelSeams.gridOnly,'pixelSeams.gridOnly')
    requireValue(typeof pixelSeams.measurable==='boolean'&&(pixelSeams.measurable||!pixels.count)&&
      only.count<=grid.count&&grid.count-only.count<=pixels.count&&only.count+pixels.count<=frames&&
      only.first.every(i=>!pixels.first.includes(i)&&(grid.first.includes(i)||i>grid.first[3]&&grid.count>4)),
      'pixelSeams.gridOnly')
    Object.assign(pixels,{only,measurable:pixelSeams.measurable})
  }
  let whitePeak=null
  if(endpoints!==undefined) {
    requireValue(endpoints?.frames===frames&&integer(endpoints.pixelsPerFrame,1,4096**2)&&
      endpoints.pixelsPerFrame===r.sampling.source?.[0]*r.sampling.source?.[1],'endpoints')
    const peak=endpoints.whitePixels
    if(peak!==null) {
      requireValue(integer(peak?.frame,0,frames-1)&&integer(peak.count,1,endpoints.pixelsPerFrame)&&
        Number.isFinite(peak.fraction)&&Math.abs(peak.count/endpoints.pixelsPerFrame-peak.fraction)<1e-10,
        'endpoints.whitePixels')
      if(peak.fraction>=0.1) whitePeak={frame:peak.frame,count:peak.count,fraction:peak.fraction}
    }
  }
  return {frames,fps,duplicates,static:r.static,cuts,exposure,flashes,holds,whitePeak,
    longest:freezes.longestFrames,grid,pixels}
}

const events=indices=>({count:indices.length,first:indices})
export function sampleEvidence(r) {
  return {frames:r.count,fps:r.fps,duplicates:r.duplicates,static:r.static,
    cuts:events(r.cuts.map(e=>e.index)),exposure:events(r.exposureJumps.map(e=>e.index)),
    flashes:events(r.flashes.map(e=>e.start)),holds:events(r.freezes.map(e=>e.start)),
    longest:Math.max(0,...r.freezes.map(e=>e.endExclusive-e.start)),grid:events(r.blocking.indices)}
}

// Work in uninterrupted stretches of activity. A static pose, a cut or
// a flash cannot supply the neighbours needed to corroborate a hiccup.
function cadence(pairs,declared,fps) {
  const runs=[]
  const active=p=>p&&!declared.has(p.index)&&(p.kind==='translation'||
    (p.kind==='other'&&Math.max(p.structure,p.chroma)>=0.015))
  function spike(a,b,c) {
    if(!a||!b||!c||a.ambiguous||b.ambiguous||c.ambiguous) return false
    return a.dx===c.dx&&a.dy===c.dy&&a.dx*b.dy===a.dy*b.dx&&
      a.dx*b.dx+a.dy*b.dy>=2*(a.dx*a.dx+a.dy*a.dy)
  }
  let kind,indices=[],period=0
  function close() {
    if(indices.length>=3) runs.push({kind,indices,periodFrames:period})
    indices=[]
    period=0
  }
  for(let i=0;i<pairs.length;i++) {
    const p=pairs[i],a=pairs[i-1],c=pairs[i+1]
    const hold=p.kind==='duplicate'&&!declared.has(p.index)
    if ((!hold&&!active(p))||!active(a)||!active(c)) {
      if(!active(p)) close()
      continue
    }
    if(!hold&&!spike(a.shift,p.shift,c.shift)) continue
    const next=hold?'singleRepeat':'translationSpike'
    const gap=p.index-indices.at(-1)
    if(next!==kind||gap<4||gap>fps) close()
    else if(period&&Math.abs(gap-period)>1) {
      // A stray first event must not hide a later regular sequence.
      const anchor=indices.length===2?indices[1]:null
      close()
      if(anchor!==null) indices.push(anchor)
    }
    kind=next
    if(indices.length===1) period=p.index-indices[0]
    indices.push(p.index)
  }
  close()
  return runs
}

export function quality(data,intentionalCuts,pairs) {
  const {frames,fps,cuts,exposure,flashes,holds,grid,pixels,duplicates}=data
  const declared=new Set(intentionalCuts)
  const remaining=e=>e.first.filter(i=>!declared.has(i))
  const candidates=remaining(cuts)
  const matched=cuts.first.filter(i=>declared.has(i))
  const recommendations=[]
  function add(code,priority,e,action,evidence={}) {
    if(!e.count) return
    const first=e.first.slice(0,4)
    recommendations.push({code,priority,count:e.count,first,seconds:first.map(i=>i/fps),action,evidence})
  }
  const runs=pairs?cadence(pairs,declared,fps):null
  for(const run of runs||[]) {
    const repeat=run.kind==='singleRepeat'
    add('repeatedStutter','high',events(run.indices),repeat?
      'Confronta le pose prima e dopo ciascuna ripetizione. Verifica la cadenza della sorgente e i tempi di esportazione.':
      'Confronta gli spostamenti con la curva di camera e gli accenti previsti alla stessa cadenza.',
      {kind:run.kind,periodFrames:run.periodFrames,periodSeconds:run.periodFrames/fps,last:run.indices.at(-1)})
  }
  if(!data.static) add('freeze','check',holds,
    'Confronta le pose ferme con le soste previste e controlla la ripresa del movimento.',
    {longestFrames:data.longest,longestSeconds:data.longest/fps})
  if(!pairs&&!data.static&&!holds.count&&duplicates>=3)
    add('inspectCadence','check',{count:duplicates,first:[]},
      'Acquisisci campioni consecutivi della stessa inquadratura e controlla se i duplicati interrompono il movimento.',
      {unit:'duplicatePairs',locationsAvailable:false})
  add('candidateCut','check',events(candidates),
    'Confronta il raccordo con il piano di montaggio e guarda le due pose ai lati del taglio.')
  const jumps=remaining(exposure)
  add('exposureJump','check',events(jumps),
    'Confronta luce e trattamento fotografico nelle immagini adiacenti alla stessa inquadratura.')
  add('flash','check',flashes,
    'Riproduci il tratto a velocità ridotta e verifica che il ritorno di luce coincida con la regia.')
  if(data.whitePeak) add('whitePeak','info',events([data.whitePeak.frame]),
    'Esamina la posa al picco di bianco puro. Confronta le alte luci con il sorgente e verifica se il fondo chiaro è previsto.',
    {whitePixels:data.whitePeak.count,fraction:data.whitePeak.fraction})
  if(pixels) add('pixelSeams','check',pixels,
    'Esamina i bordi sul render a scala 1:1 e sul film decodificato alla stessa posa.',
    {alsoOnGrid:grid.count-pixels.only.count})
  add('gridSeams','info',pixels?pixels.only:grid,
    'Ripeti il confronto alla risoluzione originale per distinguere linee grafiche e bordi di campionamento.',
    {pixelCheck:pixels?.measurable?'notConfirmed':'unavailable'})
  const unlocatedCuts=cuts.count-cuts.first.length, unlocatedExposure=exposure.count-exposure.first.length
  if(unlocatedCuts+unlocatedExposure) add('inspectRemaining','info',
    {count:unlocatedCuts+unlocatedExposure,first:[]},
    'Esamina finestre consecutive del film prima di classificare gli eventi senza indice.',
    {unlocatedCuts,unlocatedExposure})
  const limits=pairs?['sampled-frames']:['before-codec','no-duplicate-indices','first-four-indices']
  return {source:pairs?'samples':'review',frames,fps,automaticChanges:false,limits,
    cuts:{declared:intentionalCuts,matched,candidates,unlocated:unlocatedCuts},
    cadence:{evaluated:!!pairs,runs},recommendations}
}
