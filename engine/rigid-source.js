// Analytic rest surfaces in the same frame as the solver. Each box retains
// all six faces, including those that become visible only after a break.
import {frameBox} from './core/rigid-box.js'

const check=(ok,msg)=>{if(!ok)throw Error('rigidBodies: '+msg)}
function vector(v,name,n=3){
 check(Array.isArray(v)&&v.length===n&&Array.from(v).every(Number.isFinite),name+' needs '+n+' finite components')
 return v.slice()
}
function unit(v){
 const length=Math.hypot(...v)
 check(Number.isFinite(length)&&length>1e-14,'invalid rotation or axis')
 return v.map(x=>x/length)
}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const transform=(axes,v)=>[0,1,2].map(k=>axes[0][k]*v[0]+axes[1][k]*v[1]+axes[2][k]*v[2])

function surface(body,seen){
 const {position,rotation=[0,0,0,1],size,radius,length=2*radius,axis=[0,1,0],firstPart,color='#ffffff'}=body
 check(Number.isInteger(firstPart)&&firstPart>=0&&firstPart<=0xffffff&&!seen.has(firstPart),'expected a unique firstPart in 0..16777215')
 seen.add(firstPart)
 const rgb=typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)?
   color.slice(1).match(/../g).map(s=>parseInt(s,16)/255):vector(color,'color')
 check(rgb.every(v=>v>=0&&v<=1),'expected #RRGGBB or RGB in 0..1')
 vector(position,'position')
 const axes=[[],[],[]],lo=[],hi=[]
 const box=size===undefined?[0,0,0]:vector(size,'size').map(x=>x/2)
 frameBox({position,rotation:unit(vector(rotation,'rotation',4)),box,axes,lo,hi})
 let area,sample
 if(size!==undefined){
   check(radius===undefined&&body.axis===undefined&&body.length===undefined&&box.every(v=>v>0),'use three positive box lengths only')
   const [x,y,z]=size,yz=y*z,zx=z*x,xy=x*y,boundary=yz+zx
   area=2*(boundary+xy)
   sample=(out,j,w,u,v)=>{
     // Opposite faces share an area interval. Select the side by its half.
     const t=w*area/2,k=t<yz?0:t<boundary?1:2,a=(k+1)%3,b=(k+2)%3
     const negative=k===0?t<yz/2:k===1?t-yz<zx/2:t-boundary<xy/2
     const sign=negative?-1:1,du=(u-.5)*size[a],dv=(v-.5)*size[b]
     const N=axes[k],U=axes[a],V=axes[b]
     for(let i=0;i<3;i++){
       const normal=sign*N[i]
       out[j+i]=position[i]+box[k]*normal+du*U[i]+dv*V[i]
       out[j+4+i]=normal
     }
   }
 }else{
   check(Number.isFinite(radius)&&radius>0&&Number.isFinite(length)&&length>=2*radius,'length must include both caps of positive radius')
   const d=unit(vector(axis,'axis')),h=length/2-radius,straight=2*h
   const x=unit(cross(d,Math.abs(d[0])<.9?[1,0,0]:[0,1,0]))
   const A=transform(axes,d),X=transform(axes,x),Y=transform(axes,cross(d,x))
   for(let i=0;i<3;i++){
     const extent=radius+h*Math.abs(A[i])
     lo[i]-=extent;hi[i]+=extent
   }
   area=2*Math.PI*radius*length
   sample=(out,j,w,u,v)=>{
     // Cylinder area fraction = straight length / total length. On the
     // two hemispheres a uniform axial component gives equal-area samples.
     const phi=2*Math.PI*v
     let c=Math.cos(phi),s=Math.sin(phi),axial=0,t
     if(w*length<straight)t=(2*u-1)*h
     else{
       axial=2*u-1
       t=axial<0?-h:h
       const radial=Math.sqrt(1-axial*axial)
       c*=radial;s*=radial
     }
     for(let i=0;i<3;i++){
       const normal=A[i]*axial+X[i]*c+Y[i]*s
       out[j+i]=position[i]+t*A[i]+radius*normal
       out[j+4+i]=normal
     }
   }
 }
 check(area>0&&Number.isFinite(area)&&lo.every(v=>v>=-900-1e-9)&&hi.every(v=>v<=900+1e-9),
   'rest surface of part '+firstPart+' outside ±900, adjust units or origin')
 // Keep full offsets. Reducing the offsets modulo one before adding
 // the sample term changes rounding for large part IDs.
 return {sample,area,rgb,firstPart,used:0,sphere:size===undefined&&length===2*radius,
   dw:firstPart*.41421356,du:firstPart*.73205081,dv:firstPart*.23606798}
}
function compile(bodies){
 check(Array.isArray(bodies)&&bodies.length>0&&bodies.length<=100,'expected 1..100 bodies')
 const seen=new Set()
 return Array.from(bodies,b=>{
   check(b&&typeof b==='object'&&Object.keys(b).every(k=>['position','rotation','size','radius','length','axis','firstPart','color'].includes(k)),'unexpected body property')
   return surface(b,seen)
 })
}

// Strip dynamics and retain only compact, serializable rest geometry.
export function rigidSource(bodies,{units=1,origin=[0,0,0]}={}){
 check(Number.isFinite(units)&&units>0,'units must be positive')
 vector(origin,'origin')
 check(Array.isArray(bodies)&&bodies.length>0&&bodies.length<=100,'expected 1..100 bodies')
 const rigidBodies=Array.from(bodies,b=>{
   const position=vector(b?.position,'position').map((x,i)=>origin[i]+units*x)
   const result={position,firstPart:b.firstPart}
   if(b.rotation!==undefined)result.rotation=vector(b.rotation,'rotation',4)
   if(b.color!==undefined)result.color=Array.isArray(b.color)?b.color.slice():b.color
   if(b.size!==undefined)result.size=vector(b.size,'size').map(x=>x*units)
   for(const k of ['radius','length'])if(b[k]!==undefined){
     check(Number.isFinite(b[k]),'invalid '+k)
     result[k]=b[k]*units
   }
   if(b.axis!==undefined)result.axis=vector(b.axis,'axis')
   return result
 })
 compile(rigidBodies)
 return {rigidBodies}
}

// Sequence arguments are finite and nonnegative. Subtracting the integer
// part gives the same fraction as % 1 without a remainder operation.
const fraction=x=>x-Math.floor(x)

export function rigidCloud(spec,n){
 check(Object.keys(spec).every(k=>k==='rigidBodies'),'use separate layers for other sources')
 check(Number.isInteger(n)&&n>=100&&n<=2000000,'expected 100..2000000 particles')
 const list=compile(spec.rigidBodies),out=new Float32Array(12*n)
 let total=0
 for(const item of list)item.end=total+=item.area
 for(let i=0,j=0;i<n;i++,j+=12){
   // Guarantee a sample per part in every preview. Then select by area
   // and advance a 3D low-discrepancy sequence local to the selected part.
   let lo=0,hi=list.length-1
   if(i<list.length)lo=i
   else if(list.length>1){
     const t=fraction(i*.618033988749895)*total
     while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].end<=t)lo=mid+1;else hi=mid}
   }
   const item=list[lo],k=++item.used,p=item.firstPart
   // A sphere has no wall, so the first coordinate never affects it.
   const w=item.sphere?0:fraction(k*.8191725133961645+item.dw)
   item.sample(out,j,w,fraction(k*.6710436067037893+item.du),fraction(k*.5497004779019702+item.dv))
   out[j+3]=1;out[j+7]=.35
   out[j+8]=item.rgb[0];out[j+9]=item.rgb[1];out[j+10]=item.rgb[2];out[j+11]=p
 }
 return out
}
