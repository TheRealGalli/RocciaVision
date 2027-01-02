import test from 'node:test'
import assert from 'node:assert/strict'
import {compileTransmission, gearRatio} from '../../engine/machine/transmission.js'
import {compileDrive, driveEnergy} from '../../engine/machine/drive.js'
import {compileField} from '../../engine/machine/fields.js'
import {advanceParticle, advanceSwarm} from '../../engine/machine/swarm.js'

// All inputs in SI. Compare against continuous solutions, never a finer numerical run.
function near(actual, expected, tolerance, label) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual}, atteso ${expected} ± ${tolerance}`)
}

function convergence(errors, factor, bound, label) {
  for (let i = 1; i < errors.length; i++) {
    // Exact linear solvers may already be at floating-point precision.
    assert.ok(errors[i] <= factor * errors[i - 1] + 1e-11,
      `${label}: errori al dimezzarsi del passo [${errors}]`)
  }
  near(errors.at(-1), 0, bound, label)
}

test('Motore e riduttore · transitorio analitico sotto carico e lavoro sui due alberi', () => {
  const ratio = gearRatio(20, 40)
  const gear = compileTransmission([{id:'ruota', ratio, offset:0.3, inertia:0.5, friction:1}])
  const motor = {resistance:0.5, inductance:0.25, k:1,
    inertia:0.125 + gear.inertia, friction:0.25 + gear.friction}
  const step = compileDrive(motor)
  // V = 2.5 V, output load = -1 N·m. J = L = 1/4, b = R = 1/2.
  // Equilibrium (ω,i) = (1.8,1.4), eigenvalues -2 ± 4i per second.
  const t = 0.5, d = Math.exp(-2*t), s = Math.sin(4*t), c = Math.cos(4*t)
  const omega = 1.8 - d*s, current = 1.4 - d*c
  const angle = 0.2 + 1.8*t - (4 - d*(2*s + 4*c))/20
  const errors = [64,128,256].map(n => {
    const dt = t/n
    let x = {angle:0.2, omega:1.8, current:0.4}
    // Power and stored energy computed on the physical shafts, before reflection.
    const pose = () => gear.pose(x.angle,x.omega)[0]
    const energy = () => (0.25*x.current**2 + 0.125*x.omega**2 + 0.5*pose().omega**2)/2
    const power = () => 2.5*x.current - 0.5*x.current**2 - 0.25*x.omega**2
      - pose().omega**2 + pose().omega
    const initial = energy()
    let work = 0
    for (let j = 0; j < n; j++) {
      const before = power()
      x = step(x,dt,2.5,-ratio)
      work += dt*(before + power())/2
    }
    near(driveEnergy(motor,x),energy(),1e-12,'Energia riflessa (J)')
    near(pose().angle,0.3 - x.angle/2,1e-12,'Angolo di uscita (rad)')
    near(pose().omega,-x.omega/2,1e-12,'Velocità di uscita (rad/s)')
    if (n === 256) near(energy() - initial,work,5e-5,'Bilancio integrato (J)')
    return Math.max(Math.abs(x.angle-angle),Math.abs(x.omega-omega),Math.abs(x.current-current))
  })
  convergence(errors,0.6,5e-5,'Transitorio DC (rad, rad/s, A)')
})

test('Campo e sciame · deriva E × B, gravità lungo −Y e limite neutro', () => {
  const field = compileField({electric:[0.5,0,0],magnetic:[0,1,0]})
  const gravity = [0,-9.81,0], t = Math.PI/4
  const start = [2,-2,0].map((charge,i) => ({
    id:'p'+i, mass:1, charge, position:[0,0,0], velocity:[1,0,0.5]
  }))
  const initial = structuredClone(start)
  // In the frame moving at +0.5 m/s along Z, the transverse motion is circular.
  // After a quarter turn the two charges have opposite Z velocities in that frame.
  const errors = [16,32,64].map(n => {
    let particles = start
    for (let j = 0; j < n; j++) particles = advanceSwarm(particles,t/n,field,gravity)
    assert.deepEqual(start,initial)
    assert.equal(particles.length,3)
    let error = 0
    for (const p of initial) {
      const {position:r,velocity:v} = particles.find(q => q.id === p.id)
      const sign = Math.sign(p.charge)
      near(r[1],-9.81*t*t/2,1e-11,'Caduta (m)')
      near(v[1],-9.81*t,1e-11,'Velocità verticale (m/s)')
      near(Math.hypot(v[0],v[2]-0.5),1,1e-11,'Velocità trasversa relativa (m/s)')
      if (!sign) {
        near(r[0],t,1e-12,'Particella neutra X (m)')
        near(r[2],t/2,1e-12,'Particella neutra Z (m)')
      } else {
        error = Math.max(error,Math.abs(r[0]-0.5),Math.abs(r[2]-t/2-sign/2),
          Math.abs(v[0]),Math.abs(v[2]-0.5-sign))
      }
    }
    return error
  })
  convergence(errors,0.27,8e-5,'Boris in campi incrociati (m, m/s)')
})

test('Campo di Coulomb · orbita circolare e conservazione del momento angolare', () => {
  const field = compileField({charges:[{at:[0,0,0],q:-1e-7}],softening:0})
  const mass = 0.001, charge = 1e-6, radius = 0.2
  const speed = Math.sqrt(8.9875517923e9 * 1e-7 * charge / (mass*radius))
  const time = Math.PI*radius/(2*speed)
  const errors = [32,64,128].map(n => {
    let p = {id:'orbita',mass,charge,position:[radius,0,0],velocity:[0,speed,0]}
    for (let j = 0; j < n; j++) p = advanceParticle(p,time/n,field)
    const {position:[x,y,z],velocity:[vx,vy,vz]} = p
    near(mass*(x*vy-y*vx),mass*radius*speed,1e-14,'Momento angolare Z (kg·m²/s)')
    near(z,0,1e-13,'Piano orbitale (m)')
    near(vz,0,1e-13,'Velocità fuori piano (m/s)')
    return Math.max(Math.hypot(x,y-radius)/radius,Math.hypot(vx+speed,vy)/speed)
  })
  convergence(errors,0.27,2e-4,'Errore relativo dopo un quarto di orbita')
})

test('Dipolo · forza elettrica e magnetica si compensano a metà passo', () => {
  // At y = 1 cm on the dipole axis, By = 2·10⁻⁷ / (0.01)³ = 0.2 T.
  const sample = compileField({electric:[0,0,-0.2],dipoles:[{at:[0,0,0],moment:[0,1,0]}]})
  const p = {id:'sonda',mass:0.01,charge:0.1,position:[-0.005,0.01,0],velocity:[1,0,0]}
  const result = advanceParticle(p,0.01,sample)
  for (const i of [0,1,2]) {
    near(result.position[i],[0.005,0.01,0][i],1e-12,'Posizione (m)')
    near(result.velocity[i],[1,0,0][i],1e-10,'Velocità (m/s)')
  }
})
