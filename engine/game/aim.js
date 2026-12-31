// Spatial order for active aim centres. One scratch area per measured pose,
// shared by all observers. No reference to an actor, part or prior pose is
// kept in the tree. Never reorder the physical spheres or the native RVP.
const {min,max}=Math
const leafSize=16
const spread=new Uint32Array(256)
for(let n=1;n<256;n++)spread[n]=(spread[n>>>1]<<3)|(n&1)
export function createAimIndex(){
  let capacity=0,count=0,used=0,ready=false,valid=false,previous=0
  let data,order,partAt,sphereAt,ids,scratch,keys
  let ox,oy,oz,scale
  const offsets=new Uint16Array(256)
  const nodes=[],stack=[]
  const index={begin,prepare,nodes,stack,data,order,partAt,sphereAt}
  function begin(size,x0,y0,z0,x1,y1,z1){
    count=size
    ox=x0;oy=y0;oz=z0
    const side=max(x1-x0,y1-y0,z1-z0)
    scale=side>0?255/side:0
    ready=false
  }

  // Quantization is only for locality. Interleave 8 bits per axis into a
  // Morton key, then make three stable byte passes. Distances, contents
  // and bounds are still computed from the original double coordinates.
  function reorder(){
    for(let i=0;i<count;i++){
      const k=i*4
      keys[i]=spread[((data[k]-ox)*scale)|0]|
        (spread[((data[k+1]-oy)*scale)|0]<<1)|(spread[((data[k+2]-oz)*scale)|0]<<2)
      order[i]=i
    }
    for(let shift=0;shift<24;shift+=8){
      offsets.fill(0)
      for(let i=0;i<count;i++)offsets[(keys[i]>>>shift)&255]++
      let sum=0
      for(let i=0;i<256;i++){
        const n=offsets[i]
        offsets[i]=sum;sum+=n
      }
      for(let i=0;i<count;i++){
        const row=order[i]
        scratch[offsets[(keys[row]>>>shift)&255]++]=row
      }
      const swap=order
      order=scratch;scratch=swap
    }
    index.order=order
  }

  function bounds(node,low,high){
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity,r2=0
    let id=Infinity,first=Infinity
    for(let i=low;i<high;i++){
      const row=order[i],k=row*4,x=data[k],y=data[k+1],z=data[k+2]
      x0=min(x0,x);y0=min(y0,y);z0=min(z0,z)
      x1=max(x1,x);y1=max(y1,y);z1=max(z1,z)
      r2=max(r2,data[k+3])
      if(ids[row]<id||ids[row]===id&&row<first){id=ids[row];first=row}
    }
    node.x0=x0;node.y0=y0;node.z0=z0
    node.x1=x1;node.y1=y1;node.z1=z1
    node.r2=r2;node.id=id;node.first=first
  }
  function build(low,high){
    const node=nodes[used]??={low:0,high:0,x0:0,x1:0,y0:0,y1:0,z0:0,z1:0,r2:0,
      left:null,right:null,id:0,first:0}
    used++
    node.low=low;node.high=high
    if(high-low<=leafSize){
      node.left=node.right=null
      return node
    }
    const cut=(low+high)>>>1
    node.left=build(low,cut)
    node.right=build(cut,high)
    return node
  }
  // Bottom-up bounds preserve accuracy when joints swing, scale, swap
  // places or disappear. An unchanged pose can reuse the previous fit.
  function refit(){
    let scatter=0
    for(let i=used-1;i>=0;i--){
      const n=nodes[i],l=n.left,r=n.right
      if(!l){
        bounds(n,n.low,n.high)
        const x=n.x1-n.x0,y=n.y1-n.y0,z=n.z1-n.z0
        scatter+=(n.high-n.low)*(x*x+y*y+z*z)
        continue
      }
      n.x0=min(l.x0,r.x0);n.x1=max(l.x1,r.x1)
      n.y0=min(l.y0,r.y0);n.y1=max(l.y1,r.y1)
      n.z0=min(l.z0,r.z0);n.z1=max(l.z1,r.z1)
      n.r2=max(l.r2,r.r2)
      const first=l.id<r.id||l.id===r.id&&l.first<r.first?l:r
      n.id=first.id;n.first=first.first
    }
    // A heavily rearranged rig can be correct yet expensive to query.
    // Compare the weighted mean squared leaf diagonal to the root, so a
    // uniform change of scale or position alone cannot trigger a rebuild.
    const root=nodes[0],x=root.x1-root.x0,y=root.y1-root.y0,z=root.z1-root.z0
    return scatter>count*.2*(x*x+y*y+z*z)
  }
  function prepare(parts){
    if(ready)return valid
    ready=true
    valid=false
    if(capacity<count){
      capacity=2**Math.ceil(Math.log2(count))
      index.order=order=new Uint16Array(capacity)
      scratch=new Uint16Array(capacity)
      keys=new Uint32Array(capacity)
      index.data=data=new Float64Array(4*capacity)
      ids=new Float64Array(capacity)
      index.partAt=partAt=new Uint32Array(capacity)
      index.sphereAt=sphereAt=new Uint16Array(capacity)
    }
    let row=0,changed=false
    const rebuild=previous!==count
    previous=0
    for(let id=0;id<parts.length;id++){
      const part=parts[id]
      if(part.health<=0)continue
      if(!Number.isSafeInteger(part.id))return false
      const list=part.spheres
      for(let j=0;j<(list?list.length:1);j++){
        const s=list?list[j]:part,q=s.center,k=4*row,r2=s.radius*s.radius
        if(!(r2>0)||!Number.isFinite(r2)||row>=count)return false
        if(!changed&&(ids[row]!==part.id||data[k]!==q[0]||data[k+1]!==q[1]||data[k+2]!==q[2]||data[k+3]!==r2))changed=true
        ids[row]=part.id
        data[k]=q[0];data[k+1]=q[1];data[k+2]=q[2];data[k+3]=r2
        partAt[row]=id;sphereAt[row]=j
        row++
      }
    }
    if(row!==count)return false
    if(rebuild){
      used=0
      build(0,count)
    }
    if(rebuild||changed&&refit()){
      reorder()
      refit()
    }
    previous=count
    valid=true
    return true
  }
  return index
}
