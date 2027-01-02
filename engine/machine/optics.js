// Isotropic optics. Right-handed XYZ, +Y up. Directions are normalized here.
// Inputs are plain JSON data, including the three entries of each vector.
const surfaceKeys = ['normal','view','light','color','roughness','metal']
const rayKeys = ['direction','normal','iorFrom','iorTo']
const finite = Number.isFinite
const unit = x => finite(x) && x >= 0 && x <= 1
const clamp = x => Math.min(1, Math.max(0, x))
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]

function data(o,k) {
  const d = Object.getOwnPropertyDescriptor(o,k)
  return d?.enumerable && Object.hasOwn(d,'value')
}

function record(o,keys) {
  if (!o || typeof o !== 'object' || ![Object.prototype,null].includes(Object.getPrototypeOf(o)) ||
      Reflect.ownKeys(o).length !== keys.length || !keys.every(k => data(o,k))) {
    throw new TypeError('optics: expected JSON fields ' + keys.join(', '))
  }
}

function triple(a,name) {
  if (!Array.isArray(a) || Object.getPrototypeOf(a) !== Array.prototype || a.length !== 3 ||
      Reflect.ownKeys(a).length !== 4 || ![0,1,2].every(k => data(a,k) && finite(a[k]))) {
    throw new TypeError('optics: ' + name + ' needs three finite numbers')
  }
  return a
}

function normalize(x,y,z) {
  const m = Math.max(Math.abs(x),Math.abs(y),Math.abs(z))
  if (!m) throw new RangeError('optics: zero direction')
  x /= m; y /= m; z /= m
  const length = Math.hypot(x,y,z)
  return [x/length+0,y/length+0,z/length+0]
}

function vector(a,name) {
  triple(a,name)
  if (!(a[0] || a[1] || a[2])) throw new RangeError('optics: ' + name + ' cannot be zero')
  return normalize(a[0],a[1],a[2])
}

// Separable Smith GGX, with the 2*cosine factor cancelled analytically.
const smithDen = (c,a2) => c + Math.sqrt(a2 + (1-a2)*c*c)

// view and light point away from the surface. Linear RGB, metal and perceptual
// roughness in [0,1]. Unit directional irradiance (1 W/m² normal to the beam).
// Returns unclipped outgoing radiance in W/(m² sr), including N·L.
export function shadeSurface(input) {
  record(input,surfaceKeys)
  const {color,roughness,metal} = input
  const n = vector(input.normal,'normal')
  const v = vector(input.view,'view'), l = vector(input.light,'light')
  if (!triple(color,'color').every(unit) || !unit(roughness) || !unit(metal))
    throw new RangeError('optics: color, roughness and metal must be in [0,1]')
  const nv = clamp(dot(n,v)), nl = clamp(dot(n,l))
  if (!nv || !nl) return [0,0,0]

  const h = normalize(v[0]+l[0],v[1]+l[1],v[2]+l[2])
  const nh = clamp(dot(n,h)), vh = clamp((dot(v,h)+dot(l,h))/2)
  // A finite lobe replaces the delta at zero roughness. The cross product
  // avoids loss of precision in 1-(N·H)² at the peak.
  const a2 = Math.max(1e-6, roughness ** 4)
  const nhCross = cross(n,h)
  const d = dot(nhCross,nhCross) + a2*nh*nh
  const spec = a2 / (Math.PI*d*d*smithDen(nv,a2)*smithDen(nl,a2))
  const grazing = (1-vh)**5
  // Lambertian base pays Schlick transmission on both entry and exit.
  const diffuse = (1-metal)*(1-(1-nl)**5)*(1-(1-nv)**5)/Math.PI
  return color.map(c => {
    const f0 = .04*(1-metal) + c*metal
    const f = f0 + (1-f0)*grazing
    return nl*(f*spec + c*diffuse*(1-f0)**2)
  })
}

// direction points INTO a lossless dielectric interface. Either normal sign
// is accepted, indices are dimensionless and given in travel order.
// fresnel is unpolarized power reflectance. Total internal reflection (tir)
// has no transmitted ray. No Schlick approximation is used at this interface.
export function interfaceRay(input) {
  record(input,rayKeys)
  const {iorFrom,iorTo} = input
  if (!finite(iorFrom) || !finite(iorTo) || iorFrom <= 0 || iorTo <= 0)
    throw new RangeError('optics: iorFrom and iorTo must be positive finite indices')
  const i = vector(input.direction,'direction'), n = vector(input.normal,'normal')
  if (dot(i,n) > 0) for (let k=0; k<3; k++) n[k] = -n[k]
  const ci = clamp(-dot(i,n))
  const reflected = normalize(i[0]+2*ci*n[0], i[1]+2*ci*n[1], i[2]+2*ci*n[2])
  if (iorFrom === iorTo) return {reflected,refracted:i,fresnel:0,tir:false}

  // The cross product retains small incidence angles even when ci rounds to 1.
  const plane = cross(i,n)
  const si = Math.min(1,Math.hypot(...plane))
  const scale = Math.max(iorFrom,iorTo), a = iorFrom/scale, b = iorTo/scale
  const st = si === 0 ? 0 : si*a/b
  if (st > 1) return {reflected,refracted:null,fresnel:1,tir:true}
  const ct = Math.sqrt((1-st)*(1+st))
  const tangent = cross(n,plane)
  const transmitted = tangent.map((t,k) => (si ? t/si*st : 0) - ct*n[k])
  const refracted = normalize(...transmitted)
  if (!ci || !ct) return {reflected,refracted,fresnel:1,tir:false}
  const rs = (a*ci-b*ct)/(a*ci+b*ct)
  const rp = (b*ci-a*ct)/(b*ci+a*ct)
  return {reflected,refracted,fresnel:clamp((rs*rs+rp*rp)/2),tir:false}
}
