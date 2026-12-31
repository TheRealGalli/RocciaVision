// Feed a GPU music channel once per 60 Hz tick, in increasing order.
// The previous tick is intentionally used: musica() interpolates between
// the current and next value, so an input never affects earlier times.
// Read the resulting soundtrack in any order. Rebuild only for new audio.
function movementChannel(){
  const alpha=.55
  let last=-1,held=0,a=0,b=0,c=0,d=0
  function step(x){
    a+=alpha*(x-a)
    b+=alpha*(a-b)
    c+=alpha*(b-c)
    d+=alpha*(c-d)
  }
  return (tick,raw)=>{
    if(!Number.isSafeInteger(tick)||tick<0||!Number.isFinite(raw))
      throw Error('music.worldMotion: expected a nonnegative tick and a finite sample')
    // A repeat may replace the held input, but must not advance the filter.
    // A backward transport starts a fresh stream. Missing ticks are silent.
    if(tick!==last){
      if(last>=0&&tick>last&&tick-last<=256){
        step(held)
        for(let j=last+1;j<tick;j++)step(0)
      }else a=b=c=d=0
      last=tick
    }
    held=Math.max(0,Math.min(1,raw))
    return d
  }
}

// Pass worldTrackNames from world-tracks.js to share the engine's ordering.
// Only the world history is filtered. Events, named controls and cues stay
// independent. One instance for offline preparation, one for live input.
export function worldMotion(input,names=['kick','bass','harmony','effects','snare']){
  if(input===undefined)return null
  if(!Array.isArray(input)||input.length>names.length)
    throw Error('music.worldMotion expects a list of world track names')
  if(!input.length)return null
  const filters=Array(names.length).fill(null)
  for(const name of input){
    const k=names.indexOf(name)
    if(k<0||filters[k])throw Error('music.worldMotion: expected distinct world track names')
    filters[k]=movementChannel()
  }
  return filters
}
