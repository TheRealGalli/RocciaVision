// Fixed screen registration for an illustrated performance. The authored camera
// and light return only while the material leaves the portrait for another shot.
export function registerPortrait(tables,transition,rest) {
  const cue=tables[transition]
  if(!cue || !(cue.fps>0) || !cue.values.length || cue.values.some(v=>!Number.isFinite(v)||v<0||v>1))
    throw Error('Expected a transition in [0,1]')
  const result={...tables}
  for(const [key,value] of Object.entries(rest)){
    const signal=tables[key]
    if(!Number.isFinite(value)||signal?.fps!==cue.fps||signal.values.length!==cue.values.length)
      throw Error('Mismatched portrait track '+key)
    const values=signal.values.map((v,i)=>{
      if(!Number.isFinite(v))throw Error('Non-finite '+key+' at '+i)
      return value+cue.values[i]*(v-value)
    })
    result[key]={...signal,values}
  }
  return result
}
const ramp=x=>.5-.5*Math.cos(Math.PI*Math.min(1,Math.max(0,x)))
export function directEyes({fps,count,blinks=[],looks=[]}){
  if(!(fps>0 && Number.isInteger(count) && count>0) || !blinks.every(Number.isFinite) ||
     !looks.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&p[0]<p[1]))
    throw Error('Expected blink instants and gaze cues [start, end, displacement]')
  const make=fn=>({fps,values:Array.from({length:count},(_,i)=>fn(i/fps))})
  return {
    blink:make(t=>blinks.reduce((v,r)=>Math.max(v,ramp((t-r+.078)/.078)*ramp((r+.114-t)/.114)),0)),
    look:make(t=>looks.reduce((v,[a,b,x])=>v+x*ramp((t-a)/.1)*ramp((b-t)/.14),0))
  }
}
