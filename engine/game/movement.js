// Fixed-tick character motor. Distances in metres, time in seconds, angles in
// radians. Position is the centre of the feet, +Y up, yaw zero faces -Z.
// In 2D the motor lives in XY, keeps its original Z and ignores yaw and Z.
// Solid static boxes: { id, min:[x,y,z], max:[x,y,z] }. The upright player
// box has half-width radius. Exact surface contact allows tangential motion.
// Input: x right, z forward (analog), yaw, crouch held, jump/dash edge pulses.
// step returns the same object. Read jumped/landed/stepped/dashStarted after
// each tick. startX and startZ exclude spawn repairs from the displacement.
// A short burst keeps vertical velocity. A slide starts on a crouch edge.
// Supply nearby solids for large scenes. Positions and velocities are mutable.
// After external separation call reconcile(boxes) once at the final, clear
// position. It refreshes support without a second tick. A contact solver
// may pass a bounded vertical clearance to finish a clipped ground step.
// reset(position) preserves both vector references. The caller checks clearance
// using standingHeight. Support is recomputed by the next step. XY keeps its Z.
const defaults = {
  radius:.32, height:1.8, crouchHeight:1.05, stepHeight:.35,
  maxSpeed:8, crouchSpeed:3.6, acceleration:56, braking:64, airControl:21,
  gravity:26, jumpSpeed:9, airJumps:1, jumpBuffer:.12, coyote:.09,
  dashSpeed:22, dashDuration:.135, dashCooldown:.65,
  slideDuration:.65, slideBoost:2, slideDrag:8
}
const EPS = 1e-8
const finite = Number.isFinite
const clampAxis = x => Math.max(-1, Math.min(1, x))
function check(ok, field) {
  if (!ok) throw new RangeError('createMotor: invalid ' + field)
}
function point(p, n) {
  return p && finite(p[0]) && finite(p[1]) && (n === 2 || finite(p[2]))
}

// Shared by motion and contact correction. Append original collider indices
// in input order. The packed suffix contains only immutable metric solids.
export function collectMetric(out,count,first,bounds,x0,x1,z0,z1,dimension){
  for(let k=0;k<bounds.length;k+=4){
    if(bounds[k]<=x1 && bounds[k+1]>=x0 &&
        (dimension===2 || (bounds[k+2]<=z1 && bounds[k+3]>=z0)))
      out[count++]=first+k/4
  }
  return count
}

export function createMotor(options = {}) {
  const N = options.dimension ?? 3
  check(N === 2 || N === 3, 'dimension')
  const start = options.position ?? [0,0,0]
  check(point(start, N) && finite(start[2] ?? 0), 'position')
  const c = {...defaults}
  for (const key of Object.keys(c)) {
    if (options[key] !== undefined) c[key] = options[key]
    check(finite(c[key]) && c[key] >= 0, key)
  }
  if (options.crouchHeight === undefined && c.height < defaults.height)
    c.crouchHeight = c.height * defaults.crouchHeight/defaults.height
  check(c.radius > EPS && c.height >= c.crouchHeight && c.crouchHeight > EPS, 'dimensions')
  check(Number.isSafeInteger(c.airJumps), 'airJumps')
  Object.freeze(c)
  const r = c.radius, plane = start[2] ?? 0, p = [0,0,0], v = [0,0,0]
  const m = {
    position:p, velocity:v, radius:r, dimension:N,
    get standingHeight(){ return c.height },
    get profile(){ return c },
    step, reset, reconcile
  }
  let coyote, buffered, dash, slide, wasLow, facing
  const delta = [0,0,0], nearby = []
  let local = false, count = 0
  let time, axes, top, support

  function restore(x,y,z) {
    p[0] = x; p[1] = y; p[2] = z
    m.startX = x; m.startZ = z
    v.fill(0)
    m.height = c.height
    m.groundId = null
    m.grounded = m.crouched = m.sliding = m.dashing = false
    m.jumped = m.landed = m.stepped = m.stuck = m.dashStarted = false
    m.airJumpsLeft = c.airJumps
    m.dashCooldown = coyote = buffered = dash = slide = 0
    wasLow = false
    facing = 1
    return m
  }

  function reset(position) {
    check((Array.isArray(position) || ArrayBuffer.isView(position)) &&
      (position.length === N || position.length === 3), 'reset position')
    // Snapshot first, including when position aliases one of the motor vectors.
    const x = position[0], y = position[1], z = position.length === 3 ? position[2] : plane
    check(finite(x) && finite(y) && finite(z), 'reset position')
    return restore(x,y,N === 2 ? plane : z)
  }

  function collect(boxes,reach,bounds) {
    check(Array.isArray(boxes), 'boxes')
    local = true
    count = 0
    const first = bounds ? boxes.length - bounds.length/4 : boxes.length
    for (let j = 0; j < first; j++) {
      const box = boxes[j]
      check(point(box?.min,N) && point(box?.max,N) &&
            box.min[0] <= box.max[0] && box.min[1] <= box.max[1] &&
            (N === 2 || box.min[2] <= box.max[2]), 'box')
      if (box.min[0] <= p[0]+reach && box.max[0] >= p[0]-reach &&
          (N === 2 || (box.min[2] <= p[2]+reach && box.max[2] >= p[2]-reach)))
        nearby[count++] = j
    }
    // Only world supplies this optional, prevalidated suffix. Keep original
    // array indices and tie order, including for mixed old and new maps.
    if (bounds) count=collectMetric(nearby,count,first,bounds,
      p[0]-reach,p[0]+reach,p[2]-reach,p[2]+reach,N)
  }

  // Segment against the Minkowski-expanded boxes. Simultaneous hits on
  // separate walls remove both normal components. At a single edge we
  // choose just one face so the remaining movement can slide past it.
  function cast(boxes, x, y, z) {
    delta[0] = x; delta[1] = y; delta[2] = z
    time = 1; axes = 0; top = -Infinity; support = null
    next: for (let k = 0; k < count; k++) {
      const j = local ? nearby[k] : k
      const box = boxes[j], a = box.min, b = box.max
      let enter = -Infinity, leave = Infinity, face = 0
      for (let i = 0; i < N; i++) {
        const lo = a[i] - (i === 1 ? m.height : r), hi = b[i] + (i === 1 ? 0 : r)
        const d = delta[i], q = p[i]
        // Rotating an axial input can leave a sub-femtometre normal
        // component. It must not pin the body inside an exact-width gap.
        if (Math.abs(d) < 1e-14) {
          if (q <= lo + EPS || q >= hi - EPS) continue next
          continue
        }
        if (d > 0 ? q >= hi - EPS : q <= lo + EPS) continue next
        const from = d > 0 ? lo-q : hi-q
        const t = Math.abs(from) <= EPS ? 0 : from / d
        if (t > enter || (t === enter && i === 1)) {
          enter = t; face = 1 << i
        }
        leave = Math.min(leave, (d > 0 ? hi-q : lo-q) / d)
        if (enter > time || enter >= leave) continue next
      }
      if (enter < 0 || !face) continue
      if (enter < time) {
        time = enter; axes = 0; top = -Infinity; support = null
      }
      axes |= face
      if (face === 2) support = box.id ?? j
      else top = Math.max(top, b[1])
    }
    return axes
  }

  // Resolve a spawn overlap, or an externally repositioned obstacle. Pick
  // the shortest separating axis. Roll back impossible fits after 8 tries.
  function fit(boxes, height, repair) {
    const x = p[0], y = p[1], z = p[2]
    for (let pass = 0; pass <= 8; pass++) {
      let shift = Infinity, axis = 0
      // The first pass is still at the collected XZ position. A repair
      // can move arbitrarily far, so later passes need the entire map.
      const size = pass ? boxes.length : count
      for (let i = 0; i < size; i++) {
        const j = pass ? i : nearby[i]
        const a = boxes[j].min, b = boxes[j].max
        if (p[0] <= a[0]-r+EPS || p[0] >= b[0]+r-EPS ||
            p[1] <= a[1]-height+EPS || p[1] >= b[1]-EPS ||
            (N === 3 && (p[2] <= a[2]-r+EPS || p[2] >= b[2]+r-EPS))) continue
        if (!repair) return false
        for (let i = 0; i < N; i++) {
          const left = a[i] - (i === 1 ? height : r) - p[i]
          const right = b[i] + (i === 1 ? 0 : r) - p[i]
          const s = -left < right ? left : right
          if (Math.abs(s) < Math.abs(shift)) { shift = s; axis = i }
        }
      }
      if (!finite(shift)) return true
      p[axis] += shift
    }
    p[0] = x; p[1] = y; p[2] = z
    return false
  }

  function probe(boxes, distance) {
    m.grounded = v[1] <= 0 && cast(boxes,0,-distance,0) === 2
    m.groundId = m.grounded ? support : null
    if (m.grounded) {
      p[1] -= distance * time
      v[1] = 0
      coyote = c.coyote
      m.airJumpsLeft = c.airJumps
    }
  }

  function reconcile(boxes = [], bounds, drop = 0) {
    check(finite(drop) && drop >= 0, 'support drop')
    // Character contact can push us beyond the previous sweep's broad phase.
    collect(boxes,r+EPS,bounds)
    const falling = !m.grounded && v[1] < 0
    probe(boxes,Math.max(EPS*2,drop+EPS))
    if (m.grounded) {
      if (falling) m.landed = true
    } else {
      m.landed = m.stepped = m.sliding = false
      slide = 0
      // Leaving a ledge preserves the last support's jump grace. Only step
      // consumes it, so repeated corrections in mid-air cannot extend it.
    }
    return m
  }

  function climb(boxes, rise, dx, dz) {
    if (rise <= EPS || rise > c.stepHeight + EPS || !(dx || dz)) return false
    if (cast(boxes,0,rise,0) && time < 1) return false
    const base = p[1]
    p[1] += rise
    cast(boxes,dx,0,dz)
    if (Math.max(Math.abs(dx),Math.abs(dz)) * time > EPS) return true
    p[1] = base
    return false
  }

  function move(boxes, dt) {
    let floor = m.grounded
    // Each contact either clips a velocity axis or ascends a stair.
    for (let pass = 0; pass < 8 && dt > 0; pass++) {
      if (!(v[0] || v[1] || v[2])) break
      const mask = cast(boxes,v[0]*dt,v[1]*dt,v[2]*dt)
      const elapsed = dt*time
      for (let i = 0; i < N; i++) p[i] += v[i]*elapsed
      if (!mask) break
      dt -= elapsed
      if (mask & 2) {
        floor = v[1] < 0
        v[1] = 0
      }
      if (floor && (mask & 5) && climb(boxes,top-p[1],v[0]*dt,v[2]*dt)) {
        m.stepped = true
        continue
      }
      if (mask & 1) v[0] = 0
      if (mask & 4) v[2] = 0
    }
    probe(boxes, floor ? c.stepHeight+EPS : EPS*2)
  }

  function jump() {
    m.jumped = true
    m.grounded = m.sliding = false
    m.groundId = null
    v[1] = c.jumpSpeed
    slide = coyote = buffered = 0
  }

  function step(dt, input = {}, boxes = [], bounds) {
    check(finite(dt) && dt > 0 && dt <= 1, 'dt')
    const {x=0,z=0,yaw=0,crouch=false} = input
    check(finite(x) && finite(z) && finite(yaw), 'input')
    // Cull once per tick for all the casts, including stairs and ground snaps.
    // The horizontal speed never exceeds this bound, even during a boost.
    const reach = r + EPS + dt * Math.max(c.dashSpeed,c.crouchSpeed,
      c.maxSpeed+c.slideBoost, Math.abs(v[0])+c.slideBoost,Math.abs(v[2])+c.slideBoost)
    collect(boxes,reach,bounds)
    m.jumped = m.landed = m.stepped = m.dashStarted = false
    const low = !!crouch
    if (low) m.height = c.crouchHeight
    else if (!m.crouched || fit(boxes,c.height,false)) m.height = c.height
    m.crouched = m.height < c.height
    const oldX = p[0], oldZ = p[2]
    m.stuck = !fit(boxes,m.height,true)
    m.startX = p[0]; m.startZ = p[2]
    local = p[0] === oldX && p[2] === oldZ
    if (!local) count = boxes.length
    if (m.stuck) {
      v.fill(0); m.groundId = null; m.grounded = m.sliding = m.dashing = false
      dash = slide = coyote = buffered = 0
      return m
    }
    if (N === 2) v[2] = 0
    probe(boxes, EPS*2)
    if (input.jump) buffered = c.jumpBuffer
    if (input.jump || buffered > 0) {
      if (m.grounded || coyote > 0) jump()
      else if (input.jump && m.airJumpsLeft > 0) { m.airJumpsLeft--; jump() }
    }

    const side = clampAxis(x), forward = N === 3 ? clampAxis(z) : 0
    const k = 1 / Math.max(1,Math.hypot(side,forward))
    const sin = N === 3 ? Math.sin(yaw) : 0, cos = N === 3 ? Math.cos(yaw) : 1
    const dx = (side*cos + forward*sin)*k, dz = (side*sin - forward*cos)*k
    const intent = Math.hypot(dx,dz)
    if (side) facing = Math.sign(side)
    if (input.dash && m.dashCooldown <= 0 && dash <= 0 && c.dashDuration > 0) {
      m.dashStarted = true
      dash = c.dashDuration
      m.dashCooldown = c.dashCooldown
      slide = 0
      v[0] = c.dashSpeed * (intent ? dx/intent : N === 2 ? facing : sin)
      v[2] = c.dashSpeed * (intent ? dz/intent : N === 2 ? 0 : -cos)
    }
    m.dashing = dash > 0
    if (!low || !m.grounded) slide = 0
    const speed = Math.hypot(v[0],v[2])
    if (!m.dashing && low && !wasLow && m.grounded && speed > .8*c.maxSpeed && c.slideDuration > 0) {
      slide = c.slideDuration
      const boost = 1 + Math.max(0,Math.min(c.slideBoost,c.maxSpeed+c.slideBoost-speed))/speed
      v[0] *= boost; v[2] *= boost
    }
    wasLow = low
    m.sliding = slide > 0
    if (m.sliding) {
      const drag = Math.max(0,1 - c.slideDrag*dt/Math.max(EPS,Math.hypot(v[0],v[2])))
      v[0] *= drag; v[2] *= drag
    } else if (!m.dashing && (m.grounded || intent)) {
      const limit = m.crouched ? c.crouchSpeed : c.maxSpeed
      const ax = limit*dx - v[0], az = limit*dz - v[2]
      const accel = m.grounded ? intent ? c.acceleration : c.braking : c.airControl
      const t = Math.min(1,accel*dt/Math.max(EPS,Math.hypot(ax,az)))
      v[0] += ax*t; v[2] += az*t
    }
    const airborne = !m.grounded
    if (airborne) v[1] -= c.gravity*dt
    // Split the last tick of a dash at its exact end, even at 30 Hz.
    if (m.dashing && dash <= dt + 1e-12) {
      move(boxes,Math.min(dt,dash))
      const factor = Math.min(1,c.maxSpeed/Math.max(EPS,Math.hypot(v[0],v[2])))
      v[0] *= factor; v[2] *= factor
      if (dt-dash > 1e-12) move(boxes,dt-dash)
      dash = 0
    } else {
      move(boxes,dt)
      if (m.dashing) dash -= dt
    }
    m.landed = airborne && m.grounded
    if (m.landed && buffered > 0) jump()
    m.dashCooldown = Math.max(0,m.dashCooldown-dt)
    slide = Math.max(0,slide-dt)
    buffered = Math.max(0,buffered-dt)
    if (!m.grounded) coyote = Math.max(0,coyote-dt)
    return m
  }
  return restore(start[0],start[1],plane)
}
