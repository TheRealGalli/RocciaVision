// Opaque triangle rasterizer. All geometry and light values are in world space.
// One indexed, transformed scratch mesh per invocation, shared by all instances.
const near=.01, stride=9, maxVertices=262144
const fail=reason=>{throw new RangeError('raster: '+reason)}
const array=v=>Array.isArray(v)||(ArrayBuffer.isView(v)&&!(v instanceof DataView))
const numeric=x=>Number.isFinite(x)&&Math.abs(x)<=1e9
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{
  const l=Math.hypot(...a)
  if(!(l>1e-14))fail('degenerate camera')
  return a.map(x=>x/l)
}
function color(s){
  if(typeof s!=='string'||!/^#[0-9a-f]{6}$/i.test(s))fail('expected #rrggbb')
  return [1,3,5].map(i=>{
    const v=parseInt(s.slice(i,i+2),16)/255
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  })
}
function vector(v,count,label){
  if(!array(v)||v.length!==count)fail(label)
  for(let i=0;i<count;i++)if(!numeric(v[i]))fail(label)
}

function bounds({positions:p,indices:i,normals:n}){
  if(!array(p)||!array(i)||p.length<9||p.length%3||p.length>3*maxVertices||
      !i.length||i.length%3||i.length>6000000)fail('invalid or oversized mesh')
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  vector(p,p.length,'invalid positions')
  for(let j=0;j<p.length;j++){
    const k=j%3
    if(p[j]<lo[k])lo[k]=p[j]
    if(p[j]>hi[k])hi[k]=p[j]
  }
  for(let j=0;j<i.length;j++)
    if(!Number.isInteger(i[j])||i[j]<0||i[j]>=p.length/3)fail('triangle index out of bounds')
  if(n!==undefined){
    vector(n,p.length,'invalid normals')
    for(let j=0;j<n.length;j+=3)if(!n[j]&&!n[j+1]&&!n[j+2])fail('zero normal')
  }
  return {center:lo.map((x,j)=>(x+hi[j])/2),extent:lo.map((x,j)=>(hi[j]-x)/2)}
}

// Test transformed local bounds against the five infinite-frustum planes.
// Support distances remain valid with negative scale, shear and parent transforms.
function outside({center:[a,b,c],extent:[u,v,w]},m,eye,planes){
  const x=m[0]*a+m[4]*b+m[8]*c+m[12]-eye[0]
  const y=m[1]*a+m[5]*b+m[9]*c+m[13]-eye[1]
  const z=m[2]*a+m[6]*b+m[10]*c+m[14]-eye[2]
  for(const [i,j,k,d] of planes){
    const support=u*Math.abs(i*m[0]+j*m[1]+k*m[2])+
      v*Math.abs(i*m[4]+j*m[5]+k*m[6])+w*Math.abs(i*m[8]+j*m[9]+k*m[10])
    if(x*i+y*j+z*k+support<d-1e-9)return true
  }
  return false
}

export function raster({width,height,camera,draws,shade,depthPrepass=false,background='#000000'}){
  if(![width,height].every(x=>Number.isInteger(x)&&x>=1&&x<=4096)||width*height>9000000)fail('size')
  if(typeof shade!=='function'||!Array.isArray(draws)||draws.length>16384)fail('shade or draws')
  const {eye,target,up,fov}=camera??{}
  for(const v of [eye,target,up])vector(v,3,'invalid camera')
  if(!Number.isFinite(fov)||fov<=0||fov>=180)fail('fov')
  const f=unit([target[0]-eye[0],target[1]-eye[1],target[2]-eye[2]])
  const r=unit(cross(f,unit([...up]))),u=cross(r,f),bg=color(background)
  const cx=width/2,cy=height/2,lens=cy/Math.tan(fov*Math.PI/360)
  if(!Number.isFinite(lens)||lens>1e12)fail('fov too small')
  const plane=(axis,k,s)=>[f[0]*k+axis[0]*s,f[1]*k+axis[1]*s,f[2]*k+axis[2]*s,0]
  const planes=[[...f,near],plane(r,cx/lens,1),plane(r,cx/lens,-1),plane(u,cy/lens,1),plane(u,cy/lens,-1)]
  const boxes=new Map(),ids=new Set()
  let largest=0,vertices=0,triangles=0
  for(const d of draws){
    const {mesh,matrix:m,material,id}=d??{}
    if(typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)||id in Object.prototype||
        id==='prototype'||ids.has(id))fail('invalid or duplicate draw id')
    ids.add(id)
    if(!mesh||!material||typeof material!=='object'||Array.isArray(material))fail('mesh or material')
    vector(m,16,'matrix')
    const det=m[0]*(m[5]*m[10]-m[6]*m[9])+m[1]*(m[6]*m[8]-m[4]*m[10])+m[2]*(m[4]*m[9]-m[5]*m[8])
    if(!det||m[3]||m[7]||m[11]||m[15]!==1)fail('expected nonsingular affine matrix')
    if(!boxes.has(mesh))boxes.set(mesh,bounds(mesh))
    largest=Math.max(largest,mesh.positions.length/3)
    vertices+=mesh.positions.length/3
    triangles+=mesh.indices.length/3
    if(vertices>2000000||triangles>2000000)fail('geometry budget exceeded')
  }
  const rgb=new Float32Array(width*height*3),depth=new Float32Array(width*height).fill(Infinity)
  for(let i=0;i<rgb.length;i+=3){rgb[i]=bg[0];rgb[i+1]=bg[1];rgb[i+2]=bg[2]}
  // World XYZ, camera depth, pixel XY, world normal XYZ. Two extra vertices
  // suffice for a triangle cut by a single plane.
  const buf=new Float64Array((largest+2)*stride),poly=new Int32Array(4)
  const position=[0,0,0],normal=[0,0,0]
  let covered=0,fragments=0,candidates=0,clipped=0,culled=0,projected=0
  // The first pass resolves visibility. A second traversal only shades the
  // nearest fragment, preserving input order for ties at float32 depth.
  const nearest=depthPrepass?new Float32Array(depth.length):null
  let visibility=!!nearest,shaded=0
  function project(j){
    const x=buf[j]-eye[0],y=buf[j+1]-eye[1],z=buf[j+2]-eye[2],k=lens/buf[j+3]
    buf[j+4]=cx+(x*r[0]+y*r[1]+z*r[2])*k
    buf[j+5]=cy-(x*u[0]+y*u[1]+z*u[2])*k
  }
  function cut(out,a,b){
    // Always interpolate in the same direction along shared edges.
    if(buf[a+3]>buf[b+3]){const t=a;a=b;b=t}
    const t=(near-buf[a+3])/(buf[b+3]-buf[a+3])
    for(let k=0;k<3;k++){
      buf[out+k]=buf[a+k]+t*(buf[b+k]-buf[a+k])
      buf[out+k+6]=buf[a+k+6]+t*(buf[b+k+6]-buf[a+k+6])
    }
    buf[out+3]=near
    project(out)
  }
  function triangle(a,b,c,material,smooth){
    const ax=buf[a+4],ay=buf[a+5]
    let bx=buf[b+4],by=buf[b+5],cx=buf[c+4],cy=buf[c+5]
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(width-1,Math.floor(Math.max(ax,bx,cx)-.5))
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(height-1,Math.floor(Math.max(ay,by,cy)-.5))
    if(x0>x1||y0>y1)return
    let area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
    if(!area)return
    if(area<0){
      const t=b;b=c;c=t;area=-area
      bx=buf[b+4];by=buf[b+5];cx=buf[c+4];cy=buf[c+5]
    }
    candidates+=(x1-x0+1)*(y1-y0+1)
    if(candidates>150000000)fail('pixel coverage budget exceeded')
    projected++
    // Shared directed edges use identical products in opposite order.
    // The top-left rule assigns a sample on a seam to exactly one face.
    const A=by-cy,B=cy-ay,C=ay-by,D=cx-bx,E=ax-cx,F=bx-ax
    const G=bx*cy-cx*by,H=cx*ay-ax*cy,I=ax*by-bx*ay
    const ta=A>0||(!A&&D>0),tb=B>0||(!B&&E>0),tc=C>0||(!C&&F>0)
    const ia=1/buf[a+3],ib=1/buf[b+3],ic=1/buf[c+3]
    const ux=buf[b]-buf[a],uy=buf[b+1]-buf[a+1],uz=buf[b+2]-buf[a+2]
    const vx=buf[c]-buf[a],vy=buf[c+1]-buf[a+1],vz=buf[c+2]-buf[a+2]
    const fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx
    for(let y=y0;y<=y1;y++){
      const g=D*(y+.5)+G,h=E*(y+.5)+H,i=F*(y+.5)+I
      for(let x=x0,p=y*width+x0;x<=x1;x++,p++){
        const l=A*(x+.5)+g,m=B*(x+.5)+h,n=C*(x+.5)+i
        if(l<0||m<0||n<0||(!l&&!ta)||(!m&&!tb)||(!n&&!tc))continue
        const qa=l*ia,qb=m*ib,qc=n*ic,denom=qa+qb+qc
        if(!(denom>0))continue
        const z=Math.fround(area/denom)
        if(z>=depth[p]||!(z>0)||(!visibility&&nearest&&z!==nearest[p]))continue
        if(++fragments>25000000)fail('fragment budget exceeded')
        const wa=qa/denom,wb=qb/denom,wc=qc/denom
        const px=wa*buf[a]+wb*buf[b]+wc*buf[c],py=wa*buf[a+1]+wb*buf[b+1]+wc*buf[c+1]
        const pz=wa*buf[a+2]+wb*buf[b+2]+wc*buf[c+2]
        let nx=fx,ny=fy,nz=fz
        if(smooth){
          nx=wa*buf[a+6]+wb*buf[b+6]+wc*buf[c+6]
          ny=wa*buf[a+7]+wb*buf[b+7]+wc*buf[c+7]
          nz=wa*buf[a+8]+wb*buf[b+8]+wc*buf[c+8]
          if(nx*nx+ny*ny+nz*nz<1e-24){nx=fx;ny=fy;nz=fz}
        }
        const len=Math.sqrt(nx*nx+ny*ny+nz*nz)
        if(!len)continue
        if(visibility){depth[p]=z;continue}
        shaded++
        const orient=((eye[0]-px)*nx+(eye[1]-py)*ny+(eye[2]-pz)*nz<0?-1:1)/len
        position[0]=px;position[1]=py;position[2]=pz
        normal[0]=nx*orient;normal[1]=ny*orient;normal[2]=nz*orient
        const value=shade(position,normal,material)
        if(!array(value)||value.length!==3)fail('invalid shader output')
        for(let k=0;k<3;k++){
          const v=value[k]
          if(!Number.isFinite(v)||v<0||v>3.40282346e38)fail('invalid radiance')
          rgb[3*p+k]=v
        }
        if(depth[p]===Infinity)covered++
        depth[p]=z
      }
    }
  }

  function traverse(){
    for(const {mesh,matrix:m,material} of draws){
      if(outside(boxes.get(mesh),m,eye,planes)){culled++;continue}
      const {positions:p,indices:idx,normals:n}=mesh
      // Columns of determinant * inverse transpose. The two-sided shader faces
      // the eye after interpolation, including under mirrored transformations.
      const a=m[5]*m[10]-m[6]*m[9],b=m[6]*m[8]-m[4]*m[10],c=m[4]*m[9]-m[5]*m[8]
      const d=m[9]*m[2]-m[10]*m[1],e=m[10]*m[0]-m[8]*m[2],g=m[8]*m[1]-m[9]*m[0]
      const h=m[1]*m[6]-m[2]*m[5],i=m[2]*m[4]-m[0]*m[6],k=m[0]*m[5]-m[1]*m[4]
      for(let j=0,t=0;j<p.length;j+=3,t+=stride){
        const x=p[j],y=p[j+1],z=p[j+2]
        const X=buf[t]=m[0]*x+m[4]*y+m[8]*z+m[12]
        const Y=buf[t+1]=m[1]*x+m[5]*y+m[9]*z+m[13]
        const Z=buf[t+2]=m[2]*x+m[6]*y+m[10]*z+m[14]
        const depth=buf[t+3]=(X-eye[0])*f[0]+(Y-eye[1])*f[1]+(Z-eye[2])*f[2]
        if(depth>=near)project(t)
        if(n){
          const x=n[j],y=n[j+1],z=n[j+2]
          const nx=a*x+d*y+h*z,ny=b*x+e*y+i*z,nz=c*x+g*y+k*z
          const len=Math.hypot(nx,ny,nz)
          if(!len)fail('normal transform collapsed')
          buf[t+6]=nx/len;buf[t+7]=ny/len;buf[t+8]=nz/len
        }
      }
      const scratch=p.length/3*stride
      for(let j=0;j<idx.length;j+=3){
        const a=idx[j]*stride,b=idx[j+1]*stride,c=idx[j+2]*stride
        if(buf[a+3]>=near&&buf[b+3]>=near&&buf[c+3]>=near){
          triangle(a,b,c,material,!!n)
          continue
        }
        clipped++
        let count=0,next=scratch
        for(let v=c,t=0;t<3;t++){
          const w=idx[j+t]*stride
          if((buf[v+3]<near&&buf[w+3]>near)||(buf[v+3]>near&&buf[w+3]<near)){
            cut(next,v,w)
            poly[count++]=next
            next+=stride
          }
          if(buf[w+3]>=near)poly[count++]=w
          v=w
        }
        if(count>=3)triangle(poly[0],poly[1],poly[2],material,!!n)
        if(count===4)triangle(poly[0],poly[2],poly[3],material,!!n)
      }
    }
  }
  traverse()
  if(visibility){
    const first=fragments
    nearest.set(depth)
    depth.fill(Infinity)
    visibility=false
    culled=clipped=projected=candidates=fragments=0
    traverse()
    fragments=first
  }
  return {rgb,depth,stats:{draws:draws.length,meshes:boxes.size,vertices,triangles,culled,clipped,projected,candidates,fragments,covered,shaded}}
}

export const example={
  width:64,height:48,camera:{eye:[0,0,2],target:[0,0,0],up:[0,1,0],fov:48},background:'#181510',
  draws:[{id:'prisma',mesh:{positions:[-.7,-.5,0,.7,-.5,0,0,.6,0],indices:[0,1,2]},
    matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
    material:{color:'#ff8800',roughness:.4,metalness:0,emission:0}}]
}
export function run(input){
  if(!input||typeof input!=='object'||Object.keys(input).some(k=>!Object.hasOwn(example,k)))fail('invalid input')
  const colors=new Map()
  if(Array.isArray(input.draws)&&input.draws.length<=16384)
    for(const d of input.draws)colors.set(d.material,color(d.material.color))
  const {depth,rgb,stats}=raster({...input,shade:(_p,_n,mat)=>colors.get(mat)})
  const p=Math.floor(input.height/2)*input.width+Math.floor(input.width/2)
  return {stats,center:{depth:Number.isFinite(depth[p])?depth[p]:null,rgb:Array.from(rgb.subarray(p*3,p*3+3))}}
}
