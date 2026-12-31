// Local portrait coordinates: x to the right, y down, +z towards the viewer.
// Each part stays in object space. Projection and facial expressions are external.
const {sin,cos,PI}=Math
export function cubic([a,b,c,d],u){
  const v=1-u
  return a.map((p,i)=>v*v*v*p+3*v*v*u*b[i]+3*v*u*u*c[i]+u*u*u*d[i])
}
export function curve(points,n=24){
  if(points.length<4 || (points.length-1)%3)throw Error('Use connected cubic paths')
  let result=[points[0]]
  for(let i=0;i<points.length-1;i+=3)
    for(let j=1;j<=n;j++)result.push(cubic(points.slice(i,i+4),j/n))
  return result
}
export function eyewear({rim,bridge,bar,arm,sag=.00074,depth=226,thickness=5}){
  const lenses=[],metal=[]
  const z=x=>depth-sag*x*x
  const front=ps=>curve(ps).map(([x,y])=>[x,y,z(x)])
  for(const s of [-1,1]){
    const reflect=ps=>ps.map(([x,y,h])=>[s*x,y,h])
    const edge=reflect(front(rim))
    const back=edge.map(([x,y,h])=>[x,y,h-thickness])
    lenses.push({side:s,edge,back})
    const hinge=edge.reduce((a,b)=>a[0]*s>b[0]*s?a:b)
    const temple=reflect(curve([[s*hinge[0],hinge[1],hinge[2]],...arm]))
    metal.push({part:'arm',side:s,line:temple,width:10},
      {part:'hinge',side:s,line:temple.slice(0,6),width:15},
      {part:'rear',side:s,line:back,width:4},
      {part:'rim',side:s,line:edge,width:4})
  }
  metal.push({part:'bridge',line:front(bridge),width:7},
             {part:'bar',line:front(bar),width:3.6})
  return {lenses,metal}
}
// Inextensible guide segments, fixed roots. A spring follows the inertial
// force in head space. Integrate once per take so seeking is deterministic.
export function hairDynamics(rotations,fps){
  if(!Number.isFinite(fps)||fps<=0)throw Error('positive frame rate required')
  const steps=Math.ceil(120/fps),dt=1/(steps*fps)
  let x=0,v=0
  return rotations.map((r,i)=>{
    const a=i<2?0:(r-2*rotations[i-1]+rotations[i-2])*fps*fps*PI/180
    for(let k=0;k<steps;k++){
      v+=(-Math.max(-110,Math.min(110,a))*.62-17*v-142*x)*dt
      x+=v*dt
    }
    return x
  })
}
export function strands(guides,count,seed=11){
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  return guides.flatMap(({path,width,light},n)=>Array.from({length:count},()=>{
    const shift=(rand()-.5)*width,phase=rand()*6.28,frizz=rand()*6
    const base=curve(path,30)
    const points=base.map(([x,y,z],i)=>{
      const u=i/(base.length-1),[x0,y0]=base[Math.max(0,i-1)],[x1,y1]=base[Math.min(i+1,base.length-1)]
      const len=Math.hypot(x1-x0,y1-y0)||1
      const d=(shift+frizz*sin(phase+u*5))*(.2+.8*sin(PI*u)**.6)
      return [x-d*(y1-y0)/len,y+d*(x1-x0)/len,z+shift*.5]
    })
    return {points,flex:.45+rand()*.65,light:light*(.15+.85*rand()**3),guide:n}
  }))
}
export function bend({points,flex},force){
  const result=[points[0]]
  for(let i=1;i<points.length;i++){
    const [x,y,z]=points[i],p=points[i-1],q=result[i-1]
    const theta=force*flex*(i/(points.length-1))**1.5,c=cos(theta),s=sin(theta)
    result.push([q[0]+c*(x-p[0])-s*(y-p[1]),q[1]+s*(x-p[0])+c*(y-p[1]),z])
  }
  return result
}
