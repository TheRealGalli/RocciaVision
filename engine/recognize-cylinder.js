// Fit a closed, circular cylinder to resting XYZ samples. No normals, IDs,
// motion, scale or nominal dimensions enter the fit. Coordinates here are
// normalised only for the solve, then returned in the original model units.
import {eigen} from './mesh.js'

const {abs,min,max,sqrt}=Math
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{ const len=sqrt(dot(a,a)); return len>1e-14?a.map(v=>v/len):null }
const basis=z=>{
  const x=unit(cross(z,abs(z[0])<.8?[1,0,0]:[0,1,0]))
  return [x,cross(z,x)]
}
const proj=(p,o,v)=>(p[0]-o[0])*v[0]+(p[1]-o[1])*v[1]+(p[2]-o[2])*v[2]

function principal(points) {
  const mean=[0,0,0],A=new Float64Array(9),V=new Float64Array(9)
  for(const p of points)for(let k=0;k<3;k++)mean[k]+=p[k]/points.length
  for(const p of points)for(let i=0;i<3;i++)for(let j=0;j<3;j++)
    A[i*3+j]+=(p[i]-mean[i])*(p[j]-mean[j])
  eigen(A,V)
  return [0,1,2].map(i=>[V[i],V[3+i],V[6+i]])
}

// For each direction use a bounding cylinder as a cheap starting estimate.
// A second possible wall is inferred from points away from the end caps.
function estimate(points,z){
  const [x,y]=basis(z)
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity
  for(const p of points){
    const u=dot(p,x),v=dot(p,y),w=dot(p,z)
    x0=min(x0,u);x1=max(x1,u);y0=min(y0,v);y1=max(y1,v);z0=min(z0,w);z1=max(z1,w)
  }
  const center=x.map((a,k)=>(a*(x0+x1)+y[k]*(y0+y1)+z[k]*(z0+z1))/2)
  const h=(z1-z0)/2
  if(h<1e-9)return null
  let r=0,b=Infinity
  for(const p of points){
    const u=proj(p,center,x),v=proj(p,center,y),d=sqrt(u*u+v*v)
    r=max(r,d)
    if(abs(proj(p,center,z))<.8*h)b=min(b,d)
  }
  if(r<1e-9)return null
  if(b>=r)b=0
  let cost=0
  for(const p of points){
    const u=proj(p,center,x),v=proj(p,center,y),d=sqrt(u*u+v*v)
    const e=min(r-d,abs(d-b),h-abs(proj(p,center,z)))
    cost+=e*e
  }
  return {center,z,h,r,b,cost}
}

function sampler(){
  let state=73241
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
}
function stratified(points,n,rand){
  return Array.from({length:n},(_,i)=>points[Math.floor((i+rand())*points.length/n)])
}

function initial(points){
  // The axis need not be the longest principal direction. Around equal
  // eigenvalues, cap-plane triples also supply independent axis hypotheses.
  const rand=sampler()
  const sample=points.length<=384?points:stratified(points,384,rand)
  const pick=()=>sample[Math.floor(rand()*sample.length)]
  let best=null
  function test(z){
    if(!z)return
    const a=estimate(sample,z)
    if(a&&(!best||a.cost<best.cost))best=a
  }
  for(const z of principal(points))test(z)
  for(let i=0;i<192;i++){
    if(best&&best.cost<sample.length*min(.00025,.01*best.h,.01*best.r)**2)break
    const a=pick()
    test(unit(cross(sub(pick(),a),sub(pick(),a))))
  }
  return best&&estimate(points,best.z)
}

// Solve the small, damped normal equations for orthogonal surface distances.
function solve(M){
  const d=new Float64Array(8)
  for(let i=0;i<8;i++){
    M[9*i+i]+=1e-10
    for(let j=i+1;j<8;j++){
      const q=M[9*i+j]/M[9*i+i]
      for(let k=j;k<9;k++)M[9*j+k]-=q*M[9*i+k]
    }
  }
  for(let i=7;i>=0;i--){
    let v=M[9*i+8]
    for(let j=i+1;j<8;j++)v-=M[9*i+j]*d[j]
    d[i]=v/M[9*i+i]
  }
  return d
}

function refine(points,seed,bore){
  let {center,z,h,r,b}=seed
  if(!bore)b=0
  const M=new Float64Array(72),J=new Float64Array(9)
  // Limit the first iterations to a stratified subset. Every candidate
  // is refined on all points before the residual is measured.
  const coarse=points.length>1536?stratified(points,768,sampler()):null
  let full=!coarse
  for(let step=0;step<10;step++){
    const [x,y]=basis(z)
    M.fill(0)
    if(!full&&step===4){
      // A rare cap may have been absent from the coarse points. Recover
      // both end planes along the refined axis before the full solve.
      let lo=Infinity,hi=-Infinity
      for(const p of points){
        const w=proj(p,center,z)
        lo=min(lo,w);hi=max(hi,w)
      }
      h=(hi-lo)/2
      center=center.map((a,i)=>a+z[i]*(lo+hi)/2)
      full=true
    }
    for(const p of full?points:coarse){
      const u=proj(p,center,x),v=proj(p,center,y),w=proj(p,center,z)
      const d=sqrt(u*u+v*v),inner=b>0&&d<(b+r)/2
      const dr=d-(inner?b:r),dh=abs(w)-h
      // Rows of the linear system correspond to the closest wall or cap.
      // Unknowns are the local centre XYZ, two tilts, both radii and half-height.
      if(abs(dr)<abs(dh)&&d>1e-14){
        const a=u/d,c=v/d
        J[0]=a; J[1]=c; J[2]=0; J[3]=w*a; J[4]=w*c; J[5]=inner?0:1; J[6]=inner?1:0; J[7]=0; J[8]=dr
      } else {
        const s=w<0?-1:1
        J[0]=0; J[1]=0; J[2]=1; J[3]=-u; J[4]=-v; J[5]=0; J[6]=0; J[7]=s; J[8]=s*dh
      }
      for(let j=0;j<8;j++)if(J[j])for(let k=j;k<9;k++)M[9*j+k]+=J[j]*J[k]
    }
    const D=solve(M)
    center=center.map((a,k)=>a+x[k]*D[0]+y[k]*D[1]+z[k]*D[2])
    z=unit(z.map((a,k)=>a+x[k]*D[3]+y[k]*D[4]))
    if(!z)return null
    r+=D[5]; b+=D[6]; h+=D[7]
    if(!(r>1e-9&&h>1e-9&&b>=0&&b<r&&r<2&&h<2))return null
    if(D.every(a=>abs(a)<1e-11)){
      if(full)break
      step=3
    }
  }
  return {center,z,h,r,b}
}

// Estimate missing angular support around a complete revolution. Pooling
// across faces catches a wedge in a sparse cloud. Checking each face also
// detects a local opening hidden by samples from a neighbouring surface.
function missingSector(bins,count){
  if(!count)return 1
  let gap=0,run=0
  for(let j=0;j<2*bins.length;j++){
    run=bins[j%bins.length]?0:run+1
    gap=max(gap,run)
  }
  // Allow larger gaps when very few samples could have reached each bin.
  return gap>=max(2,bins.length*(Math.log(count)+5)/count)?gap/bins.length:0
}

// A break in an axial or radial strip can leave every angular sector
// occupied. A repeated gap is normal for regular discrete sample rows.
function missingBand(bins,count){
  let longest=0,second=0,run=0
  for(let i=0;i<=bins.length;i++){
    if(i<bins.length&&!bins[i]){run++;continue}
    if(run>longest){second=longest;longest=run}
    else second=max(second,run)
    run=0
  }
  return longest>=max(3,second*2,bins.length*(Math.log(count)+5)/count)?longest/bins.length:0
}

function assess(points,fit,origin,scale){
  if(!fit)return null
  const {center,h,r,b}=fit
  const k=[0,1,2].reduce((i,j)=>abs(fit.z[i])<abs(fit.z[j])?j:i)
  const z=fit.z[k]<0?fit.z.map(a=>-a):fit.z,[x,y]=basis(z)
  const names=['lower','upper','outer',...(b?['inner']:[])]
  const faces=names.map(()=>({sectors:new Set(),levels:new Set(),bins:new Uint8Array(32),bands:new Uint8Array(32),count:0}))
  const angles=new Uint8Array(64)
  let sq=0,worst=0,capMin=r,capCount=0
  for(const p of points){
    const u=proj(p,center,x),v=proj(p,center,y),w=proj(p,center,z),d=sqrt(u*u+v*v)
    const axial=abs(w)-h,radial=max(d-r,b?b-d:-Infinity)
    // Signed distance to the finite solid, including both circular edges.
    const out=max(0,axial)**2+max(0,radial)**2
    const e=out+min(0,max(axial,radial))**2
    sq+=e;worst=max(worst,e)
    const angle=Math.atan2(v,u)/(2*Math.PI)+1
    angles[Math.floor(angle*64)%64]=1
    const side=abs(radial)<abs(axial)
    if(!side){capMin=min(d,capMin);capCount++}
    const f=faces[side?(b&&d<(b+r)/2?3:2):(w<0?0:1)]
    // Edge-only samples do not certify a wall or a cap.
    const t=side?(w/h+1)/2:(d-b)/(r-b)
    if(t<.04||t>.96)continue
    f.count++
    // Equal-area radial bins on each cap. Ignore edge samples consistently
    // with the independent face-support check above.
    const lo=b+.04*(r-b),hi=b+.96*(r-b)
    const area=side?(t-.04)/.92:(d*d-lo*lo)/(hi*hi-lo*lo)
    f.bands[min(31,max(0,Math.floor(area*32)))]=1
    f.bins[Math.floor(angle*32)%32]=1
    f.sectors.add(Math.floor(angle*12)%12)
    f.levels.add(Math.floor(3*t))
  }
  const rms=sqrt(sq/points.length),maxError=sqrt(worst),support={},issues=[]
  let coverage=1
  if(points.length<64)issues.push('fewSamples')
  const gap=missingSector(angles,points.length)
  if(gap){
    issues.push('angularGap')
    coverage=1-gap
  }
  // A central void on both caps without inner-wall support is ambiguous.
  if(!b&&capCount>16&&capCount*(capMin/r)**2>8)issues.push('unobservedBore')
  for(const [i,f] of faces.entries()){
    support[names[i]]={points:f.count,sectors:f.sectors.size,levels:f.levels.size}
    const hole=max(missingSector(f.bins,f.count),missingBand(f.bands,f.count))
    coverage=min(coverage,f.sectors.size/12,f.levels.size/3,1-hole)
    if(f.count<8||f.sectors.size<6||f.levels.size<3||hole)issues.push('insufficient-'+names[i])
  }
  if(rms>min(.015*r,.05*h,.07*(r-b))||maxError>min(.08*r,.3*h,.35*(r-b)))issues.push('surfaceResidual')
  if(b&&min(r-b,b)<8*rms)issues.push('uncertainBore')
  const anchor=center.map((a,i)=>origin[i]+a*scale)
  if(![...anchor,r*scale,b*scale,h*scale,rms*scale,maxError*scale].every(Number.isFinite))return null
  return {anchor,cylinder:{axis:z,radius:r*scale,innerRadius:b*scale,halfHeight:h*scale},
    rms:rms*scale,maxError:maxError*scale,coverage,issues,support}
}

export function fitCylinder(points){
  if(!Array.isArray(points)||points.length<12)return null
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  for(const p of points)for(let k=0;k<3;k++){
    if(!Number.isFinite(p?.[k]))return null
    lo[k]=min(lo[k],p[k]);hi[k]=max(hi[k],p[k])
  }
  const scale=max(...sub(hi,lo))
  if(!(scale>0&&Number.isFinite(scale)))return null
  const origin=lo.map((a,k)=>a+(hi[k]-a)/2)
  const cloud=points.map(p=>origin.map((a,k)=>(p[k]-a)/scale))
  const seed=initial(cloud)
  if(!seed)return null
  const fit=bore=>assess(cloud,refine(cloud,seed,bore),origin,scale)
  // Choose which topology to try first from the interior radial spread.
  // A complete, well-separated fit saves a second solve on large clouds.
  const boreFirst=seed.b>0&&seed.r-seed.b>.02*seed.r
  const first=fit(boreFirst)
  if(first&&!first.issues.length&&(!boreFirst||first.rms*12<first.cylinder.radius-first.cylinder.innerRadius))return first
  const full=boreFirst?fit(false):first
  const hollow=boreFirst?first:seed.b?fit(true):null
  // A second radius must substantially improve the fit, not split a noisy
  // single wall into two nearly coincident ones.
  if(hollow&&(!full||hollow.rms<.8*full.rms))return hollow
  return full
}
