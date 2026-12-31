// Camera preview of Vision's gold mask. Cloud coordinates are Y up, Z forward.
// The projected frame is in image coordinates, before any selfie mirroring.
import {packRig,faceRows} from '../engine/core/face-rig.js'

const [mx,my,m,,ex,ey,e,tilt]=packRig()
const [[drop,lift,widen]]=faceRows({A:1,EI:0,OU:0,FV:0,MBP:0})
const {abs,sqrt,sin,cos,max,min,exp}=Math
const TAU=Math.PI*2,X=318,Y=450,Z=264,focal=3800,capacity=16000
const clamp=(v,l=0,h=1)=>max(l,min(h,v))
const sm=v=>{v=clamp(v);return v*v*(3-2*v)}

// A progressive hemisphere with eye openings and extra samples along the
// moving edges. A smaller point budget always reuses a prefix of this cloud.
const cloud=[]
let candidate=0
function grow(n){
  while(cloud.length<n){
    const i=++candidate,k=i%20,u=(i*.7548776662466927)%1,v=(i*.5698402909980532)%1
    const a=TAU*u,side=k%2?1:-1
    let x,y
    if(k<14){
      const r=sqrt(1-v*v)
      x=X*r*cos(a);y=Y*r*sin(a)
    }else if(k<18){
      // A sloping lid and a separate arch, on both sides.
      const t=k<16?cos(a):2*u-1
      x=side*(ex+e*t)
      y=ey+e*(tilt*t+(k<16?.4*sin(a):1.27-.24*t*t+.09*(v-.5)))
    }else{
      x=mx+m*cos(a);y=my+m*(.09+.055*v)*sin(a)
    }
    const p=(abs(x)-ex)/e,q=(y-ey)/e-tilt*p
    const t=(x-mx)/m,b=(y-my)/m,h=abs(b),w=abs(t)
    if(k<14 && (p*p+(q/.4)**2<1 || t*t+(b/.09)**2<1))continue
    const depth=sqrt(max(0,1-(x/X)**2-(y/Y)**2))
    const bridge=exp(-((x/39)**2+((y-28)/135)**2))
    const nose=exp(-((x/58)**2+((y+47)/44)**2))
    const z=Z*depth+58*bridge+52*nose
    const nx=x*Z/(X*X)+depth*x*(116*bridge/39**2+104*nose/58**2)
    const ny=y*Z/(Y*Y)+depth*(116*bridge*(y-28)/135**2+104*nose*(y+47)/44**2)
    const norm=Math.hypot(nx,ny,depth)
    // Precompute the blink, brow, smile and open-jaw fields from face-rig.
    const lid=e*(1-sm((abs(p)-.76)/.55))*(1-sm((abs(q)-.45)/.76))
    const arch=e*(1-sm((abs(p)-.28)/1.27))*(1-sm(abs(q-1.27+.24*p*p)/1.04))
    const cheek=e*(1-sm(abs(q+1.18)/1.5))*(1-sm(abs(p-.25)/1.3))
    const hinge=sm(-b/1.48)*(1-sm((w-.6)/2.4))
    const lip=(1-sm((w-.65)/.95))*(1-sm((h-.32)/.74))
    const corner=m*sm(w/.95)*(1-sm((w-.94)/1.16))*(1-sm(h/1.5))
    const top=sm((b+.026)/.052),round=1-sm((w-.22)/.86)
    const open=round*(1-sm((h-.45)/1.15))*(1-hinge)
    cloud.push({x,y,z,nx:nx/norm,ny:ny/norm,nz:depth/norm,edge:k>=14,
      lidY:-lid*(.94*clamp(q,-.44,.44)+.12),lidZ:.09*lid,
      browY:arch*(.34-.1*p),browZ:.055*arch,
      jawX:m*t*widen*lip,jawY:m*(lift*round*top*lip-drop*((1-top)*open+.76*hinge)),jawZ:-.15*m*drop*hinge,
      smileX:.105*t*corner,smileY:.235*corner+.14*cheek,smileZ:.075*cheek})
  }
}

// Bin by light to draw with a handful of fills, without per-frame point objects.
const bins=Array.from({length:8},()=>[])
const control=(v,lo=0)=>Number.isFinite(v)?clamp(v,lo):0
export function drawMask(ctx,face,w,h,look={}){
  if(!face || ![w,h,face.x,face.y,face.width,face.height].every(Number.isFinite) ||
      w<=0||h<=0||face.width<=0||face.height<=0)return 0
  const n=Number.isFinite(look.count)?clamp(Math.floor(look.count),0,capacity):2600
  if(!n)return 0
  grow(n)
  for(const bin of bins)bin.length=0
  const {yaw=0,pitch=0,roll=0}=face
  if(![yaw,pitch,roll].every(Number.isFinite))return 0
  const cy=cos(yaw),sy=sin(yaw),cp=cos(pitch),sp=sin(pitch),cr=cos(roll),sr=sin(roll)
  const blinkL=control(face.blinkL),blinkR=control(face.blinkR)
  const browL=control(face.browL,-1),browR=control(face.browR,-1)
  const jaw=control(face.jaw),smile=control(face.smile)
  const fw=w*face.width,fh=h*face.height,sx=fw/(2*X),syFrame=fh/(2*Y)
  const radius=clamp(.19*sqrt(fw*fh/n),.65,7)
  let visible=0
  for(let i=0;i<n;i++){
    const p=cloud[i],lid=p.x<0?blinkL:blinkR,brow=p.x<0?browL:browR
    const x=p.x+p.jawX*jaw+p.smileX*smile
    const y=p.y+p.jawY*jaw+p.smileY*smile+p.lidY*lid+p.browY*brow
    const z=p.z+p.jawZ*jaw+p.smileZ*smile+p.lidZ*lid+p.browZ*brow
    const d=z*cy-x*sy,nd=p.nz*cy-p.nx*sy
    const depth=d*cp+y*sp,nz=nd*cp+p.ny*sp
    if(nz<=0)continue
    const perspective=focal/(focal-depth)
    const dx=(x*cy+z*sy)*sx*perspective,dy=(d*sp-y*cp)*syFrame*perspective
    const nx=p.nx*cy+p.nz*sy,ny=p.ny*cp-nd*sp
    const light=clamp(.69*nz+.48*ny-.54*nx)
    const shine=clamp(.83*nz+.46*ny-.31*nx)**22
    const g=clamp(.14+.46*light+.65*shine+.28*(1-nz)**2+(p.edge ? .31 : 0))
    bins[Math.floor(g*7)].push(face.x*w+cr*dx-sr*dy,face.y*h+sr*dx+cr*dy,perspective*(p.edge?1.18:1))
    visible++
  }
  ctx.save()
  try{
    const alpha=ctx.globalAlpha
    const color=typeof look.color==='string' && /^#[0-9a-f]{6}$/i.test(look.color)?look.color:'#ffd448'
    for(let i=0;i<bins.length;i++){
      const b=bins[i]
      if(!b.length)continue
      ctx.fillStyle=i===7?'#fffdf3':color
      ctx.globalAlpha=alpha*(.32+.68*i/7)
      ctx.beginPath()
      for(let j=0;j<b.length;j+=3){
        const r=radius*b[j+2]*(.75+.45*i/7)
        ctx.moveTo(b[j]+r,b[j+1])
        ctx.arc(b[j],b[j+1],r,0,TAU)
      }
      ctx.fill()
    }
  }finally{ctx.restore()}
  return visible
}
