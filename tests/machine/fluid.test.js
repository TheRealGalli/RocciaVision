import test from 'node:test'
import assert from 'node:assert/strict'
import {fluid} from '../../engine/machine/fluid.js'

const channel = {nx:5,ny:18,dx:.001,dt:.0001,viscosity:.001,acceleration:.2,steps:4400}
const cylinder = {...channel,nx:64,ny:32,steps:250,obstacle:{x:20,y:16,radius:4}}
const sum = a => a.reduce((s,v) => s+v,0)
const near = (x,y,tol) => assert.ok(Math.abs(x-y)<=tol, `${x} ≠ ${y} ± ${tol}`)

test('Poiseuille piano: profilo completo in m/s e sforzo alle due pareti', t => {
  const {nx,ny,dx,viscosity,acceleration} = channel
  const H = (ny-2)*dx, density = 998
  const r = fluid({...channel,density})
  let error = 0
  for (let y=1; y<ny-1; y++) {
    const d = (y-.5)*dx
    const expected = acceleration*d*(H-d)/(2*viscosity)
    for (let x=0; x<nx; x++) {
      error = Math.max(error,Math.abs(r.ux[y*nx+x]/expected-1))
      near(r.uy[y*nx+x],0,1e-13)
    }
  }
  t.diagnostic('Errore relativo massimo sul profilo ' + error.toExponential(3))
  assert.ok(error < 1e-6)
  near(r.wallDrag/(density*nx*dx*H*acceleration),1,1e-6)
  assert.equal(r.drag,0)
  assert.equal(r.lift,0)
})

test('avviamento da fermo e accelerazione uniforme nel centro del canale', () => {
  const start = fluid({...channel,steps:0})
  assert.ok(start.ux.every(x => x===0) && start.uy.every(y => y===0))
  const r = fluid({...channel,steps:4})
  near(r.ux[8*channel.nx],4*channel.acceleration*channel.dt,1e-16)
  const rest = fluid({...cylinder,steps:12,acceleration:0})
  assert.ok(rest.ux.every(x => x===0) && rest.uy.every(y => y===0))
  assert.equal(rest.maxMach,0)
  assert.equal(rest.drag,0)
})

test('cilindro: pareti e ostacolo fermi, resistenza e bilancio della quantità di moto', t => {
  const {nx,ny,obstacle,acceleration,dx,dt,steps} = cylinder
  const density = 1000
  const before = fluid({...cylinder,steps:steps-1,density})
  const after = fluid({...cylinder,density})
  assert.equal(after.ux.length,nx*ny)
  assert.equal(after.uy.length,nx*ny)
  let cells = 0
  for (let y=0; y<ny; y++) for (let x=0; x<nx; x++) {
    const i = y*nx+x
    if (!y || y===ny-1 || Math.hypot(x-obstacle.x,y-obstacle.y)<=obstacle.radius) {
      assert.equal(after.ux[i],0)
      assert.equal(after.uy[i],0)
    } else cells++
  }
  assert.ok(after.drag>0 && after.maxMach>0 && after.maxMach<=.1)
  const drive = cells*density*dx*dx*acceleration
  const inertia = density*dx*dx*(sum(after.ux)-sum(before.ux))/dt
  near((after.drag+after.wallDrag+inertia)/drive,1,1e-9)
  t.diagnostic('Resistenza ' + after.drag.toExponential(4) + ' N/m, Mach massimo ' + after.maxMach.toExponential(3))
})

test('periodicità X, riflessione Y, inversione della forza e ripetibilità', () => {
  const spec = {...channel,nx:24,ny:17,steps:100,obstacle:{x:6,y:8,radius:3}}
  const r = fluid(spec)
  assert.deepEqual(r,fluid(spec))
  const translated = fluid({...spec,obstacle:{...spec.obstacle,x:13}})
  const reverse = fluid({...spec,acceleration:-spec.acceleration})
  near(r.lift,0,1e-14)
  near(r.drag,-reverse.drag,1e-14)
  for (let y=0; y<spec.ny; y++) for (let x=0; x<spec.nx; x++) {
    const i = y*spec.nx+x, j = y*spec.nx+(x+7)%spec.nx
    near(r.ux[i],translated.ux[j],1e-15)
    near(r.uy[i],translated.uy[j],1e-15)
  }
})

test('rifiuta dati non JSON, geometria impossibile, carico eccessivo e regime fuori scala', () => {
  for (const patch of [{nx:2},{ny:4.5},{steps:-1},{steps:100001},{nx:512,ny:512},
    {nx:256,ny:256,steps:5000},{dx:0},{dt:'1'},{density:-1},{viscosity:NaN},
    {acceleration:Infinity},{unknown:true},{obstacle:null},{obstacle:undefined},{density:undefined},{obstacle:{x:2,y:1,radius:1}},
    {obstacle:{x:1,y:5,radius:1,z:0}},{dt:1e-30},{acceleration:1e8}])
    assert.throws(() => fluid({...channel,...patch}), /fluid:/)
  assert.throws(() => fluid({...channel,get nx(){assert.fail('getter')}}), /accessor/)
  assert.throws(() => fluid({...channel,acceleration:2000,steps:10}), /Mach/)
})
