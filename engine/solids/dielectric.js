// Smooth, isotropic dielectric interfaces. All lengths are in scene units.
// Rays start on the exact boundary. Reject self hits in the parameter interval
// instead of moving the starting point and shortening the absorbing column.
export const maxInterfaces = 12
export const minPath = 1e-7
export const rayLimit = 64
export function surfaceEpsilon(p) {
  return Math.max(1e-9,64*Number.EPSILON*Math.max(Math.abs(p[0]),Math.abs(p[1]),Math.abs(p[2])))
}

// Unpolarized exact Fresnel. n is oriented against the incident direction.
// Equal indices require a special case to avoid 0/0 at grazing incidence.
export function reflectance(cos,from,to) {
  if (from===to) return 0
  const i=Math.max(0,Math.min(1,cos))
  const sin2=(from/to)**2*(1-i*i)
  if (sin2>=1) return 1
  const t=Math.sqrt(1-sin2)
  const s=(from*i-to*t)/(from*i+to*t)
  const p=(to*i-from*t)/(to*i+from*t)
  return .5*(s*s+p*p)
}

export function through(d,n,cos,from,to) {
  if (from===to) return d
  const i=Math.max(0,Math.min(1,cos)), eta=from/to
  const sin2=eta*eta*(1-i*i)
  if (sin2>=1) return null
  const k=eta*i-Math.sqrt(1-sin2)
  const x=eta*d[0]+k*n[0], y=eta*d[1]+k*n[1], z=eta*d[2]+k*n[2]
  const inv=1/Math.sqrt(x*x+y*y+z*z)
  return [x*inv,y*inv,z*inv]
}

// Persistent stack. A reflected ray stays in the incident medium. A ray
// transmitted across a nested shell sees the enclosing medium on exit.
// A first back face also handles a camera inside a single solid.
export function boundary(medium,surface,index,entering) {
  if (entering) {
    return {before:medium,after:{surface,index,parent:medium},mix:surface.transmission}
  }
  const before=medium?.index===index ? medium : {surface,index,parent:medium}
  return {before,after:before.parent,mix:1}
}

export function attenuate(rgb,medium,distance) {
  if (medium) {
    const k=medium.surface.absorption
    for (let c=0;c<3;c++) if (k[c]>0) rgb[c]*=Math.exp(-k[c]*distance)
  }
  return rgb
}

// Straight visibility approximation, without caustics. Use the external
// angle on both faces so parallel glass casts no artificial TIR silhouette.
// A blocked path or an exhausted crossing budget gives no direct light.
export function shadowFilter(world,surfaces,origin,dir,length,min,medium) {
  const filter=[1,1,1]
  let start=min,prev=0
  for (let i=0;i<=maxInterfaces;i++) {
    const hit=world.hit(origin,dir,start,length-min)
    if (!hit) return attenuate(filter,medium,length-prev)
    const s=surfaces[hit.index]
    if (!s.transmission || i===maxInterfaces) return null
    const n=hit.normal, cos=-(dir[0]*n[0]+dir[1]*n[1]+dir[2]*n[2])
    const {before,after,mix}=boundary(medium,s,hit.index,cos>=0)
    const a=before?.surface.ior??1,b=after?.surface.ior??1
    const weight=mix*(1-reflectance(Math.abs(cos),Math.min(a,b),Math.max(a,b)))
    attenuate(filter,before,hit.t-prev)
    for (let c=0;c<3;c++) filter[c]*=weight
    if (Math.max(...filter)<minPath) return null
    medium=after
    prev=hit.t
    start=prev+surfaceEpsilon(hit.point)
  }
  return null
}
