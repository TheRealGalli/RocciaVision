// Vision score transport, independent of rendering, codecs and the audio device.
// Supply music.timing as an object, as read by Vision from the timing JSON.
// sample(t) uses elapsed simulation seconds. follow(songTime) uses seconds in
// the original media. Stop both clocks on pause. Seek silently after a cut.
// The caller may reuse a dedicated output object with sample(t, out).
import {goodName} from '../formula.js'

const EPS = 1e-9 // only for numerical noise at grid boundaries, in seconds
const fallback = ['bass','harmony','effects']
const keys = ['kick','snare','hat','bass','harmony','effects','voice','energy','rise','impact']

function number(value, field, min=-864000, max=864000) {
  if (!Number.isFinite(value) || value < min || value > max) throw RangeError('rhythm: '+field)
  return value
}
function object(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw TypeError('rhythm: '+field)
  return value
}

// First index after t. Search time stays bounded on seeks or dropped frames.
function upper(times,t) {
  let lo=0, hi=times.length
  while (lo<hi) {
    const mid=(lo+hi)>>>1
    if (times[mid]<=t) lo=mid+1
    else hi=mid
  }
  return lo
}

function channel(list,start,name) {
  if (!Array.isArray(list)) throw TypeError('rhythm: timing.hits.'+name)
  const times=new Float64Array(list.length), strengths=new Float64Array(list.length)
  let n=0, sorted=true
  for (const hit of list) {
    const pair=Array.isArray(hit)
    const t=number(pair?hit[0]:hit,name)-start
    const a=number(pair?hit[1]??1:1,name)
    if (a<=0 || t<=-2) continue
    if (n && t<times[n-1]) sorted=false
    times[n]=t
    strengths[n++]=a
  }
  if (sorted) return {times:times.subarray(0,n),strengths:strengths.subarray(0,n)}
  const order=Uint32Array.from({length:n},(_,i)=>i).sort((a,b)=>times[a]-times[b])
  return {times:Float64Array.from(order,i=>times[i]),strengths:Float64Array.from(order,i=>strengths[i])}
}

function curve(table,time) {
  const {fps,values}=table
  const x=Math.min(values.length-1, time*fps), i=Math.floor(x)
  return values[i]+((values[i+1]??values[i])-values[i])*(x-i)
}

// Causal tails and the compact 100 ms kickMotion response from core/stage.
// The game never fires in advance of a hit. The visual stage allows 0.1 ms.
function envelope(track,name,t,end,signals,inertia) {
  const decay=name==='kick'?.16:name==='hat'?.07:.14
  let value=0, rest=1
  for (let i=end-1;i>=0;i--) {
    const age=Math.max(0,t-track.times[i])
    if (age>=7*decay) break
    const strength=track.strengths[i]
    value=Math.max(value,strength*Math.exp(-age/decay))
    if (inertia && age<.4) {
      const u=age/.4
      rest*=1-Math.min(1,strength*(u/.25)**2*((1-u)/.75)**6)
    }
  }
  signals[name]=value
  if (inertia) signals.kickMotion=1-rest
}

export function createRhythm(music={}) {
  object(music,'music')
  const timing=object(music.timing??{},'resolve music.timing to an object before playback')
  const start=number(music.start??0,'start',0,36000)
  const bpm=number(music.bpm??timing.bpm??120,'bpm',30,300)
  const per=number(music.beatsPerBar??timing.beatsPerBar??4,'beatsPerBar',1,12)
  const offset=number(music.offset??timing.offset??0,'offset')-start, period=60/bpm
  const tracks=Object.create(null), tables=Object.create(null)
  const hits=Object.entries(object(timing.hits??{},'timing.hits'))
  const curves=Object.entries(object(timing.signals??{},'timing.signals'))
  if (hits.length+curves.length>256) throw RangeError('rhythm: too many channels')
  let events=0, samples=0
  for (const [k,v] of hits) {
    goodName(k,'timing.hits')
    if ((events+=v?.length??0)>1000000) throw RangeError('rhythm: too many hits')
    tracks[k]=channel(v,start,k)
  }
  for (const [k,alias] of [['kick','low'],['snare','mid'],['hat','high']]) {
    if (!tracks[k] && tracks[alias]) tracks[k]=tracks[alias]
  }
  for (const [k,table] of curves) {
    goodName(k,'timing.signals')
    const {fps,values}=object(table,k)
    number(fps,k,.1,1000)
    if (!Array.isArray(values) || !values.length || (samples+=values.length)>3000000)
      throw RangeError('rhythm: invalid sample count for '+k)
    const copy=new Float64Array(values.length)
    for (let i=0;i<values.length;i++) copy[i]=number(values[i],k)
    tables[k]={fps,values:copy}
  }
  const spans=timing.sections??[]
  if (!Array.isArray(spans) || spans.length>4096) throw RangeError('rhythm: sections')
  const sections=spans.map(s=>{
    const {name,from,to}=object(s,'section')
    if (typeof name!=='string' || number(to,'to')<number(from,'from')) throw Error('rhythm: section')
    return {name,from:from-start,to:to-start}
  })
  const hitNames=Object.keys(tracks)
  const tableNames=Object.keys(tables).filter(k=>!tracks[k])
  const inertia=!tracks.kickMotion && !tables.kickMotion
  const grid=t=>Math.floor((t+EPS-offset)/period)
  let cursor=0, fresh=true, paused=false

  // First call includes zero. Later calls count (cursor,t] exactly once.
  // A backward sample is a silent seek. Deliberate loops should seek(0,true)
  // to arm the downbeat again. Events and continuous levels are distinct.
  function sample(t,out={}) {
    number(t,'elapsed time',0)
    if (paused) t=cursor
    const from=fresh ? cursor-2*EPS : cursor
    const forward=!paused && t>from
    const beat=(t-offset)/period
    out.t=t
    out.beat=beat
    out.bar=beat/per
    out.beats=forward?grid(t)-grid(from):0
    out.section=null
    for (const section of sections) {
      if (t+EPS>=section.from && t+EPS<section.to) { out.section=section.name; break }
    }
    const counts=out.hits??={}, signals=out.signals??={}
    for (const k of keys) signals[k]=0
    counts.kick=counts.snare=counts.hat=0
    for (const k of tableNames) signals[k]=curve(tables[k],t+start)
    for (const k of hitNames) {
      const tr=tracks[k], end=upper(tr.times,t+EPS)
      counts[k]=forward?end-upper(tr.times,from+EPS):0
      envelope(tr,k,t,end,signals,inertia && k==='kick')
    }
    if (tables.energy) for (const k of fallback) {
      if (!tracks[k] && !tables[k]) signals[k]=signals.energy
    }
    if (!paused) {cursor=t; fresh=false}
    return out
  }

  function seek(t,include=false) {
    number(t,'seek',0)
    cursor=t
    fresh=include
  }
  function follow(songTime,out) {
    const t=number(songTime,'song time',0)-start
    if (t<0) {
      // Playback before the requested clip is ready must not consume beat 0.
      if (!paused) seek(0,true)
      const wasPaused=paused
      paused=true
      try { return sample(0,out) } finally { paused=wasPaused }
    }
    // A media clock can briefly regress. Explicit seek bypasses this guard.
    return sample(t<cursor && cursor-t<=.02 ? cursor : t,out)
  }

  // Plan one attack when the AI commits. Keep that plan until it fires or
  // is cancelled. Lead is minimum warning time. Select the first eligible
  // score event in the window, or the next beat subdivision in silence.
  function attack(t,{lead=.2,channel='kick',window=.5,division=1}={}) {
    number(t,'attack time',0)
    number(lead,'lead',0,60)
    number(window,'window',0,60)
    if (!Number.isInteger(division) || division<1 || division>64) throw RangeError('rhythm: division')
    const earliest=t+lead
    const tr=tracks[goodName(channel,'attack channel')]
    if (tr) {
      const i=upper(tr.times,earliest-EPS)
      const hit=tr.times[i]
      if (hit<=earliest+window+EPS) {
        const at=Math.max(hit,earliest)
        return {at,warn:Math.max(t,at-lead),source:channel,strength:tr.strengths[i]}
      }
    }
    const interval=period/division
    const at=Math.max(earliest,offset+Math.ceil((earliest-EPS-offset)/interval)*interval)
    return {at,warn:Math.max(t,at-lead),source:'grid',strength:1}
  }

  return {sample,seek,follow,attack,bpm,beatsPerBar:per,start,offset,
    pause(){paused=true},resume(){paused=false},
    get paused(){return paused},get time(){return cursor}}
}
