import {interfaceRay} from './optics.js'

// Original convex study cut. Half spaces n·p <= h in units of girdle radius.
// The camera sits at +Z. Positive Y is up. Spin precedes tilt.
function cut(angle) {
  const planes=[]
  const tilt=.62, c=Math.cos(tilt), s=Math.sin(tilt)
  function ring(count,phase,radial,vertical,offset) {
    for(let i=0;i<count;i++){
      const a=angle+phase+i*2*Math.PI/count
      const x=radial*Math.cos(a),z=radial*Math.sin(a)
      planes.push({x,y:vertical*c-z*s,z:vertical*s+z*c,h:offset})
    }
  }
  ring(1,0,0,1,.352)
  ring(8,0,.47,1,.577)
  ring(8,Math.PI/8,.735,1,.778)
  ring(16,Math.PI/16,.95,1,.975)
  ring(16,Math.PI/16,1,0,1)
  ring(16,Math.PI/16,1.04,-1,1.067)
  ring(8,0,.865,-1,.925)
  ring(1,0,0,-1,.907)
  return planes
}

// White softboxes, cold strips, dark flags and a warm rim in a distant studio.
function studio([x,y,z]){
  const phi=Math.atan2(z,x)
  const strip=(a,w)=>Math.exp(-((Math.sin(phi-a)/w)**2))
  const key=strip(-.25,.19)*Math.exp(-(((y-.45)/.42)**4))
  const edge=strip(.42,.033)*Math.exp(-(((y-.03)/.87)**4))
  const rim=strip(1.09,.07)*Math.exp(-(((y+.1)/.4)**4))
  const sky=Math.exp(-(((y-.83)/.06)**2))
  const band=Math.exp(-(((y+.16)/.053)**2))
  const base=.003+.044*(1+y)**2+15*key+7*sky+24*edge
  return [base+7*rim+.35*band,1.26*base+4.8*rim+1.25*band,1.55*base+2.7*rim+3*band]
}

// Parallel rays with identical face histories share all interface events.
// Cache only visited paths and never carry a cache across previews.
function tracer(angle,ior) {
  const planes=cut(angle)
  const events=new Map()
  function scatter(id,face,direction,entry){
    let event=events.get(id)
    if(event)return event
    const {x,y,z}=planes[face]
    const ray=interfaceRay({normal:[x,y,z],direction,iorFrom:entry?1:ior,iorTo:entry?ior:1})
    const outgoing=entry?ray.reflected:ray.refracted
    const light=outgoing?studio(outgoing):[0,0,0]
    const keep=entry?1-ray.fresnel:ray.fresnel
    event={light,keep,d:entry?ray.refracted:ray.reflected}
    events.set(id,event)
    return event
  }
  const incident=[0,0,-1]
  return function trace(x,y,rgb){
    let front=Infinity,back=-Infinity,face=-1
    for(let j=0;j<planes.length;j++){
      const p=planes[j],h=p.h-x*p.x-y*p.y
      if(p.z>1e-12){
        const z=h/p.z
        if(z<front){front=z;face=j}
      }else if(p.z< -1e-12)back=Math.max(back,h/p.z)
      else if(h<0)return
      if(back>=front)return
    }
    let z=front, id=face+1, e=scatter(id,face,incident,true)
    let r=1,g=1,b=1
    // Trace up to seven internal encounters, accumulating transmitted light
    // and carrying the reflected fraction. A trapped ray ends dark.
    for(let bounce=0;bounce<=7;bounce++){
      rgb[0]+=r*(1-e.keep)*e.light[0]
      rgb[1]+=g*(1-e.keep)*e.light[1]
      rgb[2]+=b*(1-e.keep)*e.light[2]
      if(bounce===7||e.keep*b<.001)break
      const [dx,dy,dz]=e.d
      let length=Infinity,next=-1
      for(let j=0;j<planes.length;j++){
        const p=planes[j],dot=p.x*dx+p.y*dy+p.z*dz
        if(dot<=1e-12||j===face)continue
        const t=(p.h-p.x*x-p.y*y-p.z*z)/dot
        if(t>=-1e-10&&t<length){length=Math.max(0,t);next=j}
      }
      if(next<0)break
      // Approximate spectral attenuation with three fixed Beer coefficients.
      r*=e.keep*Math.exp(-.60*length)
      g*=e.keep*Math.exp(-.17*length)
      b*=e.keep*Math.exp(-.055*length)
      x+=length*dx;y+=length*dy;z+=length*dz
      id=id*(planes.length+1)+next+1
      face=next
      e=scatter(id,face,e.d,false)
    }
  }
}

function display(v) {
  const x=v/(1+v)
  return 255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)
}

/**
 * Small, deterministic, opaque RGBA8 study in sRGB for ImageData.
 * angle in radians, ior dimensionless. Orthographic camera, no dispersion,
 * no ground caustics. This is a material preview, not a cut certification.
 */
export function gemPreview(options){
  const allowed=['width','height','angle','ior']
  if(!options||typeof options!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(options))||
    Reflect.ownKeys(options).some(k=>{
      const d=Object.getOwnPropertyDescriptor(options,k)
      return !allowed.includes(k)||!d.enumerable||!Number.isFinite(d.value)
    }))throw new TypeError('gemPreview expects width, height, angle, ior as finite numbers')
  const {width,height,angle=0,ior=2.42}=options
  if(![width,height].every(x=>Number.isInteger(x)&&x>=1&&x<=640)||width*height>153600)
    throw new RangeError('gemPreview dimensions must be 1..640 with at most 153600 pixels')
  if(ior<1.3||ior>2.5)throw new RangeError('gemPreview ior must be 1.3..2.5')
  const trace=tracer(angle%(2*Math.PI),ior),pixel=Math.max(2.21/width,1.74/height)
  const image=new Uint8ClampedArray(width*height*4),rgb=[0,0,0]
  for(let j=0,i=0;j<height;j++)for(let k=0;k<width;k++,i+=4){
    const x=(k+.5-width/2)*pixel,y=(height/2-j-.5)*pixel-.057
    rgb[0]=rgb[1]=rgb[2]=0
    trace(x,y,rgb)
    image[i]=display(rgb[0])
    image[i+1]=display(rgb[1])
    image[i+2]=display(rgb[2])
    image[i+3]=255
  }
  return image
}
