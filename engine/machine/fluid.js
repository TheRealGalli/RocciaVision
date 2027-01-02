// Incompressible D2Q9, constant reference density, periodic X, +Y up.
// dx [m], dt [s], kinematic viscosity [m²/s], signed acceleration along X
// [m/s²], density [kg/m³, default 1]. Obstacle centre and radius in cells.
// Rows 0 and ny-1 are solid. Physical walls lie at y=0.5 and ny-1.5 cells.
// Output ux,uy [m/s] at y*nx+x. Last-step forces on solids [N/m of Z depth].
const X = [0,1,-1,0,0,1,-1,-1,1]
const Y = [0,0,0,1,-1,1,-1,1,-1]
const W = [4/9,1/9,1/9,1/9,1/9,1/36,1/36,1/36,1/36]
const MAX_CELLS = 65536, MAX_WORK = 32_000_000
const finite = Number.isFinite

function check(ok, message) {
  if (!ok) throw new RangeError('fluid: ' + message)
}

function record(obj, fields, label) {
  check(obj && typeof obj === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(obj)),
    label + ' must be a JSON object')
  for (const key of Reflect.ownKeys(obj)) {
    const d = Object.getOwnPropertyDescriptor(obj, key)
    check(fields.includes(key) && d.enumerable && Object.hasOwn(d,'value') && d.value !== undefined,
      label + ' unexpected field or accessor: ' + String(key))
  }
}

function geometry(nx, ny, obstacle) {
  const solid = new Uint8Array(nx*ny)
  solid.fill(1,0,nx)
  solid.fill(1,(ny-1)*nx)
  if (obstacle !== undefined) {
    record(obstacle,['x','y','radius'],'obstacle')
    const {x,y,radius:r} = obstacle
    check(finite(x) && finite(y) && finite(r) && r >= 1 && x-r >= 0 && x+r <= nx-1 &&
      y-r >= 2 && y+r <= ny-3, 'obstacle needs radius ≥ 1 cell, inside X and a fluid gap at both walls')
    for (let j=2; j<ny-2; j++) for (let i=0; i<nx; i++)
      if ((i-x)**2 + (j-y)**2 <= r*r) solid[j*nx+i] = 2
  }
  // Each outgoing link writes one unique destination. Negative codes distinguish
  // wall (-1) and obstacle (-2) links for halfway bounce-back and momentum exchange.
  const link = new Int32Array(9*solid.length)
  for (let i=nx; i<solid.length-nx; i++) {
    if (solid[i]) continue
    const x = i%nx
    for (let q=1; q<=8; q++) {
      const j = i-x + (x+X[q]+nx)%nx + Y[q]*nx
      link[9*i+q] = solid[j] ? -solid[j] : 9*j+q
    }
  }
  return {solid,link}
}

export function fluid(config) {
  record(config,['nx','ny','dx','dt','viscosity','acceleration','steps','obstacle','density'],'config')
  const {nx,ny,dx,dt,viscosity,acceleration,steps,obstacle,density=1} = config
  check(Number.isInteger(nx) && nx>=3 && nx<=512 && Number.isInteger(ny) && ny>=4 && ny<=512 &&
    nx*ny<=MAX_CELLS, 'nx 3..512, ny 4..512, at most 65536 cells')
  const size = nx*ny
  check(Number.isInteger(steps) && steps>=0 && steps<=100000 && size*steps<=MAX_WORK,
    'steps must be in 0..100000 with at most 32000000 cell updates')
  check([dx,dt,viscosity,density].every(n => finite(n) && n>0) && finite(acceleration),
    'positive finite dx, dt, viscosity and density, finite acceleration required')

  const speed = dx/dt, forceUnit = density*dx*speed*speed
  const nu = viscosity/speed/dx, force = acceleration*dt/speed
  check(finite(speed) && speed>0 && finite(forceUnit) && forceUnit>0 &&
    finite(force) && (acceleration===0 || Math.abs(force)>=1e-15), 'unsupported SI conversion scale')
  check(nu>=1e-5 && nu<=1, 'viscosity*dt/dx² must be in 0.00001..1')
  check(3*force*force<=.01, 'forcing too large for low Mach, reduce dt')
  // TRT: (tau_even - 1/2)(tau_odd - 1/2) = 3/16 for straight no-slip walls.
  const even = 1/(.5+3*nu), odd = 1/(.5+1/(16*nu))
  const {solid,link} = geometry(nx,ny,obstacle)
  const ux = new Array(size).fill(0), uy = new Array(size).fill(0)
  if (steps===0 || acceleration===0) return {nx,ny,ux,uy,drag:0,lift:0,wallDrag:0,maxMach:0}
  let f = new Float64Array(9*size), next = new Float64Array(f.length)
  // Store populations relative to their uniform rest weights. Initialise with
  // minus half the Guo force so the physical velocity starts at zero.
  for (let i=nx; i<size-nx; i++) if (!solid[i])
    for (let q=1; q<=8; q++) f[9*i+q] = -1.5*W[q]*X[q]*force

  let drag = 0, lift = 0, wallDrag = 0, max2 = 0
  for (let step=0; step<=steps; step++) {
    const output = step===steps
    if (!output) drag = lift = wallDrag = 0
    for (let i=nx; i<size-nx; i++) {
      if (solid[i]) continue
      const k = 9*i
      const ne = f[k+5]-f[k+6], nw = f[k+7]-f[k+8]
      const u = f[k+1]-f[k+2] + (ne-nw) + force/2
      const v = f[k+3]-f[k+4] + (ne+nw)
      const u2 = u*u + v*v
      if (!(3*u2<=.01)) throw new RangeError('fluid: Mach exceeds 0.1 or unstable flow at step ' + step)
      if (u2>max2) max2 = u2
      if (output) {
        ux[i] = u*speed
        uy[i] = v*speed
        continue
      }

      // Pressure perturbation divided by lattice sound speed squared. The force is independent of it.
      let pressure = f[k]
      for (let q=1; q<=8; q+=2) pressure += f[k+q] + f[k+q+1]
      const base = pressure - 1.5*u2
      const source = -3*u*force
      next[k] = f[k] + even*(W[0]*base-f[k]) + (1-even/2)*W[0]*source
      for (let q=1; q<=8; q+=2) {
        const a = k+q, b = a+1, projection = X[q]*u + Y[q]*v
        const symmetric = (f[a]+f[b])/2, antisymmetric = (f[a]-f[b])/2
        const plus = symmetric + even*(W[q]*(base+4.5*projection*projection)-symmetric)
          + (1-even/2)*W[q]*(source+9*projection*X[q]*force)
        const minus = antisymmetric + odd*(3*W[q]*projection-antisymmetric)
          + (1-odd/2)*3*W[q]*X[q]*force
        for (let j=a; j<=b; j++) {
          const value = j===a ? plus+minus : plus-minus
          const to = link[j]
          if (to>=0) next[to] = value
          else {
            next[j===a ? b : a] = value
            // Rest pressures cancel on the closed contour and in wall shear.
            if (to===-2) {
              drag += 2*X[j-k]*value
              lift += 2*Y[j-k]*value
            } else wallDrag += 2*X[j-k]*value
          }
        }
      }
    }
    if (output) break
    const tmp = f
    f = next
    next = tmp
  }
  drag *= forceUnit
  lift *= forceUnit
  wallDrag *= forceUnit
  check([drag,lift,wallDrag].every(finite), 'force outside finite SI range')
  return {nx,ny,ux,uy,drag,lift,wallDrag,maxMach:Math.sqrt(3*max2)}
}
