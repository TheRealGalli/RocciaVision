// Camera looks down -Z. Apply the same frame to the complete model and
// isolated parts, so a selection never moves the object under the cursor.
const {sin,cos,min,max,hypot,PI}=Math
const bounded=(x,lo,hi,fallback)=>Number.isFinite(x)?min(hi,max(lo,x)):fallback
export function drawCloud(ctx,w,h,cloud,{turn=0,tilt=0,size=60,part=null,pin=null}={}){
  if(!cloud?.points?.length||!(w>0&&h>0))return []
  const {min:lo,max:hi}=cloud.bounds
  const [ox,oy,oz]=lo.map((x,i)=>(x+hi[i])/2)
  const radius=hypot(hi[0]-ox,hi[1]-oy,hi[2]-oz)||1
  const a=bounded(turn,-180,180,0)*PI/180,b=bounded(tilt,-90,90,0)*PI/180
  const ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b)
  const scale=min(w,h)*(.17+.0044*bounded(size,0,100,60))
  const dot=bounded(1.05*scale/Math.sqrt(cloud.points.length),1.25,5,2)
  const projected=[]
  for(const p of cloud.points){
    if(part!==null&&p.part!==part)continue
    const x=(p.position[0]-ox)/radius,y=(p.position[1]-oy)/radius,z=(p.position[2]-oz)/radius
    const d=z*ca-x*sa,depth=d*cb+y*sb
    const k=4/(4-depth)
    const u=w/2+scale*k*(x*ca+z*sa),v=h/2-scale*k*(y*cb-d*sb)
    if(u<0||u>=w||v<0||v>=h)continue
    projected.push({p,x:u,y:v,depth,k})
  }
  projected.sort((a,b)=>a.depth-b.depth)
  const hits=[]
  let selected
  ctx.save()
  try{
    const alpha=ctx.globalAlpha
    for(const {p,x,y,k,depth} of projected){
      const hit={index:p.index,x,y,part:p.part,position:p.position}
      hits.push(hit)
      if(p.index===pin)selected=hit
      const r=dot*k
      ctx.fillStyle=p.color
      ctx.globalAlpha=alpha*(.66+.34*depth)
      ctx.fillRect(x-r/2,y-r/2,r,r)
    }
    if(selected){
      const {x,y}=selected
      ctx.globalAlpha=alpha
      ctx.strokeStyle='#ffdc59'
      ctx.lineWidth=1.5
      ctx.beginPath()
      ctx.arc(x,y,9,0,2*PI)
      ctx.stroke()
      ctx.fillStyle='#fffef6'
      ctx.beginPath()
      ctx.arc(x,y,3,0,2*PI)
      ctx.fill()
    }
  }finally{ctx.restore()}
  return hits
}

// A geometry study, not a render. Mirror the angles of the stock camera
// moves and approximate changes in framing in the bounded point viewer.
export function studyPose(view,move,t,force=0){
  t=max(0,min(1,t))
  const p=t*t*(3-2*t)
  let {turn,tilt,size}=view
  switch(move){
    case 'orbit':turn+=-32+64*p;tilt+=10;break
    case 'crane':tilt+=-12+44*p;break
    case 'loop':turn+=360*p;tilt+=9;break
    case 'dolly':size+=-24+42*p;break
    case 'dive':size+=-18+58*p;tilt+=32*(1-p);break
    case 'unfold':size+=22-30*p;break
    case 'vertigo':size-=5;break
  }
  return {turn:(turn+540)%360-180,tilt:max(-90,min(90,tilt)),size:max(0,min(100,size+force*15))}
}
