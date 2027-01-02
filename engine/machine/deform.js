// Linear tetrahedron interpolation of solid.js displacements on a native
// 12-float RVP cloud. Cloud XYZ = (position in metres - origin) * scale.
// amplify is a display factor only. Input mesh must be conforming. On shared
// faces displacement is continuous but normals use the first matching cell.
function check(ok, message) {
  if (!ok) throw new RangeError('deformCloud: ' + message)
}

function field(obj, key) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  check(d?.enumerable && Object.hasOwn(d, 'value'), 'expected data property ' + key)
  return d.value
}

function list(a, min, max = min) {
  check(Array.isArray(a) && a.length >= min && a.length <= max &&
    Reflect.ownKeys(a).length === a.length + 1, 'invalid list length')
  return Array.from({length:a.length}, (_,i) => field(a,i))
}

function xyz(a) {
  const v = list(a, 3)
  check(v.every(Number.isFinite), 'expected finite XYZ')
  return v
}

const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a]
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cofactors = ([a,b,c]) => [cross(b,c),cross(c,a),cross(a,b)]
const peak = rows => Math.max(...rows.flat().map(Math.abs))

function prepare(raw, points, shifts, i) {
  const ids = list(raw,4)
  check(new Set(ids).size === 4 && ids.every(k=>Number.isInteger(k) && k>=0 && k<points.length),
    'bad node index at cell ' + i)
  const p = points[ids[0]], u = shifts[ids[0]]
  const edges = ids.slice(1).map(id => points[id].map((x,k)=>x-p[k]))
  const size = peak(edges)
  check(size > 0 && Number.isFinite(size), 'invalid rest size at cell ' + i)
  // Gradients of the three independent barycentric coordinates. Normalise
  // before taking cofactors to avoid cubing absolute scene dimensions.
  const basis = edges.map(v=>v.map(x=>x/size))
  const cof = cofactors(basis), det = dot(cof[0],basis[0])
  check(Math.abs(det)>1e-12, 'degenerate rest cell ' + i)
  const grad = cof.map(v=>v.map(x=>x/det/size))
  const du = ids.slice(1).map(id => shifts[id].map((x,k)=>x-u[k]))
  const F = [0,1,2].map(j=>[0,1,2].map(k=>Number(j===k)+
    du[0][j]*grad[0][k]+du[1][j]*grad[1][k]+du[2][j]*grad[2][k]))
  // F = I + grad(u). Cof(F) is det(F) times the inverse transpose. Its
  // positive scalar multiplier disappears when the normal is normalised.
  const norm = Math.max(1,peak(F))
  const J = F.map(v=>v.map(x=>x/norm))
  const normal = cofactors(J)
  check(dot(J[0],normal[0])>1e-12, 'collapsed or inverted cell ' + i + ', reduce amplify')
  // Only accommodate Float32 rounding at a boundary, never project or clamp
  // genuinely outside points into the tetrahedron.
  const eps = Math.min(1e-5, Math.max(1e-7, 2**-23 * peak(ids.map(id=>points[id])) *
    grad.reduce((sum,v)=>sum+Math.abs(v[0])+Math.abs(v[1])+Math.abs(v[2]),0)))
  return {p,u,du,grad,normal,eps}
}

export function deformCloud(cloud, solidConfig, result, options) {
  check(cloud instanceof Float32Array && cloud.length && !(cloud.length%12) &&
    cloud.length<=12e6, 'expected 1..1000000 native RVP points')
  check([solidConfig,result,options].every(v=>v && typeof v==='object' && !Array.isArray(v)),
    'expected geometry, solution and display options')
  check(Reflect.ownKeys(options).every(k=>['scale','origin','amplify'].includes(k)), 'unknown option')
  const scale=field(options,'scale'), origin=xyz(field(options,'origin'))
  const gain=Object.hasOwn(options,'amplify')?field(options,'amplify'):1
  check(scale>0 && Number.isFinite(scale) && gain>=0 && Number.isFinite(gain),
    'scale must be positive and amplify nonnegative')
  const nodes=list(field(solidConfig,'nodes'),4,128)
  const cells=list(field(solidConfig,'cells'),1,1024)
  check(cloud.length/12*cells.length<=32e6, 'point-cell budget exceeded')
  const points=nodes.map(v=>xyz(v).map((x,k)=>(x-origin[k])*scale))
  const shifts=list(field(result,'displacements'),nodes.length).map(v=>xyz(v).map(x=>x*gain*scale))
  check([...points,...shifts].every(v=>v.every(Number.isFinite)), 'coordinate overflow')
  const mesh=cells.map((cell,i)=>prepare(cell,points,shifts,i))
  check(cloud.every(Number.isFinite), 'nonfinite cloud value')
  const out=new Float32Array(cloud)
  const d=[0,0,0]
  for(let i=0;i<out.length;i+=12) {
    const n=[cloud[i+4],cloud[i+5],cloud[i+6]]
    let found=false
    for(const {p,u,du,grad,normal,eps} of mesh) {
      for(let k=0;k<3;k++) d[k]=cloud[i+k]-p[k]
      const a=dot(d,grad[0]), b=dot(d,grad[1]), c=dot(d,grad[2])
      if(!(a>=-eps && b>=-eps && c>=-eps && a+b+c<=1+eps)) continue
      const x=dot(normal[0],n),y=dot(normal[1],n),z=dot(normal[2],n)
      const length=Math.hypot(x,y,z)
      check(length>0 && Number.isFinite(length),'invalid transformed normal')
      if(gain) {
        for(let k=0;k<3;k++) {
          out[i+k]=cloud[i+k]+(u[k]+a*du[0][k]+b*du[1][k]+c*du[2][k])
          check(Number.isFinite(out[i+k]),'position exceeds Float32')
        }
        out[i+4]=x/length;out[i+5]=y/length;out[i+6]=z/length
      }
      found=true
      break
    }
    if(!found) throw new RangeError('deformCloud: point '+i/12+' outside rest mesh')
  }
  return out
}
