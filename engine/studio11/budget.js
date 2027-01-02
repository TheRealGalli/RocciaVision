// One streamed frame at a time. Counts refer to geometry after instancing.
// No allocation, clock measurement or hardware lookup based on scene size.
import {types} from 'node:util'

const MiB=1048576
const limits=Object.freeze({
  internalSide:4096,internalPixels:9000000,instances:16384,vertices:2000000,
  triangles:2000000,points:100000,filmFrames:18000,filmFps:60
})
export const example={
  width:1920,height:1080,frames:72,fps:24,instances:40,triangles:28000,
  vertices:16200,points:1200,ss:2,temporal:2,ramMiB:8192
}

// Diagnostic inputs can exceed render limits. Keep all work products exact
// integers even when reporting a job which must be reduced before rendering.
const ranges={
  width:[1,16384],height:[1,16384],frames:[1,100000],fps:[1,240],
  instances:[0,1e8],triangles:[0,1e8],vertices:[0,1e8],points:[0,1e8],
  lights:[0,16],ss:[1,3],temporal:[1,8],ramMiB:[1,4194304]
}
function parse(input) {
  if(!input||typeof input!=='object'||types.isProxy(input)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(input)))
    throw TypeError('budget: expected a plain JSON object')
  const cfg={}
  for(const key of Reflect.ownKeys(input)){
    const d=Object.getOwnPropertyDescriptor(input,key)
    if(!Object.hasOwn(ranges,key)||!d.enumerable||!Object.hasOwn(d,'value'))
      throw TypeError('budget: unexpected field or accessor')
    const [min,max]=ranges[key],v=d.value
    if(!(key==='fps'?Number.isFinite(v):Number.isSafeInteger(v))||v<min||v>max)
      throw RangeError('budget: '+key+' must be '+(key==='fps'?'':'an integer ')+min+'..'+max)
    cfg[key]=v
  }
  for(const key of Object.keys(ranges))
    if(key!=='lights'&&key!=='ramMiB'&&!Object.hasOwn(cfg,key))throw TypeError('budget: missing '+key)
  return cfg
}

function estimate(c){
  const {width,height,ss,temporal,frames,instances,vertices,triangles,points}=c
  const w=width*ss,h=height*ss,pixels=w*h,output=width*height
  const ramMiB=c.ramMiB??8192
  // Planning allowance, not a reservation. Leave space for the OS and client.
  const allowanceBytes=Math.floor(ramMiB*MiB/(ramMiB<=8192?4:2))
  const runtimeBytes=192*MiB
  const geometryBytes=instances*1024+vertices*128+triangles*48+points*256
  // HDR RGB + float depth + compositing/bloom scratch + RGBA8.
  const rasterBytes=pixels*(12+4+24+4)
  // Allow for linear accumulation at internal size and one reduced frame.
  const accumulationBytes=(temporal>1?12*pixels:0)+(ss>1?12*output:0)
  // Staging, conversion and encoder buffers for one streaming job.
  const outputBytes=output*(frames>1?40:16)
  const workingBytes=runtimeBytes+geometryBytes+rasterBytes+accumulationBytes+outputBytes
  const memory={ramMiB,assumed:!Object.hasOwn(c,'ramMiB'),allowanceBytes,workingBytes,
    deficitBytes:Math.max(0,workingBytes-allowanceBytes),runtimeBytes,geometryBytes,
    rasterBytes,accumulationBytes,outputBytes}
  const reasons=[]
  if(w>limits.internalSide||h>limits.internalSide)reasons.push('internal-side-limit')
  if(pixels>limits.internalPixels)reasons.push('internal-pixel-limit')
  if(frames>1&&(width<16||height<16||width%2||height%2))reasons.push('film-size')
  if(memory.deficitBytes)reasons.push('memory-allowance')
  return {internal:{width:w,height:h,pixels},memory,reasons}
}

// Preserve the requested duration, geometry and frame rate. Try reducing
// sample counts before resolution. Search a fixed, bounded set of scales.
function fallback(c){
  const film=c.frames>1
  const quantize=n=>film?Math.max(16,2*Math.floor(n/2)):Math.max(1,Math.floor(n))
  const at=s=>({...c,width:quantize(c.width*s),height:quantize(c.height*s)})
  const trial=at(1)
  for(const temporal of new Set([c.temporal,1])){
    for(let ss=c.ss;ss>=1;ss--){
      const v={...trial,ss,temporal}
      if(!estimate(v).reasons.length)return v
    }
  }
  const smaller=s=>({...at(s),ss:1,temporal:1})
  let lo=0,hi=1
  if(estimate(smaller(lo)).reasons.length)return null
  for(let i=0;i<24;i++){
    const mid=(lo+hi)/2
    if(estimate(smaller(mid)).reasons.length)hi=mid
    else lo=mid
  }
  return smaller(lo)
}

export function run(input,visibility='auto'){
  if(!['auto','direct','prepass'].includes(visibility))throw Error('budget: visibility')
  const c=parse(input)
  const {width,height,frames,fps,instances,vertices,triangles,points,ss,temporal}=c
  const reasons=[],warnings=[],recommendations=[]
  for(const key of ['instances','triangles','vertices','points']){
    if(c[key]>limits[key])reasons.push(key+'-limit')
  }
  if(reasons.length)recommendations.push('reduce-scene-or-lod')
  if(frames>limits.filmFrames)reasons.push('film-frame-limit')
  if(fps>limits.filmFps)reasons.push('film-fps-limit')
  if(frames>limits.filmFrames||fps>limits.filmFps)
    recommendations.push('review-film-clock')
  const fixed=reasons.length>0
  const {internal,memory,reasons:resizable}=estimate(c)
  reasons.push(...resizable)
  const passes=frames*temporal
  const prepass=visibility==='prepass'||(visibility==='auto'&&c.lights>=8&&instances>=128&&internal.pixels>=262144)
  const geometryPasses=passes*(prepass?2:1)
  const work={passes,geometryPasses,depthPrepass:prepass,outputPixels:width*height*frames,pixelSamples:internal.pixels*passes,
    transformedVertices:vertices*geometryPasses,triangleVisits:triangles*geometryPasses,
    pointVisits:points*passes,instanceVisits:instances*geometryPasses,
    rawRgbaBytes:width*height*frames*4,seconds:frames>1?frames/fps:null}
  const pass=!reasons.length
  const alternative=pass||fixed?null:fallback(c)
  if(memory.assumed)warnings.push('assumed-8192-MiB')
  if(vertices>262144)warnings.push('check-per-mesh-vertex-limit')
  if(points)warnings.push('projected-particle-area-unmeasured')
  if(triangles)warnings.push('projected-triangle-coverage-unmeasured')
  if(memory.ramMiB<=8192)recommendations.push('one-job-at-a-time')
  if(!memory.deficitBytes&&memory.workingBytes>.8*memory.allowanceBytes)
    warnings.push('low-memory-margin')
  if(ss*ss*temporal>8)recommendations.push('compare-single-frame-first')
  if(resizable.includes('film-size'))recommendations.push('check-aspect-after-even-sizing')
  if(alternative){
    if(alternative.ss<ss)recommendations.push('reduce-supersampling')
    if(alternative.temporal<temporal)recommendations.push('reduce-time-samples')
    if(alternative.width<width||alternative.height<height)recommendations.push('reduce-output-size')
  }else if(memory.deficitBytes)recommendations.push('review-memory-or-geometry')
  return {schema:'roccia.studio11.budget/1',pass,reasons,warnings,limits:{...limits},
    internal,work,memory,recommendations,fallback:alternative}
}
