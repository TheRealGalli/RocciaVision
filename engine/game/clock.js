// One clock per session. Elapsed time in seconds. Neither tab suspension nor a
// GPU stall should cause a burst of delayed inputs or hundreds of CPU steps.
export function createClock({hz=120,maxSteps=8}={}) {
  if(!Number.isInteger(hz)||hz<30||hz>240||!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>32)
    throw RangeError('clock: invalid hz/maxSteps')
  let fraction=0
  const clock={dt:1/hz,tick:0,alpha:0,dropped:0,steps:0,
    advance(seconds,step) {
      if(!Number.isFinite(seconds)||seconds<0||seconds>86400) throw RangeError('clock: invalid elapsed seconds')
      fraction+=seconds*hz
      const whole=Math.floor(fraction+1e-9)
      fraction=Math.max(0,fraction-whole)
      clock.alpha=fraction
      clock.steps=Math.min(whole,maxSteps)
      clock.dropped+=whole-clock.steps
      for(let i=0;i<clock.steps;i++)step(clock.dt,++clock.tick)
      return clock.alpha
    },
    // An interpolated session can freeze its exact presentation phase.
    // The host still drops elapsed wall time while the page is hidden.
    suspend(keepPhase=false){
      clock.steps=0
      if(keepPhase!==true)fraction=clock.alpha=0
    }
  }
  return clock
}

// The budget controller never changes gameplay or hitboxes. Avoid reacting to
// a single slow frame and use a much longer recovery than reduction period.
export function createBudget({min=32000,max=250000,target=60,minScale=1}={}) {
  if(![min,max,target].every(Number.isSafeInteger)||min<1||max<min||max>1e7||target<15||target>240)
    throw RangeError('budget: invalid settings')
  if(!Number.isFinite(minScale)||minScale<.5||minScale>1)throw RangeError('budget: minScale must be 0.5..1')
  let slow=0,fast=0,level=0,cooldown=0
  const steps=Math.ceil(8*(1-minScale))
  const goal=1000/target
  return {points:max,scale:1,resizes:0,
    sample(ms,backpressure=false){
      if(!Number.isFinite(ms)||ms<0) throw RangeError('budget: invalid milliseconds')
      if(ms>goal*1.14||backpressure){slow+=backpressure?3:1;fast=0}
      else {slow=Math.max(0,slow-1);fast=ms<goal*1.045?fast+1:0}
      // Prefer reducing the point prefix. Shrink the drawing buffer only
      // under sustained pressure at the minimum. Keep the viewport, camera
      // and fixed simulation unchanged. Avoid rapid texture reallocations.
      if(cooldown>0)cooldown--
      if(slow>=6&&this.points>min){
        this.points=Math.max(min,Math.floor(this.points*.75))
        slow=0
      }else if(!cooldown&&slow>=12&&level<steps){
        level++
        this.scale=Math.max(minScale,1-level/8)
        this.resizes++
        cooldown=45
        slow=fast=0
      }else if(level&&fast>=180){
        this.scale=1-(--level)/8
        this.resizes++
        cooldown=45
        slow=fast=0
      }else if(!level&&fast>=90){
        this.points=Math.min(max,Math.ceil(this.points*1.08))
        fast=0
      }
      slow=Math.min(12,slow)
      return this.points
    }
  }
}

export function distribution(values){
  const a=Array.from(values).sort((a,b)=>a-b)
  if(!a.length||!a.every(Number.isFinite))throw Error('distribution: finite samples required')
  const q=p=>+a[Math.ceil(a.length*p)-1].toFixed(3)
  return {samples:a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)}
}
