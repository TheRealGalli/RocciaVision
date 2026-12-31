// Validation shared by the CLI and MCP before any Blender process is started.
const cross=([x,y],[a,b],[u,v])=>(a-x)*(v-y)-(b-y)*(u-x)
const difference=(a,b)=>a.map((v,i)=>v-b[i])
const length=a=>Math.hypot(...a)
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const fail=(id,msg)=>{throw Error('scene_set: '+id+' '+msg)}
function intersects(a,b,c,d){
  // Include tangencies and collinear edge overlap, excluding adjacent edges in the caller.
  for(let i=0;i<2;i++)if(Math.max(a[i],b[i])<Math.min(c[i],d[i])||
    Math.max(c[i],d[i])<Math.min(a[i],b[i]))return false
  return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0
}
function polygon(p,id){
  if(p.length<3)fail(id,'profile needs three or more points')
  const n=p.length
  let area=0
  for(let i=0;i<n;i++){
    const a=p[i],b=p[(i+1)%n],c=p[(i+2)%n]
    if(length(difference(a,b))<1e-5||Math.abs(cross(a,b,c))<1e-10)
      fail(id,'remove repeated or collinear profile points')
    area+=cross(p[0],a,b)
    for(let j=i+2;j<n;j++){
      if(!i&&j===n-1)continue
      if(intersects(a,b,p[j],p[(j+1)%n]))fail(id,'self-intersecting profile')
    }
  }
  if(Math.abs(area)<1e-9)fail(id,'profile area too small')
  if(area<0)p.reverse()
}
const shapeFields={
  tube:['torus'],top:['cone'],depth:['extrude'],profile:['extrude','lathe','sweep'],
  segments:['cylinder','cone','sphere','torus','sweep','lathe'],
  size:['box','cylinder','cone','sphere','torus','asset'],
  bevel:['box','cylinder','cone','extrude','lathe']
}
export function checkProfile(item,copies){
  const {id,shape,profile,path}=item
  for(const [key,allowed] of Object.entries(shapeFields))
    if(item[key]!==undefined&&!allowed.includes(shape))fail(id,'incompatible shape parameter '+key)
  if(item.bevelSegments&&!item.bevel)fail(id,'bevelSegments requires bevel')
  if(item.bevel&&item.size&&item.bevel>=Math.min(...item.size)/2)fail(id,'bevel is too large')
  if(shape!=='sweep'&&['path','loop','wavePath','radius','smooth','twist','endScale','up'].some(k=>item[k]!==undefined))
    fail(id,'path, loop, radius, smooth, twist, endScale and up require sweep')
  if(shape==='lathe'){
    if(!profile||profile.some(([r,z],i)=>r<0||(!r&&i>0&&i<profile.length-1)||i&&z-profile[i-1][1]<1e-5)
       ||!profile.some(([r])=>r>0))fail(id,'lathe needs [radius,z] with increasing z and positive interior radii')
    const vertices=profile.reduce((n,[r])=>n+(r?item.segments??32:1),0)
    if((2*vertices-4)*copies>200000)fail(id,'reduce lathe resolution')
  }else if(shape==='extrude'){
    if(!profile)fail(id,'extrude requires a profile')
    polygon(profile,id)
    if(item.bevel>=(item.depth??.1)/2)fail(id,'bevel is too large for depth')
  }else if(shape==='sweep'){
    if(!path)fail(id,'sweep requires a path')
    if(item.up&&length(item.up)<1e-6)fail(id,'up must be a direction')
    if(profile){
      if(item.radius||item.segments)fail(id,'use a profile or radius and segments')
      polygon(profile,id)
    }
    const loop=item.loop===true
    if(loop){
      // The recipe is already a private clone. Accept a repeated endpoint
      // from drawing tools without introducing a zero-length closing edge.
      if(length(difference(path[0],path.at(-1)))===0)path.pop()
      if(path.length<3)fail(id,'loop requires at least three path points')
      if((item.endScale??1)!==1)fail(id,'loop requires endScale 1')
      if((item.twist??0)%360)fail(id,'loop twist must be a whole number of turns')
    }
    const rings=path.length*2**(item.smooth??0)
    if(item.wavePath&&rings>128)fail(id,'wavePath supports up to 128 smoothed stations')
    if((2*rings*(profile?.length??item.segments??16)-(loop?0:4))*copies>200000)fail(id,'reduce sweep resolution')
    if(Math.abs(item.twist??0)>90*(loop?rings:rings-1))fail(id,'add path points for this twist')
    let prev
    // Include the bend at the first station by visiting the first edge again.
    for(let i=1;i<path.length+(loop?2:0);i++){
      const segment=difference(path[i%path.length],path[(i-1)%path.length]),size=length(segment)
      if(size<1e-5||prev&&dot(prev,segment)<-.9999*size)fail(id,'zero length or reversing path')
      prev=segment.map(v=>v/size)
    }
  }
}
