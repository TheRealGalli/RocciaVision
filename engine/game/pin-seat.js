// Fit at the current physical pose, in metres. Only parallel solid pins
// and through bores are supported. No mutation, projection of a visibly
// tilted shaft, or dependence on the broad-phase bounding radius.
const {abs,hypot,min,max}=Math
const positive=v=>Number.isFinite(v)&&v>0
const xyz=v=>v?.length===3&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&Number.isFinite(v[2])

function cylinder(part,solid){
  const g=part?.geometry
  if(!Number.isSafeInteger(part?.id)||!xyz(part.center)||
    (part.health!==undefined&&!positive(part.health))||
    g?.kind!=='cylinder'||!xyz(g.axis)||abs(hypot(...g.axis)-1)>1e-6||
    !positive(g.halfHeight)||!positive(g.radius)||
    (solid?g.innerRadius!==0:!positive(g.innerRadius)||g.innerRadius>=g.radius))
    throw RangeError(solid?'pinSeat: expected active solid cylinder':'pinSeat: expected active hollow cylinder')
  return g
}

// Radial and diametral clearances are nominal. The signed clearance is
// the smallest gap at this eccentricity if engaged. It remains meaningful
// as an insertion check for an axially separated pair, but fits requires
// actual engagement. Face-to-face contact alone has zero overlap.
export function pinSeat(pin,seat){
  const p=cylinder(pin,true),s=cylinder(seat,false)
  const [a,b,c]=p.axis,[u,v,w]=s.axis
  // Permit the round-off of independently composed float32 joint rows.
  if(hypot(b*w-c*v,c*u-a*w,a*v-b*u)>1e-7)
    throw RangeError('pinSeat: axes must be parallel or antiparallel')
  const k=1/hypot(u,v,w)
  const start=pin.center,end=seat.center
  const x=start[0]-end[0],y=start[1]-end[1],z=start[2]-end[2]
  const axial=abs(x*u+y*v+z*w)*k
  const offset=hypot(y*w-z*v,z*u-x*w,x*v-y*u)*k
  const radialClearance=s.innerRadius-p.radius,diametralClearance=2*radialClearance
  const remaining=radialClearance-offset,depth=p.halfHeight+s.halfHeight-axial
  if(!Number.isFinite(remaining)||!Number.isFinite(depth)||!Number.isFinite(diametralClearance))
    throw RangeError('pinSeat: geometry out of range')
  // Only cancel subtraction noise near an exact tangency. Components
  // parallel to the axis cannot affect the transverse distance and vice versa.
  const ex=max(abs(start[0]),abs(end[0])),ey=max(abs(start[1]),abs(end[1])),ez=max(abs(start[2]),abs(end[2]))
  const eps=8*Number.EPSILON
  const radialNoise=eps*max(p.radius,s.innerRadius,ex*max(abs(v),abs(w)),ey*max(abs(u),abs(w)),ez*max(abs(u),abs(v)))
  const axialNoise=eps*max(p.halfHeight,s.halfHeight,abs(ex*u),abs(ey*v),abs(ez*w))
  const clearance=abs(remaining)<=radialNoise?0:remaining
  const overlap=depth<=axialNoise?0:min(depth,2*p.halfHeight,2*s.halfHeight)
  return {pin:pin.id,seat:seat.id,radialClearance,diametralClearance,offset,clearance,overlap,
    fits:overlap>0&&clearance>=0}
}
