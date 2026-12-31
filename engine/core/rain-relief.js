// One static model in the frame of a vertical rain layer. The first five
// vec4 rows describe the grid and the affine transform of the RVP rest pose.
const HEADER=5
const MAX_CHECKS=32_000_000
const {cos,sin,min,max,ceil,floor,fround}=Math
const axes=['x','y','z','turn','tilt','roll','scale']
const rigid=['open','loose','voice','scatter','ring','morph','wave','texture','groove',
  'strata','release','coil','fracture']
const poses=['face','target','midPose','midAt','motion','rig','elastic','assembly','pen']
const rainBounds={
  seed:[0,65535],drops:[32,24000],width:[100,9000],depth:[100,8000],
  floorY:[-3000,3000],height:[50,6000],speed:[40,4000],gravity:[100,8000],
  roofRadius:[0,4500],roofDepth:[0,4500]
}
const finite=x=>Number.isFinite(x)&&Number.isFinite(fround(x))

// Count the whole enclosing box, even for discs at the boundary. Include
// both endpoints when a diameter is an exact multiple of the cell pitch.
export function checks({resolution,width,depth},radius,count){
  const span=size=>min(resolution,1+floor(2*radius*resolution/size+1e-9))
  return count*span(width)*span(depth)
}
export function defaultRadius(grid,count){
  const {resolution,width,depth}=grid
  // Ensure the centre of the containing cell lies inside a point's footprint.
  let lo=0,hi=max(8,Math.hypot(width,depth)*.500001/resolution)
  if(checks(grid,hi,count)<=MAX_CHECKS)return hi
  // Never silently shrink a user-specified radius. Only the automatic
  // footprint trades coverage for work on very fine, narrow grids.
  for(let i=0;i<32;i++){
    const mid=(lo+hi)/2
    if(checks(grid,mid,count)<=MAX_CHECKS)lo=mid
    else hi=mid
  }
  return lo
}

// Apply the same rotations as ruota(v,up,spin) in w_model, then giro in
// lato (roll Z, tilt X, turn Y). Build the columns from the three unit axes.
function affine({set,com}){
  const rad=Math.PI/180
  const s=fround(fround(fround(set.spin)*fround(Math.PI))/180)
  const a=fround(com.roll*rad),b=fround(com.tilt*rad),c=fround(com.turn*rad)
  const scale=fround(fround(fround(set.size)/900)*fround(com.scale))
  function column(x,y,z){
    const u=x*cos(s)+z*sin(s),v=z*cos(s)-x*sin(s)
    const p=u*cos(a)-y*sin(a),q=u*sin(a)+y*cos(a)
    const r=q*cos(b)-v*sin(b),t=q*sin(b)+v*cos(b)
    return [p*cos(c)+t*sin(c),r,t*cos(c)-p*sin(c)].map(n=>fround(n*scale)+0)
  }
  const X=column(1,0,0),Y=column(0,1,0),Z=column(0,0,1)
  return [com.x,com.y,com.z].flatMap((t,i)=>[X[i],Y[i],Z[i],fround(t)+0])
}

export function staticReceiver(model,fail,{joints=false}={}){
  const {set:m,com,given:g}=model
  if(!finite(m.spin)||m.dust!==0)fail('use a fixed numeric model.spin and dust:0')
  if(!finite(m.size)||m.size<=0||axes.some(k=>!finite(com[k]))||com.scale<=0)
    fail('use a fixed model transform with positive size and scale')
  for(const k of rigid)if(m[k]!==0)fail('use a static model with '+k+':0')
  if(m.assemble!==1)fail('use a static model with assemble:1')
  for(const k of poses)if(g[k]!==undefined&&!(joints&&k==='motion'&&Array.isArray(g.motion)))fail('static model required, remove '+k)
  if(g.paired||g.scene?.portrait===true)fail('use an unpaired model without portrait')
  const matrix=affine(model)
  if(!matrix.every(finite)||!matrix.slice(0,3).some(Boolean))fail('model transform exceeds float precision')

  const count=g.count===undefined?262144:g.count
  if(!Number.isInteger(count)||count<100||count>1000000)fail('model count must be an integer in 100..1000000')
  return {matrix,count}
}

export function checkReliefOptions(spec,fail=reason=>{throw Error('ideas.relief: '+reason)}){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('expected an object')
  for(const key of Object.keys(spec))if(!['resolution','radius','tolerance','coat'].includes(key))
    fail('unknown property '+key)
  const {resolution=128,tolerance=8,coat=true}=spec
  if(!Number.isInteger(resolution)||resolution<32||resolution>256)fail('resolution must be an integer in 32..256')
  if(!finite(tolerance)||fround(tolerance)<=0)fail('tolerance must be positive')
  if(typeof coat!=='boolean')fail('coat must be a boolean')
  if(spec.radius!==undefined&&(!finite(spec.radius)||fround(spec.radius)<=0))fail('radius must be positive')
  return {resolution,tolerance,coat}
}

// Called on stage layers after preset expansion, curves and bindings.
// Keep only JSON data so that identical reliefs can share world storage.
export function checkRelief(layers,where=''){
  const tagged=layers.filter(l=>l.given?.relief!==undefined)
  if(!tagged.length)return null
  const fail=reason=>{throw Error(where+'rain.relief: '+reason)}
  const byName=name=>layers.filter(l=>l.B.name===name)
  const rains=byName('rain'),models=byName('model')
  if(rains.length!==1||tagged.length!==1||tagged[0]!==rains[0]||models.length!==1)
    fail('use one rain layer with set.relief and one static model')
  const rain=rains[0],model=models[0],spec=rain.given.relief
  const {resolution,tolerance,coat}=checkReliefOptions(spec,fail)
  if(byName('ripples').some(l=>l.set.rainLink!==0))fail('disable ripples.rainLink')
  if(axes.some(k=>rain.com[k]!==(k==='scale'?1:0)))fail('keep rain in world coordinates with the identity transform')
  const r=rain.set
  if(r.wind!==0||r.windZ!==0)fail('vertical rain requires wind:0 and windZ:0')
  if(r.sphereRadius!==0)fail('disable sphereRadius')
  for(const [k,[lo,hi]] of Object.entries(rainBounds))
    if(!finite(r[k])||r[k]<lo||r[k]>hi)fail('use fixed rain.'+k+' in '+lo+'..'+hi)
  if(!Number.isInteger(r.seed)||!Number.isInteger(r.drops))fail('use integer seed and drops')
  for(const k of ['roofX','roofY','roofZ','sphereX','sphereY','sphereZ'])
    if(!finite(r[k]))fail('use fixed rain.'+k)
  const floorY=fround(r.floorY),topY=fround(floorY+fround(r.height))
  if(r.roofRadius>0&&!(fround(r.roofY)>floorY&&fround(r.roofY)<=topY))
    fail('roofY must be above floorY and within the rain height')

  const {matrix,count}=staticReceiver(model,fail)
  if(coat&&model.given.wetSource!==undefined)fail('remove wetSource or use coat:false')
  const grid={resolution,width:fround(r.width),depth:fround(r.depth)}
  const {radius=defaultRadius(grid,count)}=spec
  if(!finite(radius)||fround(radius)<=0)fail('radius must be positive')
  const cellChecks=checks(grid,radius,count)
  if(cellChecks>MAX_CHECKS)fail('radius, resolution and model count exceed '+MAX_CHECKS+' cell checks')
  return {model:layers.indexOf(model),rain:layers.indexOf(rain),rows:HEADER+resolution**2,
    ...grid,floorY,topY,tolerance:fround(tolerance),coat,radius,matrix,cellChecks}
}

export function buildRelief(config,points){
  const {resolution:n,width,depth,floorY,topY,coat,tolerance,radius,matrix:m,rows}=config
  const count=points?.length/12
  if(!(points instanceof Float32Array)||!Number.isInteger(count)||count<1||count>1000000)
    throw Error('rain.relief: expected a Float32Array of 12 floats per model point')
  if(checks(config,radius,count)>MAX_CHECKS)throw Error('rain.relief: model exceeds '+MAX_CHECKS+' cell checks')
  const out=new Float32Array(rows*4)
  out.set([n,width,depth,tolerance,floorY,topY,+coat,0])
  out.set(m,8)
  for(let k=4*HEADER;k<out.length;k+=4)out[k]=floorY
  const dx=width/n,dz=depth/n,x0=(dx-width)/2,z0=(dz-depth)/2,rr=radius*radius
  let filled=0
  for(let i=0;i<points.length;i+=12){
    const a=points[i],b=points[i+1],c=points[i+2]
    const x=fround(m[0]*a+m[1]*b+m[2]*c+m[3])
    const y=fround(m[4]*a+m[5]*b+m[6]*c+m[7])
    const z=fround(m[8]*a+m[9]*b+m[10]*c+m[11])
    const u=points[i+4],v=points[i+5],w=points[i+6]
    if(!Number.isFinite(x+y+z+u+v+w))throw Error('rain.relief: non-finite position or normal at point '+i/12)
    if(y<=floorY)continue
    const left=max(0,ceil((x-x0-radius)/dx)),right=min(n-1,floor((x-x0+radius)/dx))
    const near=max(0,ceil((z-z0-radius)/dz)),far=min(n-1,floor((z-z0+radius)/dz))
    if(left>right||near>far)continue
    // Uniform positive scale, so the normalized linear part also rotates
    // the normal correctly. The receiver is two-sided and faces the rain.
    let nx=m[0]*u+m[1]*v+m[2]*w,ny=m[4]*u+m[5]*v+m[6]*w,nz=m[8]*u+m[9]*v+m[10]*w
    const length=Math.sqrt(nx*nx+ny*ny+nz*nz)
    if(length>0){
      const inv=(ny<0?-1:1)/length
      nx=fround(nx*inv)+0;ny=fround(ny*inv)+0;nz=fround(nz*inv)+0
    }else ny=1
    // Reconstruct shallow slopes at cell centres. Fade the correction
    // towards vertical walls, where a tangent plane cannot predict Y.
    const slope=ny/max(.25,ny*ny)
    for(let j=near;j<=far;j++){
      const vz=z0+j*dz-z
      for(let h=left;h<=right;h++){
        const vx=x0+h*dx-x
        if(vx*vx+vz*vz>rr)continue
        if(y>topY)throw Error('rain.relief: model rises above the rain source. Increase height or lower the model.')
        const height=min(topY,fround(y-(nx*vx+nz*vz)*slope))
        const k=4*(HEADER+j*n+h)
        if(height<=floorY||height<out[k])continue
        // Prefer the most upward-facing normal at an exact height tie.
        // The last two comparisons keep hard edges independent of row order.
        if(height===out[k]&&(ny<out[k+2]||ny===out[k+2]&&
           (nx<out[k+1]||nx===out[k+1]&&nz<=out[k+3])))continue
        if(out[k]===floorY)filled++
        out[k]=height
        out[k+1]=nx;out[k+2]=ny;out[k+3]=nz
      }
    }
  }
  out[7]=filled/(n*n)
  return out
}
