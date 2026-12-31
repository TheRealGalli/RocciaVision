// One optional instrument for the live room. Each thread keeps its particles
// through the two changes of surface. The camera looks along negative Z.
const {sin,cos,sqrt,PI,min,max,floor}=Math
const TAU=2*PI,threads=72,rings=60
const palette=['#11734e','#129860','#1bb96c','#33d986','#5dea90','#92f197',
  '#c6ef86','#f2df61','#ffcf45','#ffdd72','#ffeca2','#fff6d8']
const bins=palette.map(()=>[])
const unit=(x,fallback)=>Number.isFinite(x)?min(1,max(0,x)):fallback
const smooth=x=>x*x*(3-2*x)

// A turn of 54 threads closes the torus seam exactly. Equal areas on the
// sphere put fewer points near its poles without changing their identities.
const strands=Array.from({length:threads},(_,j)=>{
  const u=TAU*j/threads,offset=(j*7%18+.5)/18
  return {weight:cos(12*u),rows:Array.from({length:rings},(_,i)=>{
    const v=(i+offset)/rings,z=2*v-1,phi=PI*z
    return {z,r:sqrt(1-z*z),phi,c:cos(phi),s:sin(phi),a:u+.75*TAU*v}
  })}
})

export function drawField(ctx,w,h,t,controls={}){
  if(![w,h,t].every(Number.isFinite)||w<=0||h<=0)return 0
  const turn=TAU*unit(controls.turn,.5)-PI,tilt=PI*(unit(controls.tilt,.5)-.5)
  const shape=unit(controls.shape,.5),energy=unit(controls.energy,.2)
  const scale=min(w,h)*(.17+.235*unit(controls.size,.65))
  const sphere=1-smooth(min(1,2*shape)),flower=smooth(max(0,2*shape-1))
  const torus=1-sphere-flower
  const cy=cos(turn),sy=sin(turn),cx=cos(tilt),sx=sin(tilt)
  const phase=t*1.6,sway=energy*sin(phase),dot=max(.55,scale*.0048)
  for(const bin of bins)bin.length=0
  for(const {weight:strand,rows} of strands){
    for(const row of rows){
      const a=row.a
      const pulse=sin(phase-3*a+row.phi)
      const wave=sin(3*a+.55*sway+row.s*.65)
      // Rotate the fluted profile as it rises through the flower.
      const petal=cos(5*a+1.6*row.s+.4*sway)
      const tube=(.28*torus+.19*flower)*row.c
      const r=(sphere*row.r+torus*(.68+.047*wave)+flower*(.61+.23*petal)+tube)
        *(1+.018*strand+.058*energy*pulse)
      const z=sphere*row.z+torus*(.29*row.s+.14*wave)
        +flower*(.30*row.s+.16*petal+.12*wave)
      const angle=a+.09*energy*pulse
      const x=r*cos(angle),y=r*sin(angle)
      const side=cy*x+sy*z,d=cy*z-sy*x
      const up=cx*y-sx*d,depth=sx*y+cx*d
      const k=4/(4-depth)
      const light=.46+.4*depth+.09*strand+.055*(up-side)+.095*energy*pulse
      const level=min(palette.length-1,max(0,floor(light*palette.length)))
      bins[level].push(.5*w+scale*k*side,.5*h-scale*k*up,dot*k*(.95+.13*strand))
    }
  }
  ctx.save()
  try{
    const alpha=ctx.globalAlpha
    for(let i=0;i<bins.length;i++){
      const points=bins[i]
      if(!points.length)continue
      ctx.fillStyle=palette[i]
      ctx.globalAlpha=alpha*(.22+.78*i/(bins.length-1))
      ctx.beginPath()
      for(let j=0;j<points.length;j+=3){
        const x=points[j],y=points[j+1],r=points[j+2]
        ctx.moveTo(x+r,y)
        ctx.arc(x,y,r,0,TAU)
      }
      ctx.fill()
    }
  }finally{ctx.restore()}
  return threads*rings
}
