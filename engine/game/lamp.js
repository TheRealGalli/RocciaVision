// Omnidirectional depth for static metric boxes, in metres. Face order is
// +X,-X,+Y,-Y,+Z,-Z. The next two cyclic axes supply U,V, with no flips.
// Each ray has dominant component +/-1, so t is max(abs(hit - lamp)).
export const LAMP_SIDE=96
export const LAMP_FLOATS=6*LAMP_SIDE**2
const n=LAMP_SIDE, empty=1e9
const inverse=new Float64Array(n),squared=new Float64Array(n)
// The resolution is even, so a texel centre never lies on a secondary axis.
for(let i=0;i<n;i++){
  const u=2*(i+.5)/n-1
  inverse[i]=1/u
  squared[i]=u*u
}

function check(points){
  if(!Array.isArray(points)||points.length>2)throw RangeError('lamp: expected up to two points')
  let enabled=false
  for(const light of points){
    const strength=light?.shadow===undefined?0:light.shadow
    if(!Number.isFinite(strength)||strength<0||strength>1)throw RangeError('lamp: shadow must be 0..1')
    if(!strength)continue
    enabled=true
    const {position:p,radius=4}=light
    if(!p||p.length!==3)throw RangeError('lamp: position')
    for(let i=0;i<3;i++)if(!Number.isFinite(p[i])||Math.abs(p[i])>1e6)throw RangeError('lamp: position')
    if(!Number.isFinite(radius)||radius<.001||radius>1e6)throw RangeError('lamp: radius')
  }
  return enabled
}

// Camera-independent cache key. Reject the boxes outside the light sphere
// and clip extents to the enclosing cube before comparing metric revisions.
// Keep numeric bounds, never a reference to a scene or to its visual models.
function collect(boxes,p,radius,out){
  let count=0
  next: for(const box of boxes){
    const lo=box.min,hi=box.max
    let d2=0
    for(let k=0;k<3;k++){
      const a=lo[k]-p[k],b=hi[k]-p[k]
      if(a>radius||b< -radius)continue next
      const d=Math.max(0,a,-b)
      d2+=d*d
      out[count+k]=Math.max(-radius,a)
      out[count+k+3]=Math.min(radius,b)
    }
    if(d2<=radius*radius)count+=6
  }
  out.length=count
}
function sameBounds(a,b){
  if(a.length!==b.length)return false
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false
  return true
}

function raster(data,bounds,radius,uLo,uHi){
  const limit=radius*radius
  data.fill(empty)
  for(let b=0;b<bounds.length;b+=6){
    if(bounds[b]<0&&bounds[b+1]<0&&bounds[b+2]<0&&
       bounds[b+3]>0&&bounds[b+4]>0&&bounds[b+5]>0){
      data.fill(0)
      return
    }
    for(let face=0;face<6;face++){
      const axis=face>>1,u=b+(axis+1)%3,v=b+(axis+2)%3
      const near=Math.max(0,face&1?-bounds[b+axis+3]:bounds[b+axis])
      const far=face&1?-bounds[b+axis]:bounds[b+axis+3]
      // An interval ending at zero leaves the surface, and never enters it.
      if(far<=0||bounds[u]>far||bounds[u+3]< -far||bounds[v]>far||bounds[v+3]< -far)continue
      // Intersect the horizontal slab once per column. For a small solid
      // only the projected column range needs to be visited in each row.
      let first=n,last=-1
      for(let i=0;i<n;i++){
        const a=bounds[u]*inverse[i],z=bounds[u+3]*inverse[i]
        const lo=Math.max(near,Math.min(a,z)),hi=Math.min(far,Math.max(a,z))
        uLo[i]=lo;uHi[i]=hi
        if(hi>0&&lo<=hi){
          if(i<first)first=i
          last=i
        }
      }
      if(last<first)continue
      for(let j=0;j<n;j++){
        const a=bounds[v]*inverse[j],z=bounds[v+3]*inverse[j]
        const lo=Math.max(near,Math.min(a,z)),hi=Math.min(far,Math.max(a,z))
        if(hi<=0||lo>hi)continue
        const norm2=1+squared[j]
        for(let i=first,k=(face*n+j)*n+first;i<=last;i++,k++){
          const enter=Math.max(lo,uLo[i])
          if(enter>=data[k]||uHi[i]<=0||enter>uHi[i]||enter>hi)continue
          if(enter*enter*(norm2+squared[i])<=limit)data[k]=enter
        }
      }
    }
  }
}

function cache(){
  const data=new Float32Array(LAMP_FLOATS),uLo=new Float64Array(n),uHi=new Float64Array(n)
  let previous,sample,bounds=[],staging=[]
  return (boxes,light)=>{
    const {position:p,radius=4}=light
    const old=sample?.position
    const moved=!old||radius!==sample.radius||old[0]!==p[0]||old[1]!==p[1]||old[2]!==p[2]
    if(!moved&&boxes===previous)return sample
    collect(boxes,p,radius,staging)
    // createMap publishes immutable arrays. Also accept mutable test or tool
    // input, where identity alone is not evidence that the bounds are intact.
    previous=Object.isFrozen(boxes)?boxes:undefined
    if(!moved&&sameBounds(staging,bounds))return sample
    const spare=bounds
    bounds=staging;staging=spare
    raster(data,bounds,radius,uLo,uHi)
    return sample={data,position:[p[0],p[1],p[2]],radius}
  }
}

// Returns null if initially disabled. Otherwise call bake(map.current).
// A new record identity requests one upload. Its Float32Array is borrowed
// until the next geometry/position change. At most two depth arrays exist.
// Live scenes may start without any lamps. Pass the current lighting
// alongside the map to track additions, removals and anchored motion.
export function createLampMaps(lighting,{live=false}={}){
  if(!check(lighting?.points??[])&&!live)return null
  const caches=[null,null]
  let result
  return (snapshot,current=lighting)=>{
    const points=current?.points
    if(!points||!check(points))return null
    const boxes=snapshot?.boxes
    if(!Array.isArray(boxes)||boxes.length>1024)throw RangeError('lamp: expected a metric map snapshot')
    let a=null,b=null
    if(points[0]?.shadow>0)a=(caches[0]??=cache())(boxes,points[0])
    if(points[1]?.shadow>0)b=(caches[1]??=cache())(boxes,points[1])
    if(result&&result[0]===a&&result[1]===b)return result
    return result=[a,b]
  }
}
