// Parametric surfaces sampled directly into the native 12-channel layout.
// Coordinates, derivatives, material and area all use the same local (u,v).
import {goodName} from './formula.js'
import {surfaceFormulas} from './parametric-formulas.js'

const {min,max,sqrt,hypot,floor,abs}=Math
function check(ok,msg){if(!ok)throw Error('parametric: '+msg)}
function fields(o,keys,where){
 check(o&&typeof o==='object'&&!Array.isArray(o),where+' must be an object')
 for(const key of Object.keys(o))check(keys.includes(key),where+' unknown key '+key)
}
function params(o){
 check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length<=32,'params needs up to 32 numbers')
 for(const [name,value] of Object.entries(o)){
  goodName(name,'parametric parameter')
  check(!['u','v','noise3','hash3','cells3','dots3','fbm3','ridge3'].includes(name),'reserved parameter '+name)
  check(Number.isFinite(value)&&abs(value)<=1e7,'invalid parameter '+name)
 }
 return o
}

// Bound the expanded formula too. In the shared grammar length() duplicates
// every child expression when it emits the sum of squares.
function cost(node){
 if(node.k==='call')return 1+(node.n==='length'?2:1)*node.a.reduce((s,n)=>s+cost(n),0)
 if(node.k==='neg')return 1+cost(node.a)
 if(node.k==='bin'||node.k==='if')return 1+cost(node.a)+cost(node.b)+(node.c?cost(node.c):0)
 return 1
}
function compile(s,index,shared,grid){
 const tag='surface '+index
 fields(s,['position','color','metal','light','part','flip','share','params','grid'],tag)
 const {position,color='#ffffff',part=index,flip=false,share,metal=.35,light=1}=s
 check(Array.isArray(position)&&position.length===3,tag+' position needs three expressions')
 check(Number.isInteger(part)&&part>=0&&part<=0xffffff,tag+' invalid part')
 check(typeof flip==='boolean',tag+' flip needs a boolean')
 check(share===undefined||Number.isFinite(share)&&share>0&&share<=1,tag+' share must be in (0,1]')
 const named=params({...shared,...params(s.params===undefined?{}:s.params)})
 const args=[...Object.keys(named),'u','v'],values=Object.values(named)
 // Each surface and its reference chart have their own parameter binding.
 const formula=surfaceFormulas(args,values,tree=>check(cost(tree)<=256,'formula is too complex'))
 const expression=(src,key)=>{
  if(typeof src==='number'){
   check(Number.isFinite(src),tag+' invalid '+key)
   return ()=>src
  }
  check(typeof src==='string'&&src.length<=512,tag+' '+key+' needs a number or a short formula')
  try{
   return formula(src)
  }catch(e){throw Error('parametric: '+tag+' '+key+': '+e.message)}
 }
 const rgb=typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)?
   color.slice(1).match(/../g).map(x=>parseInt(x,16)/255):color
 check(Array.isArray(rgb)&&rgb.length===3,tag+' color needs #RRGGBB or three channels')
 const channels=[light,metal,...rgb].map((x,i)=>expression(x,['light','metal','red','green','blue'][i]))
 const [X,Y,Z]=position.map((x,i)=>expression(x,'xyz'[i]))
 const normal=[0,0,0],step=.0001/grid
 // Finite differences stay within the domain, including at a seam or pole.
 function jacobian(u,v,density=true){
  const a=max(0,u-step),b=min(1,u+step),c=max(0,v-step),d=min(1,v+step)
  const x=X(b,v)-X(a,v),y=Y(b,v)-Y(a,v),z=Z(b,v)-Z(a,v)
  const l=X(u,d)-X(u,c),m=Y(u,d)-Y(u,c),n=Z(u,d)-Z(u,c)
  normal[0]=y*n-z*m;normal[1]=z*l-x*n;normal[2]=x*m-y*l
  const area=hypot(normal[0],normal[1],normal[2])
  if(!Number.isFinite(area))throw Error('parametric: '+tag+' non-finite derivative')
  return density?area/((b-a)*(d-c)):area
 }
 return {tag,part,share,grid,X,Y,Z,channels,jacobian,normal,flip}
}

// 2×2 Gauss quadrature of |dP/du × dP/dv| in each cell. Reconstruct the
// local density at its four corners for conditional sampling inside the cell.
function measure(s,lo,hi){
 const {grid:g,jacobian,X,Y,Z,tag}=s
 const ends=new Float64Array(g*g)
 let weights=null
 const a=(1-1/sqrt(3))/2,b=1-a,h=(sqrt(3)-1)/2
 const left=(x,y)=>x+(x-y)*h
 let area=0
 for(let j=0;j<=g;j++)for(let i=0;i<=g;i++){
  const u=i/g,v=j/g,p=[X(u,v),Y(u,v),Z(u,v)]
  for(let k=0;k<3;k++){
   check(abs(p[k])<=1e7,tag+' invalid or unbounded position')
   lo[k]=min(lo[k],p[k]);hi[k]=max(hi[k],p[k])
  }
  if(i===g||j===g)continue
  const A=jacobian((i+a)/g,(j+a)/g),B=jacobian((i+b)/g,(j+a)/g)
  const C=jacobian((i+a)/g,(j+b)/g),D=jacobian((i+b)/g,(j+b)/g)
  const k=j*g+i
  ends[k]=area+=(A+B+C+D)/(4*g*g)
  // Uniform cells need no density correction. On the first varying
  // cell, zeros in earlier slots also give the identity in invert().
  if(A===B&&A===C&&A===D)continue
  weights??=new Float64Array(4*g*g)
  const l=left(A,B),r=left(B,A),L=left(C,D),R=left(D,C)
  weights[4*k]=max(0,left(l,L));weights[4*k+1]=max(0,left(r,R))
  weights[4*k+2]=max(0,left(L,l));weights[4*k+3]=max(0,left(R,r))
 }
 check(area>0&&Number.isFinite(area),tag+' has no finite surface area')
 Object.assign(s,{area,ends,weights})
}

// A coarse, monotone index only shortens the search. Even on plateaus or
// near bin boundaries the final choice still uses the original Float64 ends.
// A chart has at most 256² cells, so each index fits in 16 bits.
function areaIndex({area,ends}){
 const size=min(4096,ends.length>>2)
 const bins=new Uint16Array(size+1)
 let j=0
 for(let b=1;b<size;b++){
  while(j<ends.length-1&&floor(ends[j]/area*size)<b)j++
  bins[b]=j
 }
 bins[size]=ends.length-1
 return bins
}

// Inverse CDF for a linear density between endpoint values a and b.
function invert(a,b,t){
 if(a===b||t===0)return t
 return t*(a+b)/(a+sqrt((1-t)*a*a+t*b*b))
}
// Stable decorrelation of neighbouring chart cells, independent of the budget.
function cellOffset(x){
 x=Math.imul(x^(x>>>16),0x7feb352d)
 x=Math.imul(x^(x>>>15),0x846ca68b)
 return (((x^(x>>>16))>>>0)+.5)/4294967296
}
// All sequences are positive. Take their fractional part directly.
const fract=x=>x-floor(x)
function sample(s,i,out,k,center,scale){
 const {grid,ends,bins,area,weights:w,normal,tag,channels}=s
 const at=fract(.5+i*.8191725133961645)*area
 const bin=min(bins.length-2,floor(at/area*(bins.length-1)))
 let lo=bins[bin],hi=bins[bin+1]
 while(lo<hi){const j=(lo+hi)>>1;if(ends[j]<=at)lo=j+1;else hi=j}
 const j=4*lo
 let a,b
 if(s.visits){
  // The R2 sequence advances only when this cell is selected. A fixed
  // shift per axis decorrelates cells without changing phase between poses.
  const n=++s.visits[lo]
  a=fract(cellOffset(2*lo+1)+n*.7548776662466927)
  b=fract(cellOffset(2*lo+2)+n*.5698402909980532)
 }else{
  a=fract(.5+i*.6710436067037893);b=fract(.5+i*.5497004779019702)
 }
 const x=w?invert(w[j]+w[j+2],w[j+1]+w[j+3],a):a
 const y=w?invert(w[j]*(1-x)+w[j+1]*x,w[j+2]*(1-x)+w[j+3]*x,b):b
 const u=(lo%grid+x)/grid,v=(floor(lo/grid)+y)/grid
 const px=(s.X(u,v)-center[0])*scale,py=(s.Y(u,v)-center[1])*scale,pz=(s.Z(u,v)-center[2])*scale
 if(!(max(abs(px),abs(py),abs(pz))<=900))throw Error('parametric: '+tag+' unresolved position, increase grid or bound the formula')
 out[k]=px;out[k+1]=py;out[k+2]=pz
 const mag=s.jacobian(u,v,false)
 if(!mag)throw Error('parametric: '+tag+' singular normal at '+u+', '+v)
 const f=(s.flip?-1:1)/mag
 for(let j=0;j<3;j++)out[k+4+j]=normal[j]*f
 for(let j=0;j<5;j++){
  const value=channels[j](u,v)
  if(!(value>=0&&value<=1))throw Error('parametric: '+tag+' light, metal and RGB must be 0..1')
  out[k+(j===0?3:6+j)]=value
 }
 out[k+11]=s.part
}

export function parametricCloud(spec,n=1<<18){
 fields(spec,['parametric','params','referenceParams','grid','sampling'],'model')
 const {parametric:list,params:common={},grid=64}=spec
 check(Number.isInteger(n)&&n>=100&&n<=2000000,'expected 100 to 2000000 particles')
 check(Array.isArray(list)&&list.length>=1&&list.length<=64,'expected 1..64 surfaces')
 const {sampling='legacy'}=spec
 check(sampling==='legacy'||sampling==='stratified','sampling must be legacy or stratified')
 const validGrid=g=>Number.isInteger(g)&&g>=8&&g<=256
 check(validGrid(grid),'grid must be an integer 8..256')
 const shared=params(common)
 const reference=spec.referenceParams===undefined?null:params(spec.referenceParams)
 if(reference)for(const key of Object.keys(reference))
  check(Object.hasOwn(shared,key),'referenceParams requires a matching params.'+key)
 let cells=0,assigned=0,auto=0
 const surfaces=list.map((s,i)=>{
  const g=s?.grid===undefined?grid:s.grid
  check(validGrid(g),'grid must be an integer 8..256')
  check((cells+=g*g)<=524288,'reduce grid or surface count')
  const item=compile(s,i,shared,g)
  if(item.share===undefined)auto++
  else assigned+=item.share
  if(sampling==='stratified')item.visits=new Uint32Array(g*g)
  return item
 })
 check(auto?assigned<1:abs(assigned-1)<1e-10,'shares must total 1 or leave room for automatic shares')
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
 let remainingArea=0
 for(const [i,s] of surfaces.entries()){
  // Use one rest-pose chart for all poses. Preserve the UV draw, part
  // schedule and coordinate frame. Recompute normals on the deformed surface.
  const chart=reference?compile(list[i],i,{...shared,...reference},s.grid):s
  measure(chart,lo,hi)
  if(reference){
   s.area=chart.area;s.ends=chart.ends;s.weights=chart.weights
  }
  s.bins=areaIndex(s)
  if(s.share===undefined)remainingArea+=s.area
 }
 const center=lo.map((x,i)=>(x+hi[i])/2),extent=max(...lo.map((x,i)=>hi[i]-x))
 check(extent>1e-12,'extent too small or unresolved, increase grid')
 const scale=900/extent,out=new Float32Array(n*12)
 // Weighted fair scheduling keeps the prefix stable at a different budget.
 const credit=new Float64Array(surfaces.length),counts=new Uint32Array(surfaces.length)
 const weight=Float64Array.from(surfaces,s=>s.share??(1-assigned)*s.area/remainingArea)
 for(let i=0;i<n;i++){
  let pick=0
  for(let j=0;j<weight.length;j++){
   credit[j]+=weight[j]
   if(credit[j]>credit[pick])pick=j
  }
  credit[pick]--
  sample(surfaces[pick],++counts[pick],out,i*12,center,scale)
 }
 return out
}
