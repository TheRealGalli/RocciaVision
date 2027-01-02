import {cameraBasis,samplePattern} from './cpu-camera.js'

// Keep the upper 24 bits: every possible value is exactly representable in f32.
// Screen position and sample number select independent streams, so secondary
// rays cannot move another pixel's pattern when a surface appears or disappears.
const bit24=1/16777216
function hash(x) {
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}

// ACES filmic fit, then the sRGB transfer curve. Accumulation and exposure
// take place in linear space before this conversion.
export function linearByte(x) {
  if (!Number.isFinite(x)) throw new RangeError('solids: nonfinite radiance')
  if (x<=0) return 0
  if (x>=8) return 255
  const y=Math.min(1,x*(2.51*x+.03)/(x*(2.43*x+.59)+.14))
  return Math.round(255*(y<=.0031308 ? 12.92*y : 1.055*y**(1/2.4)-.055))
}

function yieldTurn() {
  return new Promise(resolve=>typeof setImmediate==='function'?setImmediate(resolve):setTimeout(resolve,0))
}

// Input and output use top-left pixel coordinates. Do not silently clamp a
// requested crop: two passes must sample exactly the same part of the frame.
export function regionBounds(size,region) {
  if (!Array.isArray(size)||size.length!==2||
      ![size[0],size[1]].every(n=>Number.isInteger(n)&&n>=1&&n<=4096))
    throw new RangeError('solids: size')
  const [w,h]=size
  if (region===undefined) return {x:0,y:0,width:w,height:h}
  if (!region||typeof region!=='object'||Array.isArray(region)||
      ![Object.prototype,null].includes(Object.getPrototypeOf(region))||
      Reflect.ownKeys(region).length!==4)
    throw new TypeError('solids: region requires x, y, width, height')
  const bounds={}
  for (const key of ['x','y','width','height']) {
    const field=Object.getOwnPropertyDescriptor(region,key)
    if (!field?.enumerable||!Number.isInteger(field.value))
      throw new TypeError('solids: region.'+key+' must be an integer')
    bounds[key]=field.value
  }
  const {x,y,width,height}=bounds
  if (x<0||y<0||width<1||height<1||x+width>w||y+height>h)
    throw new RangeError('solids: region outside frame')
  return bounds
}

// The synchronous shader must consume its ray immediately. Only two vectors
// and one random stream are allocated per invocation, never per camera ray.
export async function renderPixels(scene,shade,signal,region) {
  signal?.throwIfAborted()
  const {camera,size,seed,samples,exposure}=scene
  const {x:left,y:top,width,height}=regionBounds(size,region)
  const [frameWidth,frameHeight]=size
  const {forward,right,up,step}=cameraBasis(camera,frameWidth,frameHeight)
  const {eye,aperture,focus}=camera
  const focusInv=1/focus
  const pattern=samplePattern(samples)
  const scale=2**exposure/samples
  const data=new Uint8ClampedArray(width*height*4)
  const origin=[eye[0],eye[1],eye[2]],dir=[0,0,0]
  let state=0
  const rng=()=>(hash(state++)>>>8)*bit24
  let deadline=performance.now()+12
  let pixel=0,work=0
  let lastR=NaN,lastG=NaN,lastB=NaN
  // The lens and random sequence belong to the full sensor. Only writes
  // are indexed relative to the crop.
  for (let y=top;y<top+height;y++) {
    const py=frameHeight*.5-y-.5
    for (let x=left;x<left+width;x++,pixel++) {
      const px=x+.5-frameWidth*.5
      const p=hash((y*frameWidth+x)^seed)
      const sx=(p&1)?-1:1,sy=(p&2)?-1:1
      let cos=0,sin=0,shift=0
      if (aperture>0) {
        const phi=2*Math.PI*((p>>>8)*bit24)
        cos=Math.cos(phi)
        sin=Math.sin(phi)
        shift=(p>>>2)%samples
      }
      let r=0,g=0,b=0
      for (let i=0;i<samples;i++) {
        state=(p+Math.imul(i,0x9e3779b9))>>>0
        let u=(px+sx*pattern[4*i])*step
        let v=(py-sy*pattern[4*i+1])*step
        if (aperture>0) {
          // Uniform area in a circular entrance pupil. Focus is axial distance:
          // all rays through a film sample meet at the same focal plane point.
          const j=(shift+i)%samples
          const radius=aperture*Math.sqrt((j+rng())/samples)
          const a=pattern[4*j+2],c=pattern[4*j+3]
          const lx=radius*(cos*a-sin*c),ly=radius*(sin*a+cos*c)
          origin[0]=eye[0]+right[0]*lx+up[0]*ly
          origin[1]=eye[1]+right[1]*lx+up[1]*ly
          origin[2]=eye[2]+right[2]*lx+up[2]*ly
          u-=lx*focusInv
          v-=ly*focusInv
        }
        const dx=forward[0]+u*right[0]+v*up[0]
        const dy=forward[1]+u*right[1]+v*up[1]
        const dz=forward[2]+u*right[2]+v*up[2]
        const inv=1/Math.sqrt(dx*dx+dy*dy+dz*dz)
        dir[0]=dx*inv
        dir[1]=dy*inv
        dir[2]=dz*inv
        const light=shade(origin,dir,rng)
        r+=light[0]
        g+=light[1]
        b+=light[2]
        if ((++work&63)===0) {
          signal?.throwIfAborted()
          if (performance.now()>=deadline) {
            await yieldTurn()
            signal?.throwIfAborted()
            deadline=performance.now()+12
          }
        }
      }
      const k=pixel*4
      // Large stretches of backdrop or flat material need only one transform.
      if (r===lastR&&g===lastG&&b===lastB) {
        data[k]=data[k-4]
        data[k+1]=data[k-3]
        data[k+2]=data[k-2]
      } else {
        data[k]=linearByte(r*scale)
        data[k+1]=linearByte(g*scale)
        data[k+2]=linearByte(b*scale)
        lastR=r
        lastG=g
        lastB=b
      }
      data[k+3]=255
    }
  }
  signal?.throwIfAborted()
  return {width,height,data}
}
