import {createCanvas} from '@napi-rs/canvas'
import {exposureTime} from './camera-check.js'
import {regionBounds} from './cpu-raster.js'
import {renderPair,canvasOf} from './render.js'
import {pixelDifference} from './difference.js'

// Keep the two passes together within one 384² x 2 preview's ray budget.
const budget=384*384*2
const maxSide=192
function centered([w,h],samples){
  const side=Math.min(128,Math.floor(Math.sqrt(budget/samples)))
  const width=Math.min(w,side),height=Math.min(h,side)
  return {x:Math.floor((w-width)/2),y:Math.floor((h-height)/2),width,height}
}

function strip(left,right,a,b,mode) {
  const {width:w,height:h}=left
  const zoom=Math.max(1,Math.min(12,Math.floor(288/Math.max(w,h))))
  const col=Math.max(156,w*zoom), y=28
  const canvas=createCanvas(3*col+4,h*zoom+y)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#100f0d'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.imageSmoothingEnabled=false
  ctx.font='12px monospace'
  function place(index,frame,title){
    const x=(col+2)*index
    ctx.fillStyle=index===1?'#ff791f':'#fff3c9'
    ctx.fillText(title,x+8,18,col-16)
    const origin=[x+Math.floor((col-w*zoom)/2),y]
    ctx.drawImage(canvasOf(frame),...origin,w*zoom,h*zoom)
    return origin
  }
  const label=p=>mode==='seconds'?Number(p.seconds.toPrecision(10))+' s':
    mode==='temporal'?p.temporal+(p.temporal===1?' time sample':' time samples'):mode==='seed'?'seed '+p.seed:p.samples+' spp'
  a.origin=place(0,left,'A   '+label(a))
  b.origin=place(1,right,'B   '+label(b))
  const data=Uint8ClampedArray.from(left.data,(v,i)=>i%4===3?255:4*Math.abs(v-right.data[i]))
  const deltaOrigin=place(2,{width:w,height:h,data},'|A - B|   x4')
  return {canvas,zoom,deltaOrigin}
}

// A/B before grading. Preserve the native shutter clock and vary only one
// input, so grain, vignette and halation cannot mask a sampling error.
export async function detail(scene,{backend,seconds,revision,region,testSamples,testSeed,signal,
  temporal,shutter,testSeconds,testTemporal}){
  signal?.throwIfAborted()
  const {samples,seed,size}=scene
  const keys=[testSamples,testSeed,testSeconds,testTemporal]
  if(keys.filter(k=>k!==undefined).length>1)
    throw Error('detail: choose only one of testSamples, testSeed, testSeconds and testTemporal')
  const mode=testSeconds!==undefined?'seconds':testTemporal!==undefined?'temporal':testSeed!==undefined?'seed':'samples'
  if(mode==='seconds'&&(!Number.isFinite(testSeconds)||testSeconds<0||testSeconds>scene.duration||testSeconds===seconds))
    throw RangeError('detail: testSeconds must be a different instant in the scene')
  if(mode==='temporal'&&(!Number.isInteger(testTemporal)||testTemporal<1||testTemporal>8||testTemporal===temporal||!shutter))
    throw RangeError('detail: testTemporal requires a different count in 1..8 and a positive shutter')
  if(mode==='seed'&&(!Number.isInteger(testSeed)||testSeed<0||testSeed>0xffffffff||testSeed===seed))
    throw RangeError('detail: testSeed must be a different integer in 0..4294967295')
  if(mode==='samples'&&testSamples===undefined)testSamples=samples===256?128:Math.min(256,2*samples)
  if(mode==='samples'&&(!Number.isInteger(testSamples)||testSamples<1||testSamples>256||testSamples===samples))
    throw RangeError('detail: testSamples must be a different integer in 1..256')
  function exposure(samples,seed,seconds,temporal){
    const count=shutter?temporal:1
    const times=Array.from({length:count},(_,k)=>exposureTime(seconds,k,count,shutter,scene.fps,scene.duration))
    return {samples,seed,seconds,temporal:count,shutter,times}
  }
  const a=exposure(samples,seed,seconds,temporal)
  const b=exposure(testSamples??samples,testSeed??seed,testSeconds??seconds,testTemporal??temporal)
  const total=a.samples*a.temporal+b.samples*b.temporal
  const bounds=regionBounds(size,region===undefined?centered(size,total):region)
  const {x,y,width,height}=bounds
  const rays=width*height*total
  if(width>maxSide||height>maxSide||rays>budget)
    throw RangeError('detail: reduce region to at most 192 per side and '+Math.floor(budget/total)+' pixels total')
  const other=b.samples===samples&&b.seed===seed?scene:{...scene,samples:b.samples,seed:b.seed}
  const {left,right,...driver}=await renderPair(scene,other,{backend,signal,region:bounds,exposures:[a,b]})
  const difference=pixelDifference(left,right)
  const rect=difference.bounds
  const fullBounds=rect?{...rect,x:rect.x+x,y:rect.y+y}:null
  return {op:'detail',mode,revision,seconds,size,region:bounds,rays,...driver,a,b,difference,fullBounds,
    ...strip(left,right,a,b,mode)}
}
