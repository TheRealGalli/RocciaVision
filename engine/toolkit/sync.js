// Stateless animation controls. All times are seconds unless explicitly tagged.
import { check, clipTime, digest, integer, json, number, readAV, record } from './sync/av.js'
import { scene } from './sync/scene.js'
import { cueGrid, ns } from './sync/cues.js'

function example() {
  const timing = { schema:'roccia.timing/1', source:{by:'synthetic',version:'v1'},
    seconds:1, bpm:120, hits:{tap:[0.25]}, signals:{travel:{fps:2,values:[0,1,0]}} }
  const clock = {start:0,duration:1,fps:24,frames:24,sampleRate:48000,samples:48000,bpm:120,beatsPerBar:4,offset:0}
  const pin = {name:'synthetic',revision:1,version:'v1'}
  const score = {schema:'roccia.av/1', ...pin, clock, timingSha256:digest(JSON.stringify(timing))}
  const verification = {...pin,ok:true,issues:[],sha256:digest(JSON.stringify(score))}
  return {version:'v1',score,verification,timing, times:[0.25,{frame:7.5},0.5], bindings:[
    {target:'light.0.power',hit:'tap',attack:0.0625,decay:0.25,base:1,amp:4},
    {target:'object.pin.center.y',signal:'travel',amp:0.02},
    {target:'reaction.ring',hit:'tap',delay:0.0625,decay:0.125}
  ]}
}

export const info = {
  description:'Controlli subframe per luci, oggetti e reazioni da una revisione AV verificata. Solo dati in memoria.',
  example:example()
}

function queryTimes({times,grid}, c) {
  function local(t) {
    check(Number.isFinite(t) && t >= 0 && t < c.duration, 'time outside [0,duration)')
    return t
  }
  if (times !== undefined) {
    check(grid === undefined && Array.isArray(times) && times.length >= 1 && times.length <= 4096,
      'choose 1..4096 times or a grid')
    return times.map(at => {
      if (typeof at === 'number') return local(at)
      record(at,'time',['frame','sample','songTime'])
      check(Object.keys(at).length === 1,'choose one time coordinate')
      if ('frame' in at) {
        check(number(at.frame,0,c.frames,'frame') < c.frames,'frame at excluded end')
        return local(at.frame / c.fps)
      }
      if ('sample' in at) return local(integer(at.sample,0,c.samples-1,'sample') / c.sampleRate)
      return local(clipTime(number(at.songTime,0,36000,'songTime'),c))
    })
  }
  if (grid !== undefined) {
    record(grid,'grid',['fromFrame','frames','subframes','cues'])
    check(grid.cues === undefined || typeof grid.cues === 'boolean','grid.cues must be boolean')
  }
  const {fromFrame=0,frames=c.frames-fromFrame,subframes=1} = grid ?? {}
  integer(fromFrame,0,c.frames-1,'fromFrame')
  integer(frames,1,c.frames-fromFrame,'frames')
  integer(subframes,1,32,'subframes')
  check(frames * subframes <= 4096,'request at most 4096 samples per page')
  // Divide only after forming the integer index. Paged thirds must match
  // the exact same subframe in a single request, including fractional fps.
  const first = fromFrame * subframes
  return Array.from({length:frames*subframes},(_,i) => (first+i) / subframes / c.fps)
    .filter(t => t < c.duration)
}

const smooth = u => u*u*(3-2*u)

function hitControl(b, av, budget, cues) {
  const {hit,attack=0,hold=0,decay=0.2,delay=0,shape='linear',combine='max'} = b
  check(typeof hit === 'string' && av.events.has(hit),'unknown hit channel')
  const rows = av.events.get(hit)
  const rise = ns(number(attack,0,3600,'attack'))
  const plateau = rise + ns(number(hold,0,3600,'hold'))
  const length = plateau + ns(number(decay,1e-9,3600,'decay'))
  const shift = ns(delay)
  check(shape === 'linear' || shape === 'smoothstep','unknown envelope shape')
  check(combine === 'max' || combine === 'sum','unknown envelope combine')
  cues?.hits(rows,shift,rise,plateau,length,shape)
  // Only visit hits whose envelopes intersect the query. No cursor across seeks.
  return time => {
    const at = ns(time) - shift
    let lo = 0, hi = rows.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (rows[mid][0] <= at - length) lo = mid + 1
      else hi = mid
    }
    let value = 0
    for (let i=lo; i<rows.length && rows[i][0] <= at; i++) {
      check(++budget.visits <= 1048576,'too many overlapping envelopes; reduce page size')
      const age = at - rows[i][0]
      const u = age < rise ? age/rise : age <= plateau ? 1 : (length-age)/(length-plateau)
      const level = rows[i][1] * (shape === 'smoothstep' ? smooth(u) : u)
      value = combine === 'max' ? Math.max(value,level) : value+level
    }
    return value
  }
}

function curveControl({signal,delay=0}, av, cues) {
  check(typeof signal === 'string' && Object.hasOwn(av.signals,signal),'unknown signal channel')
  const {fps,values} = av.signals[signal]
  cues?.signal(av.signals[signal],delay)
  return time => {
    // Decimal cut and delay values can differ by one ulp at the origin.
    const raw = av.clock.start + time - delay
    const t = Math.abs(raw) <= Number.EPSILON * Math.max(delay,av.clock.start,time) ? 0 : raw
    if (t < 0) return 0
    const nearest = Math.round(t * fps)
    if (t >= (values.length-1)/fps) return values.at(-1)
    const delta = t - nearest/fps
    if (!delta) return values[nearest]
    const other = nearest + Math.sign(delta)
    const u = Math.abs(delta) * fps
    return (1-u)*values[nearest] + u*values[other]
  }
}

function bind(input,av,cues) {
  const groups = new Map()
  const budget = {visits:0}
  for (const b of input.bindings) {
    record(b,'binding',['target','signal','hit','amp','base','range','mode','delay',
      'attack','hold','decay','combine','shape'])
    const {target,amp=1,delay=0,mode='position'} = b
    check(typeof target === 'string' && target.length <= 96 &&
      /^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){1,5}$/.test(target) &&
      target.split('.').every(k => k !== 'prototype' && !(k in Object.prototype)), 'invalid target')
    check(mode === 'position','only position bindings supported')
    check(('signal' in b) !== ('hit' in b),'specify exactly one signal or hit')
    if ('signal' in b) check(!['attack','hold','decay','combine','shape'].some(k => k in b),
      'envelope options require hit')
    number(amp,-1e9,1e9,'amp')
    number(delay,-3600,3600,'delay')
    if (!groups.has(target)) groups.set(target,{terms:[]})
    const g = groups.get(target)
    if ('base' in b) {
      number(b.base,-1e9,1e9,'base')
      check(g.base === undefined || g.base === b.base,'conflicting base')
      g.base = b.base
    }
    if ('range' in b) {
      check(Array.isArray(b.range) && b.range.length === 2,'range must be [min,max]')
      const [min,max] = b.range
      number(min,-1e9,1e9,'minimum')
      number(max,min,1e9,'maximum')
      check(!g.range || (g.range[0] === min && g.range[1] === max),'conflicting range')
      g.range = b.range
    }
    const evaluate = 'hit' in b ? hitControl(b,av,budget,cues) : curveControl(b,av,cues)
    g.terms.push(t => amp*evaluate(t))
  }
  return groups
}

function sampler(input,groups,count) {
  const project = scene(input,groups,count)
  return time => {
    const values = {}
    for (const [target,g] of groups) {
      let x = g.base ?? 0
      for (const term of g.terms) x += term(time)
      values[target] = g.range ? Math.max(g.range[0],Math.min(g.range[1],x)) : x
    }
    return project ? {values,...project(values)} : {values}
  }
}

export function run(input) {
  json(input)
  record(input,'input',['version','timing','score','verification','bindings','times','grid','objects','lights'])
  const {bindings} = input
  check(Array.isArray(bindings) && bindings.length >= 1 && bindings.length <= 64,'expected 1..64 bindings')
  const av = readAV(input)
  const grid = queryTimes(input,av.clock)
  const cues = input.grid?.cues ? cueGrid(input.grid,av.clock,grid) : null
  const groups = bind(input,av,cues)
  const times = cues ? cues.finish() : grid
  check(times.length * bindings.length <= 65536,'too many controls per page')
  const evaluate = sampler(input,groups,times.length)
  const samples = times.map(time => ({time,frame:time*av.clock.fps,
    songTime:av.clock.start+time,...evaluate(time)}))
  return {schema:'roccia.sync/1', ...av.identity, clock:{...av.clock}, samples}
}
