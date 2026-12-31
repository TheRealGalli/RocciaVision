import {peakFrameForTick} from './frame-peaks.js'

// The score and mix control groups have distinct names from event tracks.
const envelopes=['scorePulse','scoreDrive','scoreDrums','scoreBass','scoreMusic','scoreEffects','scoreVoice',
  'lowEnergy','midEnergy','highEnergy','attackFlux','stereoWidth']
const events=['scoreHit','hat','perc','bassNote','vox','riseEnd']
export const cueSources=Object.freeze(['kick','voice','impact','rise','snare','energy',...envelopes,...events])

// Warp act progress only. Audio samples, T, t, section boundaries and travel stay on score time.
export function planCue({from,to,fps,start=0,hits={},signals={},framePeaks=[],cue}) {
  if(!cue||typeof cue!=='object'||Array.isArray(cue))throw Error('cue must be an object')
  for(const key of Object.keys(cue))if(!['at','window','prefer','easing'].includes(key))throw Error('unknown cue field '+key)
  const {at=.72,window=1,prefer='auto',easing='smooth'}=cue
  if(easing!=='smooth'&&easing!=='c2')throw Error('cue.easing must be smooth or c2')
  if(![from,to,fps,start,at,window].every(Number.isFinite)||to<=from||fps<1||fps>120||at<=0||at>=1||window<0||window>30)
    throw Error('cue requires 0 < at < 1 and 0–30 seconds of search')
  if(prefer!=='auto'&&!cueSources.includes(prefer))throw Error('unknown cue signal')
  const duration=to-from,target=from+at*duration
  // With either easing, the largest slowing factor is 0.6/1.6.
  // Even the quintic has a positive minimum rate of 1-1.875*0.6/1.6.
  const radius=Math.min(window,.6*duration*Math.min(at,1-at))
  // The cue window is closed at both ends. Include exact decimal
  // hits such as 1.2 when 3 - 0.6*3 rounds to 1.2000000000000002.
  // Never expand past the act or change half-open frame ownership.
  const pad=4*Number.EPSILON*Math.max(1,Math.abs(from),Math.abs(to),Math.abs(start))
  const lo=target-radius-pad,hi=target+radius+pad
  let pick=null
  for(const source of prefer==='auto'?['kick','rise']:[prefer]){
    function offer(time,strength,frame=Math.round(time*fps)){
      if(!Number.isFinite(time)||!Number.isFinite(strength)||strength<=0||time<lo||time>hi)return
      const snap=frame/fps
      if(snap<=from||snap>=to||snap<lo||snap>hi)return
      if(!pick||strength>pick.strength||strength===pick.strength&&Math.abs(time-target)<Math.abs(pick.time-target))
        pick={source,time,strength,frame,snap}
    }
    const list=hits[source]??(source==='kick'?hits.low:source==='snare'?hits.mid:null)
    const peaks=framePeaks instanceof Set?framePeaks.has(source):framePeaks.includes(source)
    if(Array.isArray(list)&&!((peaks||envelopes.includes(source))&&!list.length&&signals[source])){
      for(const h of list)offer((Array.isArray(h)?h[0]:h)-start,Array.isArray(h)?h[1]??1:1)
    }else if(signals[source]){
      const {fps:rate,values:v}=signals[source]
      if(!Number.isFinite(rate)||rate<=0||!Array.isArray(v))throw Error('invalid cue signal '+source)
      // A peak represents one bin. An adjacent, louder bin can belong to
      // the next output frame. Do not suppress that first event or round
      // it into a frame that never receives it from the renderer.
      if(peaks){
        if(rate!==60)throw Error('cue: framePeaks requires a 60 Hz signal')
        const end=Math.min(v.length-1,Math.ceil((hi+start)*rate))
        for(let i=Math.max(0,Math.floor((lo+start)*rate));i<=end;i++){
          if(v[i]>0)offer(i/rate-start,v[i],peakFrameForTick(i,start,fps))
        }
        if(pick)break
        continue
      }
      const end=Math.min(v.length-2,Math.floor((hi+start)*rate))
      for(let i=Math.max(1,Math.ceil((lo+start)*rate));i<=end;i++)
        if(v[i]>v[i-1]&&v[i]>=v[i+1])offer(i/rate-start,v[i])
    }
    if(pick)break
  }
  const snap=pick?.snap??target
  function progress(T){
    if(T<=from)return 0
    if(T>=to)return 1
    const u=T<snap?(T-from)/(snap-from):(to-T)/(to-snap)
    if(easing==='c2'){
      const v=Math.min(u,1-u),w=v*v*v*(10+v*(6*v-15))
      return (T-from+(target-snap)*(u>.5?1-w:w))/duration
    }
    return (T-from+(target-snap)*u*u*(3-2*u))/duration
  }
  return {target,at,...(easing==='c2'?{easing}:{}),...(pick??{source:'none',time:null,snap:target,frame:null,strength:0}),progress}
}
