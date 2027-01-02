import test from 'node:test'
import assert from 'node:assert/strict'
import {shadeSurface,interfaceRay} from '../../engine/machine/optics.js'

const up = [0,1,0]
const surface = {normal:up,view:up,light:up,color:[1,1,1],roughness:1,metal:1}
const ray = {direction:[0,-1,0],normal:up,iorFrom:1,iorTo:1.5}
const near = (a,b,tol=1e-12) => assert.ok(Number.isFinite(a) && Math.abs(a-b) <= tol, a+' vs '+b)
const vectorNear = (a,b) => a.forEach((v,k) => near(v,b[k]))

test('GGX peak, dielectric base, dark hemisphere and unclipped linear radiance', () => {
  near(shadeSurface(surface)[0],1/(4*Math.PI))
  near(shadeSurface({...surface,metal:0})[0],(.04/4+.96**2)/Math.PI)
  assert.ok(shadeSurface({...surface,roughness:0})[0] > 1)
  for (const key of ['view','light']) for (const dir of [[0,-1,0],[1,0,0]]) {
    assert.deepEqual(shadeSurface({...surface,[key]:dir}),[0,0,0])
  }
})

test('BRDF reciprocity after removing projected incoming cosine', () => {
  const view = [3,4,0], light = [0,5,-12]
  for (const metal of [0,.5,1]) {
    const m = {...surface,metal,roughness:.43,color:[.01,.5,.95]}
    const a = shadeSurface({...m,view,light}), b = shadeSurface({...m,view:light,light:view})
    a.forEach((value,k) => near(value/(5/13), b[k]/(4/5)))
  }
})

test('finite near grazing and opposite directions, independent of vector scale', () => {
  for (const y of [1e-10,1e-150,Number.MIN_VALUE]) {
    const rgb = shadeSurface({...surface,roughness:0,view:[1,y,0],light:[-1,y,0]})
    assert.ok(rgb.every(v => Number.isFinite(v) && v >= 0))
  }
  const posed = {...surface,normal:[0,Number.MIN_VALUE,0],view:[1e308,1e308,0]}
  vectorNear(shadeSurface(posed), shadeSurface({...surface,view:[1,1,0]}))
})

// Midpoint integration over dΩ = dφ d(cos θ). shadeSurface already includes N·L.
function energy(m, rings, sectors) {
  const sum = [0,0,0]
  for (let j=0; j<rings; j++) {
    const y = (j+.5)/rings, r = Math.sqrt(1-y*y)
    for (let i=0; i<sectors; i++) {
      const phi = 2*Math.PI*(i+.5)/sectors
      const rgb = shadeSurface({...m,light:[r*Math.cos(phi),y,r*Math.sin(phi)]})
      for (let k=0; k<3; k++) sum[k] += rgb[k]
    }
  }
  return sum.map(x => x*2*Math.PI/(rings*sectors))
}

test('hemispherical reflectance agrees with analytic white GGX and conserves energy', () => {
  near(energy(surface,512,1)[0],1-Math.log(2),2e-7)
  for (const [metal,roughness,y] of [[0,.5,1],[0,.65,.15],[.4,.6,.6],[1,.55,.3],[1,1,.05]]) {
    const rgb = energy({...surface,metal,roughness,color:[1,.8,.2],view:[Math.sqrt(1-y*y),y,0]},80,96)
    assert.ok(rgb.every(v => v > 0 && v <= 1), String(rgb))
  }
})

test('normal incidence and matched media, including grazing', () => {
  const normal = interfaceRay(ray)
  near(normal.fresnel,.04)
  assert.deepEqual(normal.reflected,up)
  assert.deepEqual(normal.refracted,ray.direction)
  assert.equal(normal.tir,false)
  const tangent = interfaceRay({...ray,direction:[1,0,0],iorTo:1})
  assert.equal(tangent.fresnel,0)
  assert.deepEqual(tangent.refracted,[1,0,0])
  assert.equal(interfaceRay({...ray,direction:[1,0,0]}).fresnel,1)
})

test('Snell, exact unpolarized Fresnel at Brewster angle, and reverse path', () => {
  const s = 3/Math.sqrt(13), c = 2/Math.sqrt(13)
  const a = interfaceRay({...ray,direction:[3,-2,0]})
  vectorNear(a.reflected,[s,c,0])
  vectorNear(a.refracted,[c,-s,0])
  near(a.fresnel,.5*(5/13)**2)
  const b = interfaceRay({...ray,direction:a.refracted.map(v => -v),iorFrom:1.5,iorTo:1})
  vectorNear(b.refracted,[-s,c,0])
  near(b.fresnel,a.fresnel)
  assert.deepEqual(a,interfaceRay({...ray,direction:[3,-2,0],normal:[0,-2,0]}))
})

test('stone to air on both sides of critical incidence and at extreme index scales', () => {
  const out = {...ray,iorFrom:2.42,iorTo:1}
  for (const delta of [-1e-8,1e-8]) {
    const x = 1/2.42+delta
    const a = interfaceRay({...out,direction:[x,Math.sqrt(1-x*x),0]})
    assert.equal(a.tir,delta>0)
    if (a.tir) {
      assert.equal(a.refracted,null)
      assert.equal(a.fresnel,1)
    } else {
      near(a.refracted[0],2.42*x)
      near(Math.hypot(...a.refracted),1)
      assert.ok(a.fresnel > .99 && a.fresnel < 1)
    }
  }
  for (const k of [Number.MIN_VALUE,1,1e307]) {
    const a = interfaceRay({...ray,direction:[1,-1,0],iorFrom:k,iorTo:2*k})
    near(a.refracted[0],Math.SQRT1_2/2)
  }
})

test('strict JSON, finite bounded parameters and nonzero directions', () => {
  const bad = [1,2,3]
  let reads = 0
  Object.defineProperty(bad,0,{get(){reads++; return 0}})
  for (const patch of [{normal:bad},{view:[0,0,0]},{light:[1,,0]},{color:[-1,0,0]},
    {metal:1.01},{roughness:'0'},{roughness:NaN},{other:true}]) {
    assert.throws(() => shadeSurface({...surface,...patch}), /optics/)
  }
  for (const patch of [{direction:bad},{iorFrom:0},{iorTo:Infinity},{normal:[0,0]}])
    assert.throws(() => interfaceRay({...ray,...patch}), /optics/)
  assert.throws(() => interfaceRay({...ray,get direction(){reads++; return up}}), /optics/)
  assert.equal(reads,0)
})
