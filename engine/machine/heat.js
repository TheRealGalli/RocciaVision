import {compileSignal} from './controls.js'

// Stefan–Boltzmann constant in W/(m² K⁴), CODATA 2022.
const sigma = 5.6703744191844314e-8
const fields = ['capacity','initial','area','convection','emissivity','resistance','reference','alpha','current','power']

function data(input, key, label) {
  const d = Object.getOwnPropertyDescriptor(input, key)
  if (!d?.enumerable || !Object.hasOwn(d, 'value') || d.value === undefined)
    throw new TypeError('heat.' + label + ' needs JSON data')
  return d.value
}

function record(input, names, label) {
  if (!input || typeof input !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(input)))
    throw new TypeError('heat.' + label + ' expected a JSON object')
  const result = Object.create(null)
  for (const key of Reflect.ownKeys(input)) {
    if (!names.includes(key)) throw new TypeError('heat.' + label + ' unknown key ' + String(key))
    result[key] = data(input, key, label + '.' + key)
  }
  return result
}

function list(input, min, max, label) {
  if (!Array.isArray(input) || input.length < min || input.length > max ||
      Reflect.ownKeys(input).length !== input.length + 1)
    throw new RangeError('heat.' + label + ' needs a JSON array with ' + min + '..' + max + ' entries')
  return Array.from({length:input.length}, (_, i) => data(input, i, label))
}

function number(x, min, max, label, integer = false) {
  if (!Number.isFinite(x) || x < min || x > max || (integer && !Number.isInteger(x)))
    throw new RangeError('heat.' + label + ' needs ' + (integer ? 'an integer' : 'a number') + ' in ' + min + '..' + max)
  return x
}

function inputSignal(input, limit, label) {
  const checked = x => number(x, -limit, limit, label)
  if (!Array.isArray(input)) return compileSignal(checked(input))
  return compileSignal(list(input, 1, 256, label).map(pair => {
    const [t,x] = list(pair, 2, 2, label)
    return [number(t, -1e12, 1e12, label + '.time'), checked(x)]
  }))
}

function component(raw, i, ambient) {
  const node = record(raw, fields, 'nodes[' + i + ']')
  const {capacity, initial=ambient, area=0, convection=0, emissivity=0,
    resistance, reference=ambient, alpha=0, current=0, power=0} = node
  number(capacity, 1e-9, 1e12, 'capacity')
  number(initial, 0, 1e5, 'initial')
  number(area, 0, 1e6, 'area')
  number(convection, 0, 1e6, 'convection')
  number(emissivity, 0, 1, 'emissivity')
  if (!area && (emissivity || convection)) throw new RangeError('heat.area is required for surface exchange')
  if (resistance === undefined && ['reference','alpha','current'].some(k => k in node))
    throw new RangeError('heat.resistance is required for electrical parameters')
  if (resistance !== undefined) number(resistance, 1e-12, 1e12, 'resistance')
  number(reference, 0, 1e5, 'reference')
  number(alpha, -1, 1, 'alpha')
  return {capacity, initial, film:area*convection, rad:sigma*area*emissivity, reference,
    R:resistance ?? 0, alpha, current:inputSignal(current, 1e6, 'current'), power:inputSignal(power, 1e12, 'power')}
}

function resistance(node, t) {
  const r = node.R * (1 + node.alpha * (t - node.reference))
  if (node.R && !(r > 0)) throw new RangeError('heat.resistance outside the positive linear temperature range')
  return r
}

// Solve A x = b in-place. The Jacobian below is a symmetric, strictly
// diagonally dominant graph Laplacian plus positive diagonal. Store its
// Cholesky factor in the lower triangle. Reject numerically lost pivots.
function solve(A, b) {
  const n = b.length
  for (let i=0; i<n; i++) {
    for (let j=0; j<=i; j++) {
      let x = A[i*n+j]
      for (let k=0; k<j; k++) x -= A[i*n+k]*A[j*n+k]
      if (i===j) {
        if (!(x > 0)) throw new RangeError('heat: ill-conditioned network, increase hz')
        A[i*n+j] = Math.sqrt(x)
        b[i] /= A[i*n+j]
      } else {
        A[i*n+j] = x/A[j*n+j]
        b[i] -= A[i*n+j]*b[j]
      }
    }
  }
  for (let i=n-1; i>=0; i--) {
    for (let k=i+1; k<n; k++) b[i] -= A[k*n+i]*b[k]
    b[i] /= A[i*n+i]
  }
}

/**
 * Lumped, isothermal nodes. Constant capacities J/K, temperatures K, fixed
 * ambient, area m², convection W/(m² K), gray radiation to a large enclosure
 * at ambient, links [index,index,W/K]. External power W and prescribed current
 * A are constants or piecewise-linear [s,value] pairs, sampled at mid-step.
 * R(T) = resistance * (1 + alpha * (T - reference)), Ω, 1/K, default reference
 * ambient. No electrical feedback to the supply, phase changes or view factors.
 * Backward Euler for all temperature terms. Energy in J relative to t=0,
 * convection and radiation positive outwards. Snapshots report instantaneous
 * Joule power. Refine hz to check accuracy independently of the energy balance.
 * 1..32 nodes, 0..496 unique links, <=100000 steps, <=4096 output frames,
 * <=32768 node samples. Newton work bounded independently of output size.
 */
export function heat(config) {
  const {nodes, links=[], ambient, hz, steps, every=1} =
    record(config, ['nodes','links','ambient','hz','steps','every'], 'config')
  number(ambient, 0, 1e5, 'ambient')
  number(hz, 1e-6, 1e6, 'hz')
  number(steps, 0, 1e5, 'steps', true)
  number(every, 1, Number.MAX_SAFE_INTEGER, 'every', true)
  const parts = list(nodes, 1, 32, 'nodes').map((raw,i) => component(raw,i,ambient))
  const n = parts.length, count = 1+Math.ceil(steps/every)
  if (count > 4096 || count*n > 32768) throw new RangeError('heat: output too large, increase every')
  const graph = new Float64Array(n*n)
  const edges = list(links, 0, n*(n-1)/2, 'links').map(raw => {
    const [i,j,g] = list(raw, 3, 3, 'link')
    number(i, 0, n-1, 'link index', true)
    number(j, 0, n-1, 'link index', true)
    number(g, 1e-12, 1e12, 'link conductance')
    if (i===j || graph[n*i+j]) throw new RangeError('heat: self link or duplicate link')
    graph[i*n+j] = graph[j*n+i] = -g
    graph[i*n+i] += g
    graph[j*n+j] += g
    return [i,j,g]
  })
  const matrix = new Float64Array(n*n), delta = new Float64Array(n), rhs = new Float64Array(n)
  const squared = new Float64Array(n), source = new Float64Array(n)
  const T = parts.map(p=>p.initial), frames = [], warnings = []
  let joule=0, external=0, convection=0, radiation=0, work=0, coarse=false, throughput=0
  function save(tick) {
    const time = tick/hz
    const stored = parts.reduce((s,p,i)=>s+p.capacity*(T[i]-p.initial),0)
    const input = joule+external
    const energy = {stored,input,joule,external,convection,radiation,residual:input-convection-radiation-stored}
    const ohms = parts.map((p,i)=>resistance(p,T[i]))
    frames.push({tick,time,temperature:T.slice(),resistance:ohms,
      joulePower:parts.map((p,i)=>ohms[i]*p.current(time)**2),energy})
  }
  save(0)
  for (let tick=1; tick<=steps; tick++) {
    const time = (tick-.5)/hz
    for (let i=0; i<n; i++) {
      const p=parts[i]
      squared[i]=p.current(time)**2
      source[i]=p.power(time)
      // Positive electrical feedback must not produce a spurious implicit root.
      if (squared[i]*p.R*p.alpha >= p.capacity*hz+p.film)
        throw new RangeError('heat: unresolved Joule feedback, increase hz')
      if (graph[i*n+i]+p.film+4*p.rad*T[i]**3+Math.abs(squared[i]*p.R*p.alpha) > .5*p.capacity*hz)
        coarse=true
    }
    delta.fill(0)
    for (let iteration=0; ; iteration++) {
      if (iteration>=40) throw new RangeError('heat: Newton iteration failed, increase hz')
      work += n*n*n + 8*n
      if (work>1e8) throw new RangeError('heat: solver work budget exceeded, reduce steps or nodes')
      matrix.set(graph)
      for (let i=0; i<n; i++) {
        const p=parts[i], t=T[i]+delta[i]
        // Factor T⁴-Ta⁴ near equilibrium. Solve for increments in K to avoid
        // subtracting large absolute temperatures in the capacity term.
        const exchange = (t-ambient)*(p.film+p.rad*(t+ambient)*(t*t+ambient*ambient))
        const P = squared[i]*p.R
        rhs[i] = source[i]+P*(1+p.alpha*(t-p.reference))-exchange-p.capacity*hz*delta[i]
        matrix[i*n+i] += p.capacity*hz+p.film+4*p.rad*t**3-P*p.alpha
      }
      for (const [i,j,g] of edges) {
        const q = g*((T[i]-T[j])+(delta[i]-delta[j]))
        rhs[i] -= q
        rhs[j] += q
      }
      solve(matrix,rhs)
      let error=0
      for (let i=0; i<n; i++) {
        delta[i]+=rhs[i]
        error=Math.max(error,Math.abs(rhs[i])/Math.max(1,Math.abs(delta[i])))
      }
      if (error<=1e-13) break
    }
    for (let i=0; i<n; i++) {
      const p=parts[i], t=number(T[i]+delta[i], 0, 1e5, 'temperature')
      joule += squared[i]*resistance(p,t)/hz
      external += source[i]/hz
      convection += p.film*(t-ambient)/hz
      radiation += p.rad*(t-ambient)*(t+ambient)*(t*t+ambient*ambient)/hz
      throughput+=Math.abs(p.capacity*delta[i])
      T[i]=t
    }
    if (tick===steps || tick%every===0) save(tick)
  }
  const final=frames.at(-1), e=final.energy
  if (coarse) warnings.push('Fast heat transient: increase hz and compare temperature histories.')
  // An isolated network can redistribute energy while its net change is zero.
  if (Math.abs(e.residual)>1e-7*Math.max(1e-12,throughput,e.joule,Math.abs(e.external),Math.abs(e.stored),Math.abs(e.convection),Math.abs(e.radiation)))
    warnings.push('Heat balance affected by roundoff: check energy.residual and units.')
  return {hz,frames,final,warnings}
}
