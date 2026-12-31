// Orthographic light map for static metric architecture. A texel is a ray
// through the XZ plane with height as its parameter. Store its highest solid
// intersection in metres. Only geometry revisions require a new rasterization.
export const SUN_SIDE=256
export const SUN_FLOATS=8+SUN_SIDE*SUN_SIDE
function sameBounds(a,b){
  if(a.length!==b.length)return false
  for(let i=0;i<a.length;i++){
    if(a[i]===b[i])continue
    for(let k=0;k<3;k++){
      if(a[i].min[k]!==b[i].min[k]||a[i].max[k]!==b[i].max[k])return false
    }
  }
  return true
}

export function createSunMap(settings,lighting){
  if(settings===undefined)return null
  const d=lighting?.directional?.direction
  if(!settings||typeof settings!=='object'||Array.isArray(settings)||!Array.isArray(d)||
    d.length!==3||!d.every(Number.isFinite)||d[1]<=0||Math.hypot(d[0],d[2])>6*d[1])
    throw RangeError('shadows need an upward light direction, slope <= 6')
  const {center=[0,0],span=24,strength=.9}=settings
  if(!Array.isArray(center)||center.length!==2||!center.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000)||
    !Number.isFinite(span)||span<1||span>1000||!Number.isFinite(strength)||strength<0||strength>1)
    throw RangeError('shadow center, span or strength')
  const n=SUN_SIDE,step=span/n,dx=d[0]/d[1],dz=d[2]/d[1]
  const x0=center[0]-(n-1)*step/2,z0=center[1]-(n-1)*step/2
  const data=new Float32Array(SUN_FLOATS)
  data.set([x0,z0,step,strength,dx,dz,0,0])
  // Cache only one static layer. Repeated edits to the same objects then
  // redraw just those objects, even when a jamb disappears or changes ID.
  let previous,sample,base,fixed
  const xLo=new Float64Array(n),xHi=new Float64Array(n)
  function raster(boxes,skip){
    for(const box of boxes){
      if(skip?.has(box))continue
      const {min:a,max:b}=box
      const xMin=Math.max(0,Math.ceil((a[0]-Math.max(dx*a[1],dx*b[1])-x0)/step))
      const xMax=Math.min(n-1,Math.floor((b[0]-Math.min(dx*a[1],dx*b[1])-x0)/step))
      const zMin=Math.max(0,Math.ceil((a[2]-Math.max(dz*a[1],dz*b[1])-z0)/step))
      const zMax=Math.min(n-1,Math.floor((b[2]-Math.min(dz*a[1],dz*b[1])-z0)/step))
      if(xMax<xMin||zMax<zMin)continue
      if(dx!==0)for(let i=xMin;i<=xMax;i++){
        const x=x0+i*step,p=(a[0]-x)/dx,q=(b[0]-x)/dx
        xLo[i]=Math.min(p,q);xHi[i]=Math.max(p,q)
      }
      for(let j=zMin;j<=zMax;j++){
        const z=z0+j*step
        let lo=a[1],hi=b[1]
        if(dz!==0){
          const p=(a[2]-z)/dz,q=(b[2]-z)/dz
          lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q))
        }
        if(lo>hi)continue
        for(let i=xMin,k=8+j*n+i;i<=xMax;i++,k++){
          if(hi<=data[k])continue
          let top=hi
          if(dx!==0){
            top=Math.min(top,xHi[i])
            if(top<lo||top<xLo[i])continue
          }
          if(top>data[k])data[k]=top
        }
      }
    }
  }
  return map=>{
    if(map===previous&&sample)return sample
    if(sample&&sameBounds(previous.boxes,map.boxes)){
      previous=map
      return sample
    }
    if(!sample){
      data.fill(-1e9,8)
      raster(map.boxes)
    }else{
      const current=new Set(map.boxes)
      let rebuild=!fixed
      if(fixed)for(const box of fixed)if(!current.has(box)){rebuild=true;break}
      if(rebuild){
        fixed=new Set(previous.boxes.filter(box=>current.has(box)))
        data.fill(-1e9,8)
        raster(fixed)
        base??=new Float32Array(SUN_FLOATS-8)
        base.set(data.subarray(8))
      }else data.set(base,8)
      raster(map.boxes,fixed)
    }
    previous=map
    // Borrowed until next update. New identity requests just one GPU upload.
    return sample={data}
  }
}
