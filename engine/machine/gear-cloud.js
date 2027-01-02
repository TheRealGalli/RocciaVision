// Polar extrusion of the polygonal flanks produced by gearMesh. Right-handed
// XYZ, +Z shaft, SI except for scale (cloud units/metre). No mesh export.
const tau = 2 * Math.PI
const finite = Number.isFinite
function check(ok, message) {
  if (!ok) throw new RangeError('gearCloud: ' + message)
}
function data(object, key) {
  const d = Object.getOwnPropertyDescriptor(object, key)
  check(d?.enumerable && Object.hasOwn(d, 'value'), 'expected data property ' + key)
  return d.value
}

// Cumulative areas of two end caps, outer walls, and circular bore. Each cap
// wedge is a triangle minus a circular sector. Radial joins have walls only.
function wheel(profile, angle, center, bore, thickness, scale) {
  check(Array.isArray(profile) && profile.length >= 4 && profile.length <= 12000, 'expected a closed profile of 4..12000 vertices')
  check(finite(angle) && finite(bore) && bore >= 0, 'invalid phase or bore radius')
  const edges = []
  let face = 0, perimeter = 0, winding = 0, x, y, x0, y0
  for (let i=0; i<profile.length; i++) {
    const point = data(profile, i)
    check(Array.isArray(point) && point.length === 2, 'expected XY profile')
    const X = data(point, 0), Y = data(point, 1)
    check(finite(X) && finite(Y), 'nonfinite vertex')
    const radius = Math.hypot(X, Y)
    check(radius > bore && (Math.abs(center)+radius)*scale <= 900, 'invalid bore or profile exceeds RVP bounds')
    if (i===0) {
      x0=x=X; y0=y=Y
      continue
    }
    const dx=X-x, dy=Y-y, length=Math.hypot(dx,dy)
    check(length>0, 'zero length edge')
    const t=Math.max(0, Math.min(1, -(x*dx+y*dy)/(length*length)))
    check(Math.hypot(x+t*dx,y+t*dy)>bore, 'bore intersects edge')
    const cross=x*Y-y*X, delta=Math.atan2(cross, x*X+y*Y)
    check(delta >= -1e-13 && delta < Math.PI, 'expected CCW polar profile')
    winding+=delta
    const area=delta>1e-13 ? (cross-bore*bore*delta)/2 : 0
    check(area>=0 && finite(area), 'invalid face area')
    face+=area; perimeter+=length
    edges.push({x,y,dx,dy,length,cross,area,face,perimeter})
    x=X; y=Y
  }
  check(x===x0 && y===y0 && Math.abs(winding-tau)<1e-9, 'expected one closed turn')
  const outside=2*face+perimeter*thickness
  const total=outside+tau*bore*thickness
  check(face>0 && finite(total) && outside>2*face && (!bore || total>outside), 'area outside numeric range')
  return {edges, center, bore, face, outside, total, c:Math.cos(angle), s:Math.sin(angle)}
}

function edgeAt(edges, key, target) {
  let lo=0, hi=edges.length-1
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(edges[mid][key]<=target)lo=mid+1
    else hi=mid
  }
  return edges[lo]
}

// Invert the area swept from the first vertex to the fraction t along the
// edge. The bore lies inside every wedge, so this is strictly increasing.
function parameter(e, bore, area) {
  if (!bore) return area/e.area
  const aa=e.x*e.x+e.y*e.y, ad=e.x*e.dx+e.y*e.dy
  let lo=0, hi=1
  for(let k=0;k<25;k++){
    const t=(lo+hi)/2, cross=t*e.cross
    if(cross-bore*bore*Math.atan2(cross,aa+t*ad)<2*area)lo=t
    else hi=t
  }
  return (lo+hi)/2
}

// Halton samples address global surface area and the remaining local
// coordinate. Their indices are independent of point count and gear phase.
function radical(i, base) {
  let sum=0, weight=1/base
  while(i){
    sum+=weight*(i%base)
    i=Math.floor(i/base)
    weight/=base
  }
  return sum
}

/** RVP rows, part 1 gold and part 2 silver. Bore values are radii in m.
 * Both angleA/B are already applied around ±centerDistance/2 on the X axis.
 * Subsequent rotor playback uses angle differences about these same pivots.
 */
export function gearCloud(mesh, options) {
  check(mesh && typeof mesh==='object' && !Array.isArray(mesh), 'expected gearMesh result')
  const keys=['count','thickness','boreA','boreB','scale']
  check(options && typeof options==='object' && !Array.isArray(options) &&
    Reflect.ownKeys(options).every(k=>keys.includes(k)), 'invalid options')
  const [count,h,a,b,scale]=keys.map(k=>data(options,k))
  check(Number.isInteger(count) && count>=100 && count<=1_000_000, 'count must be 100..1000000')
  const distance=data(mesh,'centerDistance')
  check(finite(distance), 'invalid centerDistance')
  const offset=distance/2
  check(finite(offset) && offset>0 && finite(scale) && scale>0 && finite(h) && h>0 &&
    Math.fround(h*scale/2)>0 && h*scale/2<=900 && Math.fround(offset*scale)>0, 'invalid thickness, scale or centerDistance')
  const A=wheel(data(mesh,'profileA'),data(mesh,'angleA'),-offset,a,h,scale)
  const B=wheel(data(mesh,'profileB'),data(mesh,'angleB'),offset,b,h,scale)
  const rows=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    const u=radical(i+1,2), v=radical(i+1,3)
    const area=u*(A.total+B.total)
    // Keep both IDs even in the smallest prefix of a very unequal pair.
    const g=i===0?A:i===1?B:area<A.total?A:B
    const p=i<2?u*g.total:g===A?area:area-A.total
    const {bore,edges,face,c,s,center}=g
    let x,y,z,nx=0,ny=0,nz=0
    if(p<2*face){
      nz=p<face?1:-1
      z=nz*h/2
      const target=nz===1?p:p-face
      const e=edgeAt(edges,'face',target)
      const t=parameter(e,bore,e.area-(e.face-target))
      x=e.x+t*e.dx; y=e.y+t*e.dy
      const k=Math.sqrt(v+(1-v)*(bore*bore)/(x*x+y*y))
      x*=k; y*=k
    }else if(p<g.outside){
      const target=(p-2*face)/h
      const e=edgeAt(edges,'perimeter',target)
      const t=1-(e.perimeter-target)/e.length
      x=e.x+t*e.dx; y=e.y+t*e.dy; z=(v-.5)*h
      nx=e.dy/e.length; ny=-e.dx/e.length
    }else{
      const angle=(p-g.outside)/(h*bore)
      nx=-Math.cos(angle); ny=-Math.sin(angle)
      x=-nx*bore; y=-ny*bore; z=(v-.5)*h
    }
    const j=i*12
    rows[j]=(center+c*x-s*y)*scale
    rows[j+1]=(s*x+c*y)*scale
    rows[j+2]=z*scale; rows[j+3]=1
    rows[j+4]=c*nx-s*ny; rows[j+5]=s*nx+c*ny; rows[j+6]=nz
    rows[j+7]=.91; rows[j+8]=g===A?1:.79; rows[j+9]=g===A?.66:.85
    rows[j+10]=g===A?.23:.91; rows[j+11]=g===A?1:2
  }
  return rows
}
