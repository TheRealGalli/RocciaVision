// Display transform for the linear RGB/depth pair returned by raster().
// Particles emit light at a single camera-space depth. They do not write Z.
const maxPoints=100000, maxTests=32*1024*1024
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

function check(ok,message) {
  if (!ok) throw TypeError('compose: '+message)
}
function data(object,key) {
  const d=Object.getOwnPropertyDescriptor(object,key)
  if (!d?.enumerable || !Object.hasOwn(d,'value') || d.value===undefined) throw TypeError('compose: expected JSON data for '+key)
  return d.value
}
function vector(v) {
  check(Array.isArray(v)&&v.length===3,'expected XYZ vector')
  for(let i=0;i<3;i++) number(data(v,i),-1e9,1e9)
  return v
}
function number(v,a,b) {
  if (!Number.isFinite(v) || v<a || v>b) throw RangeError('compose: expected number in '+a+'..'+b)
  return v
}
function unit(v) {
  const n=Math.hypot(...v)
  check(n>1e-14,'degenerate camera')
  return v.map(q=>q/n)
}
function cameraBasis(camera,height) {
  check(camera && typeof camera==='object','missing camera')
  const eye=vector(data(camera,'eye')),target=vector(data(camera,'target'))
  const forward=unit(sub(target,eye))
  const right=unit(cross(forward,unit(vector(data(camera,'up')))))
  const fov=number(data(camera,'fov'),0,180)
  const focal=height/2/Math.tan(fov*Math.PI/360)
  check(fov>0 && fov<180 && focal<=1e12,'invalid fov')
  return {eye,forward,right,up:cross(right,forward),focal}
}
function color(c) {
  check(typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c),'expected #rrggbb')
  return Number.parseInt(c.slice(1),16)
}
const linear=Float64Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4)

// Use a monotone display LUT. The quadratic grid keeps sub-code precision
// in the darks without evaluating a fractional power on every pixel.
const display=Uint8Array.from({length:32769},(_,i)=>{
  const x=8*(i/32768)**2
  const y=Math.min(1,x*(2.51*x+.03)/(x*(2.43*x+.59)+.14))
  return Math.round(255*(y<=.0031308 ? 12.92*y : 1.055*y**(1/2.4)-.055))
})
const encode=x=>x>=8?255:display[Math.round(Math.sqrt(Math.max(0,x)*.125)*32768)]

// Integrate (1-u²)² exactly over the part of a pixel inside the support.
// Its product in X and Y is a compact smooth footprint, with no samples
// outside the bounds. Use the interval midpoint to avoid subtracting two
// nearly equal antiderivatives for very large splats.
function weight(i,center,r) {
  const a=Math.max(i-center,-r),b=Math.min(i+1-center,r)
  if (b<=a) return 0
  const m=((a+b)/(2*r))**2, h=((b-a)/(2*r))**2
  return (b-a)*Math.max(0,(1-m)**2+(2*m-2/3)*h+h*h/5)
}

function project(points,camera,w,h,stats) {
  const {eye,forward,right,up,focal}=cameraBasis(camera,h)
  check(Array.isArray(points) && points.length<=maxPoints,'up to 100000 points')
  stats.points=points.length
  const prepared=[]
  for(let i=0;i<points.length;i++){
    const p=data(points,i)
    check(p&&typeof p==='object'&&!Array.isArray(p),'expected point')
    const v=sub(vector(data(p,'position')),eye)
    const rgb=color(data(p,'color')),intensity=number(data(p,'intensity'),0,1e8)
    const radius=number(data(p,'radius'),1e-12,1e6)
    const z=dot(v,forward)
    if(z<.01){stats.clipped++; continue}
    const scale=focal/z,x=w/2+dot(v,right)*scale,y=h/2-dot(v,up)*scale
    // A subpixel emitter gets a minimum filtered footprint while retaining
    // its original integral. Light fades continuously with projected area.
    const raw=radius*scale, r=Math.sqrt(raw*raw+.65*.65)
    const x0=Math.max(0,Math.floor(x-r)), x1=Math.min(w,Math.ceil(x+r))
    const y0=Math.max(0,Math.floor(y-r)), y1=Math.min(h,Math.ceil(y+r))
    if(x1<=x0 || y1<=y0){stats.clipped++; continue}
    stats.tests+=(x1-x0)*(y1-y0)
    check(stats.tests<=maxTests,'projected particle area exceeds 33554432 tests')
    const gain=intensity*(raw/r)**2
    prepared.push({x,y,z:Math.fround(z),r,x0,x1,y0,y1,
      red:gain*linear[rgb>>>16],green:gain*linear[(rgb>>>8)&255],blue:gain*linear[rgb&255]})
  }
  return prepared
}

function splat(prepared,w,rgb,depth,stats) {
  const hdr=new Float32Array(rgb), horizontal=new Float64Array(w)
  for(const p of prepared){
    for(let i=p.x0;i<p.x1;i++)horizontal[i]=weight(i,p.x,p.r)
    let front=0,behind=0
    for(let j=p.y0;j<p.y1;j++){
      const v=weight(j,p.y,p.r)
      for(let i=p.x0;i<p.x1;i++){
        const pixel=j*w+i
        if(p.z>=depth[pixel]){behind++;continue}
        const q=horizontal[i]*v, k=3*pixel
        hdr[k]+=p.red*q
        hdr[k+1]+=p.green*q
        hdr[k+2]+=p.blue*q
        front++
      }
    }
    if(front){
      stats.visible++
      stats.contributions+=front
      if(behind)stats.partial++
    }else stats.occluded++
  }
  return hdr
}

// Separable sliding box, transposing on output. Two rounds yield a tent
// kernel. Black padding outside the sensor avoids reflecting its edges.
function box(source,target,w,h,r) {
  const inv=1/(2*r+1)
  for(let y=0;y<h;y++){
    const row=y*w
    let sum=0
    for(let x=0;x<=r&&x<w;x++)sum+=source[row+x]
    for(let x=0;x<w;x++){
      target[x*h+y]=Math.max(0,sum*inv)
      if(x>=r)sum-=source[row+x-r]
      if(x+r+1<w)sum+=source[row+x+r+1]
    }
  }
}

function finish(hdr,w,h,exposure,bloom) {
  const n=w*h,rgba=new Uint8Array(4*n),gain=2**exposure
  const glow=bloom?new Float32Array(n):null, scratch=bloom?new Float32Array(n):null
  const radius=Math.max(1,Math.min(32,Math.round(Math.min(w,h)/100)))
  for(let channel=0;channel<3;channel++){
    if(bloom){
      // Soft knee above 0.5. Cap extracted energy per pixel, keeping hue.
      for(let i=0,k=0;i<n;i++,k+=3){
        const peak=Math.max(hdr[k],hdr[k+1],hdr[k+2])*gain
        const excess=Math.max(0,peak-.5)
        glow[i]=excess?hdr[k+channel]*gain/peak*Math.min(16,excess*excess/(excess+.5)):0
      }
      for(let pass=0;pass<2;pass++){
        box(glow,scratch,w,h,radius)
        box(scratch,glow,h,w,radius)
      }
    }
    for(let i=0;i<n;i++){
      const x=hdr[i*3+channel]*gain+(glow?glow[i]*bloom:0)
      rgba[i*4+channel]=encode(x)
    }
  }
  for(let k=3;k<rgba.length;k+=4)rgba[k]=255
  return rgba
}

export function compose({width,height,camera,rgb,depth,points=[],bloom=0,exposure=0}) {
  for(const v of [width,height])check(Number.isInteger(v)&&v>=1&&v<=4096,'invalid frame size')
  const n=width*height
  check(n<=9000000,'expected at most 9000000 pixels')
  check(rgb instanceof Float32Array&&rgb.length===n*3,'expected linear RGB Float32Array')
  check(depth instanceof Float32Array&&depth.length===n,'expected depth Float32Array')
  number(bloom,0,2)
  number(exposure,-20,20)
  const stats={points:0,visible:0,occluded:0,clipped:0,partial:0,tests:0,contributions:0,bloom,exposure}
  const prepared=project(points,camera,width,height,stats)
  for(let i=0;i<rgb.length;i++)if(!(rgb[i]>=0&&Number.isFinite(rgb[i])))throw RangeError('compose: invalid radiance')
  for(let i=0;i<n;i++)if(!(depth[i]>0))throw RangeError('compose: invalid depth')
  const hdr=prepared.length?splat(prepared,width,rgb,depth,stats):rgb
  return {rgba:finish(hdr,width,height,exposure,bloom),stats}
}

export const example={
  width:64,height:40,camera:{eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:48},
  background:'#10131b',plane:3,bloom:.2,exposure:0,
  points:[
    {position:[-.55,0,.4],radius:.19,color:'#ef721a',intensity:3},
    {position:[.55,0,-.4],radius:.19,color:'#34bcff',intensity:3}
  ]
}

// A small, JSON-only check. A uniform plane at positive camera-space depth
// can hide the sources behind it. No rasterizer, file or GPU is necessary.
export function run(input) {
  check(input&&typeof input==='object'&&!Array.isArray(input),'expected diagnostic options')
  const config=Object.create(null)
  for(const k of Reflect.ownKeys(input)){
    check(Object.hasOwn(example,k),'unknown diagnostic option')
    config[k]=data(input,k)
  }
  const {width,height,camera,background='#000000',plane=Infinity,points,bloom,exposure}=config
  for(const v of [width,height])check(Number.isInteger(v)&&v>=1&&v<=512,'invalid diagnostic size')
  if('plane' in config)number(plane,1e-6,1e8)
  const c=color(background),n=width*height
  const rgb=new Float32Array(3*n),depth=new Float32Array(n).fill(plane)
  for(let i=0;i<n;i++){
    rgb[3*i]=linear[c>>>16]
    rgb[3*i+1]=linear[(c>>>8)&255]
    rgb[3*i+2]=linear[c&255]
  }
  const {rgba,stats}=compose({width,height,camera,rgb,depth,points,bloom,exposure})
  let peak=0,at=0
  for(let i=0;i<n;i++){
    const level=Math.max(rgba[4*i],rgba[4*i+1],rgba[4*i+2])
    if(level>peak){peak=level;at=i}
  }
  return {width,height,stats,brightest:{x:at%width,y:Math.floor(at/width),rgb:Array.from(rgba.subarray(at*4,at*4+3))}}
}
