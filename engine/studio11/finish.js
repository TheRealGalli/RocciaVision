// Display-referred, straight-alpha RGBA8 from compose. Integrate in linear
// light with coverage weighting, then unpremultiply once per output pixel.
const maxFrames=8
function area(width,height,factor) {
  if(![1,2,3].includes(factor))throw new RangeError('finish: factor must be 1, 2 or 3')
  if(![width,height].every(x=>Number.isInteger(x)&&x>=1&&x*factor<=4096)||
      width*height*factor*factor>9000000)
    throw new RangeError('finish: input exceeds 4096 per side, 9000000 pixels or invalid dimensions')
  return width*height
}

const bytes=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype),'length').get
function frame(data,n) {
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||bytes.call(data)!==n)
    throw new TypeError('finish: expected exactly '+n+' RGBA8 bytes')
}

const decode=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4
const linear=Float64Array.from({length:256},(_,i)=>decode(i/255))
// Inverse sRGB thresholds for round-to-nearest. A bin is narrower than
// the smallest interval (1/(255*12.92)), so at most one threshold remains.
const cut=Float64Array.from({length:256},(_,i)=>i===255?Infinity:decode((i+.5)/255))
const bin=new Uint8Array(4096)
for(let i=0,k=0;i<bin.length;i++) {
  if(i/4096>=cut[k])k++
  bin[i]=k
}
function encode(x) {
  if(x>=1)return 255
  const i=bin[(x*4096)|0]
  return i+Number(x>=cut[i])
}
function write(out,k,r,g,b,a,count) {
  const coverage=Math.round(a/count)
  if(!coverage)return
  out[k]=encode(r/a)
  out[k+1]=encode(g/a)
  out[k+2]=encode(b/a)
  out[k+3]=coverage
}

export function downsample(rgba,width,height,factor) {
  const n=area(width,height,factor),samples=factor*factor
  frame(rgba,4*n*samples)
  if(factor===1)return new Uint8Array(rgba)
  const out=new Uint8Array(4*n),stride=4*width*factor
  let k=0
  for(let y=0;y<height;y++) {
    for(let x=0;x<width;x++,k+=4) {
      let r=0,g=0,b=0,a=0
      const start=(y*stride+4*x)*factor
      for(let j=0;j<factor;j++) {
        let p=start+j*stride
        for(let i=0;i<factor;i++,p+=4) {
          const w=rgba[p+3]
          r+=w*linear[rgba[p]]
          g+=w*linear[rgba[p+1]]
          b+=w*linear[rgba[p+2]]
          a+=w
        }
      }
      write(out,k,r,g,b,a,samples)
    }
  }
  return out
}

export function accumulate(width,height) {
  const length=4*area(width,height,1)
  let sum,count=0,output
  function add(rgba) {
    if(output)throw new Error('finish: exposure already finished')
    if(count>=maxFrames)throw new RangeError('finish: at most 8 exposure samples')
    frame(rgba,length)
    sum??=new Float32Array(length)
    for(let i=0;i<length;i+=4) {
      const w=rgba[i+3]
      sum[i]+=linear[rgba[i]]*w
      sum[i+1]+=linear[rgba[i+1]]*w
      sum[i+2]+=linear[rgba[i+2]]*w
      sum[i+3]+=w
    }
    count++
  }
  function finish() {
    if(!count)throw new Error('finish: empty exposure')
    if(output)return output
    output=new Uint8Array(length)
    for(let i=0;i<length;i+=4)write(output,i,sum[i],sum[i+1],sum[i+2],sum[i+3],count)
    sum=undefined
    return output
  }
  return {add,finish}
}

// Tiny JSON swatches exercise the same frame paths as the renderer.
export const example={width:1,height:1,factor:2,frames:[
  [255,255,255,255, 255,255,255,255, 0,0,0,255, 0,0,0,255],
  [0,0,0,255, 0,0,0,255, 255,255,255,255, 255,255,255,255]
]}
function field(obj,key) {
  const entry=Object.getOwnPropertyDescriptor(obj,key)
  if(!entry?.enumerable||!Object.hasOwn(entry,'value'))throw new TypeError('finish: missing data field '+key)
  return entry.value
}
function list(value,limit) {
  if(!Array.isArray(value)||!value.length||value.length>limit||Reflect.ownKeys(value).length!==value.length+1)
    throw new TypeError('finish: expected a dense array of 1..'+limit+' items')
}
export function run(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==4)
    throw new TypeError('finish: expected width, height, factor, frames')
  const width=field(input,'width'),height=field(input,'height'),factor=field(input,'factor')
  const n=area(width,height,factor)
  if(width>16||height>16)throw new RangeError('finish: diagnostic limited to 16x16')
  const frames=field(input,'frames')
  list(frames,maxFrames)
  const length=n*factor*factor*4
  const source=new Uint8Array(length),exposure=accumulate(width,height)
  for(let i=0;i<frames.length;i++) {
    const row=field(frames,i)
    list(row,length)
    if(row.length!==length)throw new RangeError('finish: wrong RGBA8 frame length')
    for(let k=0;k<length;k++) {
      const value=field(row,k)
      if(!Number.isInteger(value)||value<0||value>255)throw new RangeError('finish: expected byte 0..255')
      source[k]=value
    }
    exposure.add(downsample(source,width,height,factor))
  }
  return {width,height,spatialSamples:factor*factor,temporalSamples:frames.length,rgba:Array.from(exposure.finish())}
}
