import {firstFrameAfter,thermalTail} from './strike-timing.js'

const explicitStrike=layers=>layers.some(b=>b.B.name==='arc'&&b.set.strikeAt!==-1)

// Upper bound at the centre, before attenuation and propagation. Match
// rv_heat_integral in phase-change.js. No geometry or wet area is assumed.
function peakDose(layer,seconds){
  const [,[,,rise,hold],[cool]]=layer.heatSource
  const area=x=>{
    const v=Math.min(x,1-x)
    return v**4*(2.5+v*(v-3))+Math.max(0,x-.5)
  }
  const up=Math.min(1,Math.max(0,seconds/rise))
  const steady=Math.min(hold,Math.max(0,seconds-rise))
  const down=Math.min(1,Math.max(0,(seconds-rise-hold)/cool))
  return layer.set.heat*(rise*area(up)+steady+cool*(down-area(down)))
}

// Resolve once after beat/section boundaries and score cropping. The stored
// act only contains absolute seconds, so replay and seek need no new clock.
export function timeSources(align,act,{cue,layers,from,to},fps,frames){
  if(align!=='shot'&&align!=='cue')throw Error('use shot or cue')
  const musical=align==='cue'
  if(musical&&!cue)throw Error('requires a shot cue')
  if(musical&&(cue.source==='none'||!Number.isFinite(cue.time)))
    throw Error('no matching musical event. Check music.start, cue.prefer and cue.window.')
  const time=musical?cue.time:from
  const raw=Array.isArray(act.world)?act.world:[act]
  const emitters=[]
  for(const [layer,l] of layers.entries()){
    if(l.B.name!=='model')continue
    for(const kind of ['heatSource','wetSource']){
      const spec=l.given[kind]
      if(!spec||spec.flame)continue
      if(kind==='heatSource'&&explicitStrike(layers))
        throw Error('cannot move heat without the explicit strikeAt. Use arcAnchors.strike.cue for a timed contact.')
      const delay=spec.from??0,at=time+delay
      if(at < -3600||at>86400)throw Error(kind+' resolved from must be in -3600..86400 seconds')
      const frame=Math.max(0,firstFrameAfter(at,fps))
      if(frame>=frames||frame/fps>=to)
        throw Error('no frame after '+kind+' launch in this shot. Reduce its from offset or use an earlier cue.')
      const tail=kind==='heatSource'?thermalTail(at,l.heatSource,spec.vapor):{stop:at+l.wetSource[2][1]}
      emitters.push({layer,kind,delay,from:at,...tail})
      raw[layer].set={...raw[layer].set,[kind]:{...spec,from:at}}
    }
  }
  if(!emitters.length)throw Error('requires a radial heatSource or a wetSource on a model')
  return {align,time,...(musical?{source:cue.source,snap:cue.snap}:{}),emitters}
}

export function sourceWarnings(acts,reports){
  const messages=[]
  for(const {i,a0,to,layers} of acts){
    const timed=reports[i]
    for(const [layer,l] of layers.entries()){
      if(!Array.isArray(l.heatSource))continue
      const spec=l.given.heatSource,at=l.heatSource[1][0]
      const {coolBy,homeBy}=thermalTail(at,l.heatSource,spec.vapor)
      const end=homeBy??coolBy
      // An earlier change of state can be intentional and remains valid.
      // Warn about the missing action, never reset an authored absolute time.
      if(end<a0-1e-5){
        const note=explicitStrike(layers)?'Set arcAnchors.strike.at in video seconds or choose strike.cue.':
          timed?'Check the heatSource.from offset.':
          'For a fresh launch set sourceTiming to shot. Omit it to preserve the earlier state.'
        messages.push('Shot '+i+' layer '+layer+': the heat front has ended before entry. '+note)
      }else if(timed&&homeBy&&!(l.set.wet>0)){
        messages.push('Shot '+i+' layer '+layer+' sourceTiming: vapor needs initial water. Increase wet.')
      }else if(timed&&homeBy&&peakDose(l,(acts[i+1]?.a1??to)-at)<.47-1e-4){
        messages.push('Shot '+i+' layer '+layer+' sourceTiming: insufficient heat dose for vapor before exit. Start earlier or increase heat or hold.')
      }else if(timed&&end>to+1e-5){
        messages.push('Shot '+i+' layer '+layer+' sourceTiming: the shot may cut off '+
          (homeBy?'vapor return':'cooling')+'. Allow through '+Math.ceil(end*1000)/1000+' video seconds.')
      }
    }
  }
  return messages
}
