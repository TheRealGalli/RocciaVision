// A vertical deposit on a static cloud. Keep the existing frost front,
// its grain pattern and its timing. Attenuate its optical response before
// calculating meltwater, so a sheltered point never releases fictitious ice.
import {buildRelief,checks,defaultRadius,staticReceiver} from './rain-relief.js'

const {abs,ceil,cos,floor,fround,hypot,max,min,PI,sqrt}=Math
const finite=x=>Number.isFinite(x)&&Number.isFinite(fround(x))
const positive=x=>finite(x)&&fround(x)>0
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const dict=x=>x&&typeof x==='object'&&!Array.isArray(x)

// Called after shot expansion. Only fixed pose data affects the mask.
// The frame moves with the cloud centre, so a translated or re-lit take
// without a roof may share the same receiver data.
export function checkSnowSettle(layer,where=''){
  const spec=layer.given?.snowSettle
  if(spec===undefined)return null
  const fail=reason=>{throw Error(where+'model.snowSettle: '+reason)}
  if(layer.B.name!=='model'||!dict(spec))fail('expected an object on a model layer')
  for(const key of Object.keys(spec))
    if(!['resolution','radius','tolerance','slope','strength','roof'].includes(key))fail('unknown property '+key)
  const {matrix:m,count}=staticReceiver(layer,fail)
  const scale=hypot(m[4],m[5],m[6])
  const {resolution=128,tolerance=8*scale,slope=60,strength=1}=spec
  if(!Number.isInteger(resolution)||resolution<32||resolution>256)fail('resolution must be an integer in 32..256')
  if(!positive(tolerance))fail('tolerance must be positive')
  // The shared field deliberately softens steeper planes (normal.y < .5).
  // A higher cutoff would make a steep face shelter its own lower samples.
  if(!finite(slope)||slope<1||slope>60)fail('slope must be 1..60 degrees')
  if(!finite(strength)||strength<0||strength>1)fail('strength must be 0..1')
  let roof
  if(spec.roof!==undefined){
    if(!dict(spec.roof))fail('roof expects an object')
    for(const k of Object.keys(spec.roof))
      if(!['x','y','z','radius','depth'].includes(k))fail('unknown roof property '+k)
    const {x=0,y,z=0,radius,depth=0}=spec.roof
    if(![x,y,z].every(finite))fail('roof requires a fixed y and optional x,z')
    if(!positive(radius)||radius>4500||!finite(depth)||depth<0||depth>4500)
      fail('roof radius must be positive up to 4500 and depth 0..4500')
    roof={x:fround(x)-m[3],y:fround(y)-m[7],z:fround(z)-m[11],radius:fround(radius),depth:fround(depth)}
  }
  m[3]=m[7]=m[11]=0
  // The RVP domain is ±900 in each local direction. Bound each rotated
  // axis separately, including a one-unit margin at the half-open edge.
  const span=i=>fround(901*(abs(m[i])+abs(m[i+1])+abs(m[i+2])))
  const width=2*span(0),depth=2*span(8),topY=span(4)
  if(![scale,width,depth,topY].every(positive))fail('model transform exceeds float precision')
  const grid={resolution,width,depth}
  const {radius=scale*defaultRadius({resolution,width:width/scale,depth:depth/scale},count)}=spec
  if(!positive(radius))fail('radius must be positive')
  const cellChecks=checks(grid,radius,count)
  if(cellChecks>32_000_000)fail('radius, resolution and model count exceed 32000000 cell checks')
  return {...grid,radius,tolerance,topY,floorY:-topY,matrix:m,slope,strength,...(roof?{roof}:{}),
    cellChecks,rows:ceil(count/4)}
}

// The top surface is temporary on CPU. Keep just one aligned scalar for
// each source row, including when a file contains fewer points than requested.
export function buildSnowSettle(config,points){
  const {resolution:n,width,depth,matrix:m,slope,tolerance,strength,roof}=config
  const field=buildRelief({...config,coat:false,rows:5+n*n},points)
  const weights=new Float32Array(4*ceil(points.length/48))
  const cutoff=cos(slope*PI/180),stable=cos(max(0,slope-15)*PI/180)
  const up=hypot(m[4],m[5],m[6])
  const dx=width/n,dz=depth/n
  for(let i=0;i<points.length;i+=12){
    // Signed normals matter for deposition, even though rain contact
    // treats a sheet as two-sided. A missing normal casts shadow only.
    const u=points[i+4],v=points[i+5],w=points[i+6]
    const length=sqrt(u*u+v*v+w*w)
    if(length===0)continue
    const mu=min(1,(m[4]*u+m[5]*v+m[6]*w)/(up*length))
    if(mu<=cutoff)continue
    const a=points[i],b=points[i+1],c=points[i+2]
    const x=fround(m[0]*a+m[1]*b+m[2]*c)
    const y=fround(m[4]*a+m[5]*b+m[6]*c)
    const z=fround(m[8]*a+m[9]*b+m[10]*c)
    if(roof&&roof.y>=y){
      const rx=x-roof.x,rz=z-roof.z
      if(roof.depth>0?abs(rx)<=roof.radius&&abs(rz)<=roof.depth:rx*rx+rz*rz<=roof.radius*roof.radius)continue
    }
    const h=floor(x/dx+n/2),j=floor(z/dz+n/2)
    if(h<0||h>=n||j<0||j>=n)continue
    // Reconstruct the same tangent plane as rv_relief_face. Only a
    // higher surface can shelter this point. Empty cells see the sky.
    const k=4*(5+h+j*n),ny=field[k+2]
    const vx=x-(h+.5-n/2)*dx,vz=z-(j+.5-n/2)*dz
    const height=field[k]-(field[k+1]*vx+field[k+3]*vz)*ny/max(.25,ny*ny)
    const sky=1-smooth(2*(height-y)/tolerance-1)
    // Projected area times a soft cutoff near the chosen repose angle.
    weights[i/12]=strength*mu*smooth((mu-cutoff)/(stable-cutoff))*sky
  }
  return weights
}

// C[f0].w is an offset in vec4 rows. Positive values belong to morph
// targets. Negative offsets identify the mask after the optional wave path
// and before any rain field. The model's actual row k also covers balanced
// point order, repeat draws and both sides of a transition.
export const snowSettleWGSL=`
fn rv_settle(f0:u32,k:u32,ice:vec4f)->vec4f{
  let marker=C[f0].w;
  if(marker>=0.){return ice;}
  let row=(k-f0-1u)/3u;
  let factor=C[f0+u32(-marker)+row/4u][row%4u];
  return mix(vec4f(0.,0.,0.,1.),ice,factor);
}
`
