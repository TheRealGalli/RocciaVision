// Surface fit in the rest coordinates of one RVP part. The input contains
// XYZ only. No normals, IDs, physical scale or rig axes are assumed.
const {abs,min,max,sqrt}=Math
const XYZ=[[1,0,0],[0,1,0],[0,0,1]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const unit=a=>{const r=sqrt(dot(a,a));return r>1e-14?a.map(t=>t/r):null}
const linear=(basis,w)=>XYZ.map((_,j)=>basis[0][j]*w[0]+basis[1][j]*w[1]+basis[2][j]*w[2])

// Seek a supporting plane, including for cubes with no preferred principal
// component. The fixed permutation avoids a bias towards the first RVP face.
function supportNormal(points){
  let seed=81283
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296)}
  const sample=points.slice(),count=min(points.length,160),coords=new Float64Array(3*count)
  for(let i=0;i<count;i++){
    const j=i+rand(points.length-i),p=sample[i]
    sample[i]=sample[j];sample[j]=p
    coords.set(sample[i],i*3)
  }
  let best=-Infinity,normal=null
  for(let k=0;k<512;k++){
    const p=sample[rand(count)],q=sample[rand(count)],r=sample[rand(count)]
    const n=unit(cross(sub(q,p),sub(r,p)))
    if(!n)continue
    const base=dot(p,n),x=n[0],y=n[1],z=n[2]
    let agree=0,under=0,over=0
    for(let i=0;i<coords.length;i+=3){
      const d=coords[i]*x+coords[i+1]*y+coords[i+2]*z-base
      if(d<-.01)under++
      else if(d>.01)over++
      else agree+=1/(1+1e6*d*d)
    }
    const score=agree-min(under,over)
    if(score>best){best=score;normal=n}
  }
  return normal
}

// The tightest rectangle of the projection has an edge along its convex hull.
function initialFrame(points,z){
  const u=unit(cross(z,abs(z[0])<.8?XYZ[0]:XYZ[1])),v=cross(z,u)
  const proj=points.map(p=>[dot(p,u),dot(p,v)]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  function chain(ps){
    const stack=[]
    for(const p of ps){
      while(stack.length>=2){
        const a=stack[stack.length-2],b=stack[stack.length-1]
        if((b[0]-a[0])*(p[1]-b[1])>(b[1]-a[1])*(p[0]-b[0]))break
        stack.pop()
      }
      stack.push(p)
    }
    stack.pop()
    return stack
  }
  const hull=chain(proj).concat(chain(proj.reverse()))
  let best=Infinity,x
  // Bound work for curved outlines with thousands of hull vertices.
  for(let i=0;i<hull.length;i+=Math.ceil(hull.length/384)){
    const a=hull[i],b=hull[(i+1)%hull.length],c=b[0]-a[0],s=b[1]-a[1]
    let lo=Infinity,hi=-Infinity,bot=Infinity,top=-Infinity
    for(const p of hull){
      const X=c*p[0]+s*p[1],Y=c*p[1]-s*p[0]
      lo=min(lo,X);hi=max(hi,X);bot=min(bot,Y);top=max(top,Y)
    }
    const area=(hi-lo)*(top-bot)/(c*c+s*s)
    if(area<best){best=area;x=unit(u.map((a,j)=>c*a+s*v[j]))}
  }
  return x?[x,cross(z,x),z]:null
}

function extents(points,axes){
  const bounds=[Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity]
  for(const p of points)for(let k=0;k<3;k++){
    const v=dot(p,axes[k])
    bounds[k*2]=min(bounds[k*2],v);bounds[k*2+1]=max(bounds[k*2+1],v)
  }
  return bounds
}

// Least squares in the local angular coordinates. Subtracting each face's
// centroid eliminates its unknown plane offset from the linear system.
function refine(points,axes){
  let bounds=extents(points,axes)
  for(let i=0;i<10;i++){
    const groups=Array.from({length:6},()=>[])
    for(const p of points){
      let nearest=Infinity,side
      for(let k=0;k<3;k++){
        const d=dot(p,axes[k]),j=k*2+(2*d>bounds[2*k]+bounds[2*k+1]?1:0)
        if(abs(d-bounds[j])<nearest){nearest=abs(d-bounds[j]);side=j}
      }
      groups[side].push(p)
    }
    const H=[[0,0,0],[0,0,0],[0,0,0]],rhs=[0,0,0]
    const centres=groups.map((ps,j)=>{
      if(!ps.length)return null
      const centre=[0,0,0],a=axes[j>>1]
      for(const p of ps)for(let k=0;k<3;k++)centre[k]+=p[k]
      for(let k=0;k<3;k++)centre[k]/=ps.length
      const [x,y,z]=centre
      for(const p of ps){
        const u=p[0]-x,v=p[1]-y,w=p[2]-z
        const gx=a[1]*w-a[2]*v,gy=a[2]*u-a[0]*w,gz=a[0]*v-a[1]*u
        const e=u*a[0]+v*a[1]+w*a[2]
        rhs[0]-=gx*e;rhs[1]-=gy*e;rhs[2]-=gz*e
        H[0][0]+=gx*gx;H[0][1]+=gx*gy;H[0][2]+=gx*gz
        H[1][1]+=gy*gy;H[1][2]+=gy*gz;H[2][2]+=gz*gz
      }
      return centre
    })
    H[1][0]=H[0][1];H[2][0]=H[0][2];H[2][1]=H[1][2]
    for(let k=0;k<3;k++)H[k][k]+=1e-14*points.length
    const adj=[cross(H[1],H[2]),cross(H[2],H[0]),cross(H[0],H[1])]
    const det=dot(H[0],adj[0])
    if(!(det>0))break
    const omega=adj.map(a=>dot(a,rhs)/det),angle=sqrt(dot(omega,omega))
    if(!Number.isFinite(angle)||angle>.2)break
    const rotate=a=>cross(omega,a).map((w,j)=>a[j]+w)
    const x=unit(rotate(axes[0])),z=unit(cross(x,rotate(axes[1])))
    axes=[x,cross(z,x),z]
    const next=centres.map((p,j)=>p?dot(p,axes[j>>1]):bounds[j])
    const shift=max(...next.map((t,j)=>abs(t-bounds[j])))
    bounds=next
    if(angle<1e-13&&shift<1e-13)break
  }
  return {axes,bounds}
}

// Fix the representational ambiguity of signed axis permutations. Return
// three right-handed directions in the order of the associated half sizes.
function canonical(axes,half){
  let best=-Infinity,order
  for(const ids of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
    const score=ids.reduce((s,k,j)=>s+abs(axes[k][j]),0)
    if(score>best){best=score;order=ids}
  }
  const a=order.map((k,j)=>axes[k].map(t=>axes[k][j]<0?-t:t))
  a[2]=cross(a[0],a[1])
  return {axes:a,halfSize:order.map(k=>half[k])}
}

// A small residual also fits incomplete planes. Flag large unobserved
// rectangles in any sufficiently sampled face. For n uniform observations
// and area fraction f, an empty region has probability at most exp(-nf).
// There are 90,000 grid rectangles per face. This is a conservative warning,
// not proof that the material inside an observed patch is solid.
const bins=24
const bin=x=>min(bins-1,Math.floor(bins*(.5+x/1.9)))
function gap(rows,n){
  if(n<40)return false
  for(let top=0;top<bins;top++){
    let empty=(1<<bins)-1
    for(let end=top;end<bins&&empty;end++){
      empty&=~rows[end]
      let width=0
      for(let bits=empty;bits;bits&=bits<<1)width++
      if(width*(end-top+1)*n>21*bins*bins)return true
    }
  }
  return false
}

function evaluate(points,centre,axes,half){
  const counts=Array(6).fill(0),cells=Array.from({length:6},()=>new Set())
  const rows=Array.from({length:6},()=>new Uint32Array(bins))
  const small=min(...half),large=max(...half)
  let squares=0,worst=0
  const projected=new Float64Array(3*points.length)
  for(let i=0;i<points.length;i++){
    const q=sub(points[i],centre)
    for(let k=0;k<3;k++)projected[3*i+k]=dot(q,axes[k])
    const a=abs(projected[3*i])-half[0],b=abs(projected[3*i+1])-half[1],c=abs(projected[3*i+2])-half[2]
    // Squared Euclidean distance to the finite surface, including corners.
    const d2=max(a,b,c)<=0?max(a,b,c)**2:max(a,0)**2+max(b,0)**2+max(c,0)**2
    squares+=d2;worst=max(worst,d2)
  }
  const rms=sqrt(squares/points.length),maxError=sqrt(worst)
  const tol=max(1e-9,min(.18*small,.025*large,3.5*rms))
  const v=[0,0,0]
  for(let i=0;i<projected.length;i+=3){
    for(let k=0;k<3;k++)v[k]=projected[i+k]/half[k]
    for(let k=0;k<3;k++){
      if(abs(abs(v[k])-1)*half[k]>tol)continue
      const x=v[(k+1)%3],y=v[(k+2)%3]
      if(max(abs(x),abs(y))>.95)continue // edges alone cannot establish a face
      const f=2*k+(v[k]>0?1:0)
      counts[f]++
      rows[f][bin(x)]|=1<<bin(y)
      cells[f].add(Math.floor(1.5*(1+x))+3*Math.floor(1.5*(1+y)))
    }
  }
  const coverage=cells.reduce((v,s)=>v+s.size,0)/54
  const issues=[]
  if(points.length<72)issues.push('box-too-few-points')
  if(cells.some((s,j)=>s.size<4||counts[j]<5))issues.push('box-missing-face-support')
  if(coverage<.65||cells.some((s,j)=>counts[j]>=80&&!s.has(4)))issues.push('box-poor-face-coverage')
  if(rows.some((r,j)=>gap(r,counts[j])))issues.push('box-unobserved-face-region')
  if(rms>min(.085*small,.016*large)||maxError>min(.36*small,.07*large))issues.push('box-surface-residual')
  return {rms,maxError,coverage,issues,faceSupport:counts}
}

export function fitBox(points){
  if(!Array.isArray(points)||points.length<12)return null
  for(const p of points)if(!p||!Number.isFinite(p[0])||!Number.isFinite(p[1])||!Number.isFinite(p[2]))return null
  const bounds=extents(points,XYZ)
  const origin=XYZ.map((_,k)=>(bounds[2*k]+bounds[2*k+1])/2)
  const scale=max(...XYZ.map((_,k)=>bounds[2*k+1]-bounds[2*k]))
  if(!Number.isFinite(scale)||!scale||!origin.every(Number.isFinite))return null
  const local=points.map(p=>origin.map((v,k)=>(p[k]-v)/scale))
  const normal=supportNormal(local)
  const frame=normal&&initialFrame(local,normal)
  if(!frame)return null
  const {axes,bounds:b}=refine(local,frame)
  const half=axes.map((_,k)=>(b[2*k+1]-b[2*k])/2)
  if(!(min(...half)>1e-10))return null
  const centre=linear(axes,axes.map((_,k)=>(b[2*k+1]+b[2*k])/2))
  const box=canonical(axes,half),anchor=origin.map((t,i)=>t+centre[i]*scale)
  const result=evaluate(local,centre,box.axes,box.halfSize)
  box.halfSize=box.halfSize.map(h=>h*scale)
  result.rms*=scale;result.maxError*=scale
  if(![...anchor,...box.halfSize,result.rms,result.maxError].every(Number.isFinite))return null
  return {anchor,box,...result}
}
