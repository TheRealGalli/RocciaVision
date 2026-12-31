// Absolute video seconds. The score has already been cropped by planCue.
// At the channel tip the shader divides two float32 controls. Cover both
// that transit and the requested double-precision transit before heating.
const f=Math.fround
function ceil32(t){
  const v=new Float32Array([t])
  if(v[0]<t)new Uint32Array(v.buffer)[0]++
  return v[0]
}
export function strikeTransit({span,speed,branches,reach}){
  const delay=span/speed
  // Branch root < .87 and the longest fork adds .67+.39 runs.
  return {delay,maxDelay:branches>0?Math.max(delay,(.87*span+1.06*reach)/speed):delay}
}
export function strikeTimes(at,channel){
  const {span,speed,strikeDecay}=channel
  const {delay,maxDelay}=strikeTransit(channel)
  const launch=ceil32(at)
  const arrival=ceil32(launch+Math.max(delay,f(f(span)/f(speed))))
  return {launch,arrival,channelEnd:Math.max(arrival,launch+maxDelay)+strikeDecay}
}
export function thermalTail(arrival,rows,vapor){
  const coolBy=arrival+rows[0][3]*rows[1][1]+rows[1][2]+rows[1][3]+rows[2][0]
  return vapor>0?{coolBy,homeBy:coolBy+1.26}:{coolBy}
}
export function firstFrameAfter(time,fps){
  const frame=Math.floor(time*fps)+1
  // Both the sample time and the emitter timestamp are float32 on device.
  return f(frame/fps)<=f(time)?frame+1:frame
}

// Keep shot metadata out of the stored act. Change the compiled controls
// only after song offsets, section/beat boundaries and cues are known.
export function timeStrike(align,act,{cue,layers,from,to},fps,frames){
  if(align!=='launch'&&align!=='arrival')throw Error('use launch or arrival')
  if(!cue)throw Error('requires a shot cue')
  if(cue.source==='none'||!Number.isFinite(cue.time))
    throw Error('no matching musical event. Check music.start, cue.prefer and cue.window.')
  const arc=layers.filter(l=>l.B.name==='arc')
  const receivers=layers.filter(l=>l.B.name==='model'&&l.heatSource)
  if(arc.length!==1)throw Error('requires exactly one arc')
  if(receivers.length>1||receivers[0]?.given.heatSource.flame)
    throw Error('use at most one model with a radial heatSource')
  if(receivers[0]?.given.heatSource.from!==undefined)
    throw Error('remove the explicit heatSource.from for a timed contact')
  const channel=arc[0].set
  for(const [key,lo,hi] of [['span',100,4000],['speed',200,6000],['branches',0,24],
                            ['reach',0,1000],['strikeDecay',.06,10]]){
    const value=channel[key]
    if(!Number.isFinite(value)||value<lo||value>hi)
      throw Error('requires fixed '+key+' in '+lo+'..'+hi)
  }
  // An authored time and a score-driven time are mutually exclusive.
  if(channel.strikeAt!==-1)throw Error('remove the explicit strikeAt')
  const {delay,maxDelay}=strikeTransit(channel)
  const desired=cue.time-(align==='arrival'?delay:0)
  if(desired<from-1e-9)throw Error('launch precedes the shot. Use a later cue or increase speed.')
  const times=strikeTimes(Math.max(from,desired),channel)
  // Heat and channel light are zero exactly at the front. Require at
  // least one later output sample inside this shot and the video.
  const frame=firstFrameAfter(times.arrival,fps)
  if(frame>=frames||frame/fps>=to)
    throw Error('no frame after arrival in this shot. Use an earlier cue or increase speed.')
  const raw=Array.isArray(act.world)?act.world:[act]
  const layer=layers.indexOf(arc[0])
  raw[layer].set={...raw[layer].set,strikeAt:times.launch}
  const result={align,layer,source:cue.source,time:cue.time,snap:cue.snap,delay,maxDelay,...times}
  if(receivers.length){
    const receiver=receivers[0],index=layers.indexOf(receiver)
    const source={...receiver.given.heatSource,from:times.arrival}
    raw[index].set={...raw[index].set,heatSource:source}
    Object.assign(result,{receiver:index},thermalTail(times.arrival,receiver.heatSource,source.vapor))
  }
  return result
}

export function strikeWarnings(report,acts,i,fps,shutter=.6){
  const {launch,arrival,channelEnd,coolBy,homeBy}=report
  const {a1,to}=acts[i]
  const warnings=[]
  // The channel is dark at launch. If the first later exposure opens
  // after even the longest branch is out, all subsequent frames miss it.
  // Stage collapses a shutter crossing a hard cut to the frame instant.
  if(fps){
    const time=firstFrameAfter(launch,fps)/fps,open=Math.max(0,time-shutter/fps)
    const cut=acts.some((a,j)=>j&&a.a0===a.a1&&open<a.from-1e-6&&time>=a.from-1e-6)
    if(f(cut?time:open)>=channelEnd)
      warnings.push('channel light falls between exposures. Increase strikeDecay, fps or shutter.')
  }
  if(launch<a1||arrival>=(acts[i+1]?.a0??to))
    warnings.push('the moving front overlaps a shot transition')
  const tails=[]
  if(channelEnd>to)tails.push('channel light')
  if(coolBy>to)tails.push('cooling')
  if(homeBy>to)tails.push('vapor return')
  if(tails.length)warnings.push('shot may cut off '+tails.join(', ')+
    '. Allow through '+(Math.ceil(1000*Math.max(channelEnd,coolBy??0,homeBy??0))/1000)+' video seconds.')
  return warnings.map(message=>'Shot '+i+' strikeTiming: '+message)
}
