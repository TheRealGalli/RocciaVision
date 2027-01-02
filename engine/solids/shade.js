import {attenuate, boundary, maxInterfaces, minPath, rayLimit, reflectance,
  shadowFilter, surfaceEpsilon, through} from './dielectric.js'

// Studio materials. Input swatches are sRGB, every operation from
// here to the film transform uses scene-linear RGB, including the backdrop.
const PI = Math.PI
const EPS = 1e-5
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const mul = (a,k) => [a[0]*k,a[1]*k,a[2]*k]
const addScaled = (a,b,k) => [a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]]
const unit = a => mul(a,1/Math.sqrt(dot(a,a)))
const lambda = (a2,x) => Math.sqrt(a2+(1-a2)*x*x)
const fresnel = (f0,f) => f0+(1-f0)*f
const fifth = x => x*x*x*x*x

function linear(byte) {
  const x = byte/255
  return x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4
}

export function linearRGB(hex) {
  const n = parseInt(hex.slice(1),16)
  return [linear(n>>16),linear((n>>8)&255),linear(n&255)]
}

// A point on a circle perpendicular to n. Orthonormal construction with
// a signed denominator so the basis is stable at both poles.
function circle(n,r,angle,out) {
  const s = n[2] >= 0 ? 1 : -1
  const a = -1/(s+n[2]), b = n[0]*n[1]*a
  const x = r*Math.cos(angle), y = r*Math.sin(angle)
  out[0] = x*(1+s*n[0]*n[0]*a)+y*b
  out[1] = x*s*b+y*(s+n[1]*n[1]*a)
  out[2] = -x*s*n[0]-y*n[1]
}

// Sample visible GGX microfacets by stretching the view, sampling a
// spherical cap and unstretching the resulting half-vector.
function microfacet(n,v,nv,alpha,rng) {
  if (alpha === 0) return n
  const vh = unit(addScaled(mul(v,alpha),n,nv*(1-alpha)))
  const z = 1-rng()*(1+dot(n,vh))
  const h = [0,0,0]
  circle(n,Math.sqrt(Math.max(0,1-z*z)),2*PI*rng(),h)
  for (let i=0;i<3;i++) h[i] += vh[i]+z*n[i]
  const height = dot(n,h)*(1-alpha)
  for (let i=0;i<3;i++) h[i] = h[i]*alpha+n[i]*height
  return dot(h,h) > 1e-24 ? unit(h) : n
}

function material({color,roughness,metalness,emission,transmission=0,ior=1.5,absorption=[0,0,0]}) {
  const base = linearRGB(color), alpha = roughness*roughness
  const f0 = base.map(x => .04*(1-metalness)+metalness*x)
  const polish = metalness*Math.min(1,Math.max(0,(.18-alpha)/.09))
  return {base, alpha, f0, emission, polish, diffuse:(1-metalness)/PI, transmission, ior, absorption}
}

export function makeShader(scene,world) {
  const background = linearRGB(scene.background)
  const ambient = scene.ambient
  const lights = scene.lights.filter(l=>l.power>0).map(l => ({
    center:l.position, radius:l.radius, radiance:mul(linearRGB(l.color),l.power)
  }))
  const surfaces = scene.objects.map(o => material(scene.materials[o.material]))

  const glass=surfaces.some(s=>s.transmission>0)
  let remaining=rayLimit

  // These vectors have no live values between calls or across a bounce.
  // Reuse them for every emitter instead of allocating along each shadow ray.
  const l = [0,0,0], shadow = [0,0,0]
  function trace(origin,dir,rng,primary,medium=null,depth=0,strength=1) {
    if (glass && (strength<minPath || remaining--<=0)) return [0,0,0]
    const hit = world.hit(origin,dir,depth ? surfaceEpsilon(origin) : EPS,Infinity)
    if (!hit) return background.slice()
    const s = surfaces[hit.index]
    const {base,alpha,f0,emission,diffuse,polish} = s
    if (s.transmission && depth>=maxInterfaces) return [0,0,0]
    const v = mul(dir,-1)
    const signed = dot(v,hit.normal)
    const n = signed < 0 ? mul(hit.normal,-1) : hit.normal
    const crossing = s.transmission ? boundary(medium,s,hit.index,signed>=0) : null
    const mix = crossing?.mix??0, opaque=1-mix
    const before = crossing ? crossing.before : medium
    const from = before?.surface.ior??1, to = crossing?.after?.surface.ior??1
    const nv = Math.max(1e-6,dot(n,v))
    const start = addScaled(hit.point,n,EPS)
    const out = mul(base,ambient*opaque+emission)
    for (const {center,radius,radiance} of lights) {
      for (let c=0;c<3;c++) l[c] = center[c]-hit.point[c]
      const d2 = dot(l,l)
      if (d2 <= EPS*EPS) continue
      const inv = 1/Math.sqrt(d2)
      for (let c=0;c<3;c++) l[c] *= inv
      const nl = dot(n,l)
      if (nl <= 0) continue

      // Sample visibility on a facing disk. Bound shadow rays at that sample
      // so geometry behind the source cannot shadow the product.
      if (radius > 0) circle(l,radius*Math.sqrt(rng()),2*PI*rng(),shadow)
      else shadow[0] = shadow[1] = shadow[2] = 0
      for (let c=0;c<3;c++) shadow[c] += center[c]-start[c]
      const length = Math.sqrt(dot(shadow,shadow))
      let filter
      if (length > 2*EPS) {
        for (let c=0;c<3;c++) shadow[c] /= length
        if (glass) {
          filter=shadowFilter(world,surfaces,start,shadow,length,EPS,before)
          if (!filter) continue
        } else if (world.occluded(start,shadow,EPS,length-EPS)) continue
      }

      // Broaden the direct lobe by the emitter's angular radius. Integrating
      // this part approximately avoids rare bright pixels at low sample counts.
      const a2 = Math.min(1,Math.max(1e-4,alpha*alpha+.25*radius*radius/(d2+radius*radius)))
      const vl = dot(v,l)
      const vh = Math.sqrt(Math.max(1e-12,(1+vl)*.5))
      const nh = Math.min(1,(nl+nv)/(2*vh))
      const q = 1+(a2-1)*nh*nh
      const distribution = a2/(PI*q*q)
      const visibility = .5/(nl*lambda(a2,nv)+nv*lambda(a2,nl))
      let specular = nl*distribution*visibility
      if (polish > 0 && radius > 0) {
        // On polished metal resolve the disk around the mirror direction.
        // Approximate the projected GGX lobe by a normalized planar kernel
        // w / (pi * (w + x² + y²)²), with equal-area width at oblique views.
        // Integrate over the disk analytically, avoiding cancellation outside.
        const ratio = radius*radius/d2
        const disk = 2*ratio/((1+ratio)*(1+1/Math.sqrt(1+ratio)))
        const w = 4*Math.max(1e-4,alpha*alpha)*Math.max(.05,nv)
        const blend = polish*Math.min(1,Math.max(0,disk/w-.25))*Math.min(1,8*nl/nv)
        if (blend > 0) {
          const offset = Math.max(0,2*(1-(2*nv*nl-vl)))
          const delta = disk-offset-w
          const root = Math.sqrt(delta*delta+4*w*disk)
          const mass = delta < 0 ? 2*w*disk/(root*(root-delta)) : .5*(1+delta/root)
          specular += blend*(mass/(PI*ratio)-specular)
        }
      }
      const scale = 1/(d2+.01)
      const f = fifth(1-Math.min(1,vh))
      const glint = mix ? mix*specular*reflectance(vh,from,to) : 0
      for (let c=0;c<3;c++) {
        const F = fresnel(f0[c],f)
        const direct = nl*diffuse*base[c]*(1-F)+specular*F
        out[c] += radiance[c]*scale*(filter ? filter[c] : 1)*(opaque*direct+glint)
      }
    }

    // Deterministic Snell / reflection split. Trace the stronger branch
    // first so the shared ray budget favours the main optical path. Total
    // internal reflection only consumes one ray. A transparent crossing
    // preserves the opaque bounce for the subject behind the glass.
    if (crossing) {
      const cos = Math.min(1,Math.abs(signed))
      const F = reflectance(cos,from,to)
      const refract = () => {
        const w=mix*(1-F)
        if (strength*w<minPath || remaining<=0) return
        const d=through(dir,n,cos,from,to)
        if (!d) return
        const rgb=trace(hit.point,d,rng,primary,crossing.after,depth+1,strength*w)
        for (let c=0;c<3;c++) out[c]+=w*rgb[c]
      }
      const reflect = () => {
        const w=mix*F
        if (strength*w<minPath || remaining<=0) return
        const d=unit(addScaled(dir,n,2*cos))
        const rgb=trace(hit.point,d,rng,false,before,depth+1,strength*w)
        for (let c=0;c<3;c++) out[c]+=w*rgb[c]
      }
      if (F>.5) { reflect(); refract() }
      else { refract(); reflect() }
    }

    // One glossy opaque bounce. Visible-normal sampling cancels D and
    // leaves only the correlated Smith masking ratio G2/G1 and Fresnel.
    if (primary && opaque>0) {
      const h = microfacet(n,v,nv,alpha,rng)
      const vh = dot(v,h)
      const reflected = addScaled(dir,h,2*vh)
      const nl = dot(n,reflected)
      if (nl > 0 && vh > 0) {
        const a2 = alpha*alpha, gv = lambda(a2,nv)
        const weight = nl*(nv+gv)/(nl*gv+nv*lambda(a2,nl))
        const incoming = trace(start,reflected,rng,false,before,depth,strength*opaque)
        const f = fifth(1-Math.min(1,vh))
        for (let c=0;c<3;c++) out[c] += opaque*incoming[c]*fresnel(f0[c],f)*weight
      }
    }
    return before ? attenuate(out,before,hit.t) : out
  }
  return (origin,dir,rng) => {
    remaining=rayLimit
    return trace(origin,dir,rng,true)
  }
}
