import {check} from './av.js'

export const ns = t => Math.round(t*1e9)

// Solids interpolates consecutive keys linearly. Preserve all grid instants and
// insert signal corners in the same half-open page. One key per nanosecond.
export function cueGrid(grid, clock, times) {
  const {fromFrame=0,frames=clock.frames-fromFrame} = grid
  const stop = fromFrame + frames
  const start = fromFrame/clock.fps
  const end = stop === clock.frames ? clock.duration : stop/clock.fps
  const first = ns(start), limit = ns(end)
  const knots = new Map(times.map(t=>[ns(t),t]))
  const steps = new Set()
  let visits = 0
  function add(tick, time=tick/1e9, kind='corner') {
    check(++visits <= 1048576,'too many cue candidates; reduce page size')
    if (tick < first || tick >= limit || time < 0 || time >= clock.duration) return
    if (kind === 'step') {
      // Unlike hit ages, sampled curves use unrounded seconds. A grid key
      // just before the delayed step could miss the entire first interval.
      // When jumps share a tick use the latest onset, independent of order.
      if (steps.has(tick)) time = Math.max(time,knots.get(tick))
      steps.add(tick)
    } else if (steps.has(tick)) return
    if (knots.has(tick)) {
      // 15 / (30000 / 1001) can be one ulp later than 0.5005. Amplifying
      // that error over a 1 ns guard would soften the onset at the exact cut.
      const current = knots.get(tick)
      if (kind === 'step' || (current > time && (kind === 'hit' || current-time <= 4*Number.EPSILON*Math.max(1,current))))
        knots.set(tick,time)
      return
    }
    check(knots.size < 4096,'too many cue samples; reduce page size')
    knots.set(tick,time)
  }
  // The bridge holds its last sample. Close a ramp near the cut without ever
  // emitting the exclusive endpoint or reading the next clip's first hit.
  if (stop === clock.frames) add(limit-1)

  return {
    hits(rows,shift,rise,plateau,length,shape) {
      // For smoothstep the linear interpolation error of a single normalized
      // ramp is <= 6/(8*32²), apart from nanosecond rounding.
      const pieces = shape === 'smoothstep' ? 32 : 1
      function ramp(origin,duration) {
        if (duration === 0 || origin >= limit || origin+duration < first) return
        for (let k=1; k<=pieces; k++) add(origin+Math.round(k*duration/pieces))
      }
      let previous
      for (const [at,level] of rows) {
        const onset = at + shift
        if (onset > limit) break
        if (!level || onset === previous || onset+length < first) continue
        previous = onset
        // Guard an instantaneous jump against a long, unintended pre-ramp.
        if (!rise && onset < ns(clock.duration)) add(onset-1)
        add(onset,onset/1e9,rise ? 'corner' : 'hit')
        ramp(onset,rise)
        if (plateau > rise) add(onset+plateau)
        ramp(onset+plateau,length-plateau)
      }
    },
    signal({fps,values},delay) {
      const onset = delay-clock.start
      if (values[0] !== 0 && onset < clock.duration) add(ns(onset)-1)
      // Only scan the source interval intersecting this page, with rounding guards.
      const lo = Math.max(0, Math.floor((start-onset)*fps)-1)
      const hi = Math.min(values.length-1, Math.ceil((end-onset)*fps)+1)
      for (let i=lo; i<=hi; i++) {
        const t = onset + i/fps
        add(ns(t),t,i === 0 && values[0] !== 0 ? 'step' : 'corner')
      }
    },
    finish() {
      return Array.from(knots.values()).sort((a,b)=>a-b)
    }
  }
}
