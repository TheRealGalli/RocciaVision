// Node-side preload only. Reuse Vision's 12 floats per particle and original
// part IDs. Treat returned arrays as immutable: aliases and LODs share memory.
import fs from 'node:fs'
import path from 'node:path'
import {strokeCloud} from '../stroke-cloud.js'
import {parametricCloud} from '../parametric-cloud.js'

const ROW = 12 * Float32Array.BYTES_PER_ELEMENT
const record = x => x !== null && typeof x === 'object' &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null)
function check(ok, message) {
  if (!ok) throw Error('game clouds: ' + message)
}

export function projectFile(base, source) {
  const parts = source.split('/')
  check(parts[0] === 'assets' && /.+\.rvp$/i.test(parts.at(-1)) &&
    parts.every(p => p && p !== '.' && p !== '..' && !/[\\:\x00-\x1f]/.test(p)),
    'expected assets/name.rvp')
  let file = fs.realpathSync(base)
  for (const [i, part] of parts.entries()) {
    file = path.join(file, part)
    // Reject links, FIFOs and special files before the native reader opens them.
    const stat = fs.lstatSync(file)
    check(i === parts.length - 1 ? stat.isFile() : stat.isDirectory(), 'regular files inside assets only')
  }
  return file
}

// Match recipes even when a JSON editor reorders keys. Preserve array order,
// which determines particle identity. Reject non-JSON values before deduping.
function canonical(x, depth = 0) {
  check(depth <= 12, 'recipe too deep')
  if (Array.isArray(x)) return '[' + Array.from(x, v => canonical(v, depth+1)).join(',') + ']'
  if (record(x)) return '{' + Object.keys(x).sort().map(k =>
    JSON.stringify(k) + ':' + canonical(x[k], depth+1)).join(',') + '}'
  check(typeof x === 'string' || typeof x === 'boolean' || Number.isFinite(x), 'expected finite JSON recipe values')
  return Object.is(x,-0) ? '-0' : JSON.stringify(x)
}

/**
 * Load { key: {source, count?} } into a Map of shared Float32Array views.
 * RVP1 and RVP2 default to the whole file, shorter files cap the requested
 * count. Inline strokes and parametric sources default to 32,768 points.
 * maxBytes bounds retained CPU rows, excluding transient decoder/generator
 * workspace, transport and GPU memory. Nothing is written or cached on disk.
 */
export async function loadClouds(base, models, {maxBytes = 48 * 1024 * 1024} = {}) {
  check(Number.isSafeInteger(maxBytes) && maxBytes > 0, 'invalid maxBytes')
  check(record(models) && Object.keys(models).length <= 1024, 'expected up to 1024 model keys')
  const sources = new Map(), requests = [], result = new Map()
  let budget = 0, pack
  for (const [key, spec] of Object.entries(models)) {
    check(key.trim() && key.length <= 128 && !/[\x00-\x1f]/.test(key), 'invalid model key')
    check(record(spec) && Object.keys(spec).every(k => k === 'source' || k === 'count'), key + ' needs {source,count?}')
    const {source, count} = spec
    check(count === undefined || (Number.isInteger(count) && count >= 100 && count <= 2000000),
      key + ' count must be an integer from 100 to 2000000')
    let group, size
    if (typeof source === 'string') {
      const file = projectFile(base, source)
      group = sources.get(file)
      if (!group) {
        pack ??= await import('../particle-pack.js')
        const available = pack.packHeader(file).count
        group = {file, available, count:0}
        sources.set(file, group)
      }
      size = Math.min(count ?? group.available, group.available)
    } else {
      check(record(source) && Object.hasOwn(source, 'strokes') !== Object.hasOwn(source, 'parametric'),
        key + ' needs an RVP file, strokes or parametric source')
      const id = canonical(source)
      group = sources.get(id)
      if (!group) {
        group = {source, generate:Object.hasOwn(source, 'strokes') ? strokeCloud : parametricCloud, count:0}
        sources.set(id, group)
      }
      size = count ?? 32768
    }
    budget += Math.max(0, size - group.count) * ROW
    check(budget <= maxBytes, key + ' exceeds maxBytes (' + maxBytes + '), reduce count')
    group.count = Math.max(group.count, size)
    requests.push({key, group, size})
  }

  // Preflight all row sizes before generating or decoding any point data.
  for (const group of sources.values()) {
    const {file, count} = group
    if (file) {
      group.rows = new Float32Array(12 * count)
      pack.readPackInto(file, count, group.rows) // verifies even the unused suffix
    } else group.rows = group.generate(group.source, count)
    group.views = new Map([[count, group.rows]])
  }
  for (const {key, group, size} of requests) {
    if (!group.views.has(size)) group.views.set(size, group.rows.subarray(0, size * 12))
    result.set(key, group.views.get(size))
  }
  return result
}

// Split the widest remaining cluster across its longest axis. Only the row
// offsets move, preserving native point order, part IDs and all LOD aliases.
// Each split halves the selected axis span. At most 63 splits per part.
function fitSpheres(rows,part,limit){
  const indices=part.indices
  function group(start,end,lo,hi){
    let axis=0
    for(let k=1;k<3;k++)if(hi[k]-lo[k]>hi[axis]-lo[axis])axis=k
    return {start,end,lo,hi,axis,width:hi[axis]-lo[axis]}
  }
  function bounds(start,end){
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
    for(let j=start;j<end;j++){
      const i=indices[j]
      for(let k=0;k<3;k++){
        const x=rows[i+k]
        lo[k]=Math.min(lo[k],x)
        hi[k]=Math.max(hi[k],x)
      }
    }
    return group(start,end,lo,hi)
  }
  const groups=[group(0,indices.length,part.lo,part.hi)]
  while(groups.length<limit){
    let next=0
    for(let j=1;j<groups.length;j++)if(groups[j].width>groups[next].width)next=j
    const {start,end,lo,hi,axis,width}=groups[next]
    if(width===0)break // all remaining points at coincident positions
    const mid=(lo[axis]+hi[axis])/2
    let cut=start
    for(let j=start;j<end;j++){
      const i=indices[j]
      if(rows[i+axis]<mid){
        indices[j]=indices[cut]
        indices[cut++]=i
      }
    }
    // Finite distinct float32 endpoints straddle their float64 midpoint.
    groups[next]=bounds(start,cut)
    groups.push(bounds(cut,end))
  }
  return groups.map(({start,end,lo,hi})=>{
    // On a curved arc the box centre can sit in empty space. Bias it
    // towards the samples, then enclose every point including outliers.
    const anchor=[0,0,0]
    for(let j=start;j<end;j++){
      const i=indices[j]
      for(let k=0;k<3;k++)anchor[k]+=rows[i+k]
    }
    for(let k=0;k<3;k++)anchor[k]=.5*(anchor[k]/(end-start)+(lo[k]+hi[k])*.5)
    let r2=0
    for(let j=start;j<end;j++){
      const i=indices[j]
      r2=Math.max(r2,(rows[i]-anchor[0])**2+(rows[i+1]-anchor[1])**2+(rows[i+2]-anchor[2])**2)
    }
    return {anchor,radius:Math.max(.001,Math.sqrt(r2))}
  })
}

// Estimate authored anchors on the selected source prefix once, before LOD.
// sphereCount (1..64) fits up to that many local hit spheres per part.
// Without subdivision, keep the original sphere or authored overrides.
// Scratch space for subdivision is one uint32 per selected row.
export function fitParts(rows,specs){
  check(rows instanceof Float32Array && rows.length%12===0,'invalid rows')
  check(Array.isArray(specs)&&specs.length<=256,'expected up to 256 parts')
  const ids=new Map()
  for(const s of specs){
    check(record(s)&&Number.isSafeInteger(s.id)&&s.id>=0&&s.id<=0xffffff&&!ids.has(s.id),'invalid or duplicate part')
    if(s.cylinder!==undefined||s.box!==undefined){
      check(s.sphereCount===undefined&&s.spheres===undefined&&s.radius===undefined,'choose one part shape')
      check(Array.isArray(s.anchor),'precision parts require explicit anchor')
    }
    if(s.sphereCount!==undefined){
      check(Number.isInteger(s.sphereCount)&&s.sphereCount>=1&&s.sphereCount<=64,'sphereCount must be an integer from 1 to 64')
      check(s.spheres===undefined,'sphereCount and explicit spheres are mutually exclusive')
    }
    ids.set(s.id,{lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity],r2:0,count:0,indices:null})
  }
  for(let i=0;i<rows.length;i+=12){
    const p=ids.get(rows[i+11])
    if(!p)continue
    p.count++
    for(let k=0;k<3;k++){
      p.lo[k]=Math.min(p.lo[k],rows[i+k])
      p.hi[k]=Math.max(p.hi[k],rows[i+k])
    }
  }
  for(const s of specs){
    const part=ids.get(s.id)
    check(part.count,'missing part '+s.id+' in retained points')
    check(part.lo.every(Number.isFinite)&&part.hi.every(Number.isFinite),'invalid point in part '+s.id)
    part.anchor=s.anchor??part.lo.map((v,k)=>(v+part.hi[k])/2)
    check(Array.isArray(part.anchor)&&part.anchor.length===3&&part.anchor.every(Number.isFinite),'anchor')
    part.precision=s.cylinder!==undefined||s.box!==undefined
    if(s.sphereCount>1){
      part.indices=new Uint32Array(part.count)
      part.count=0
    }
  }
  if(specs.some(s=>!ids.get(s.id).precision))for(let i=0;i<rows.length;i+=12){
    const p=ids.get(rows[i+11])
    if(!p||p.precision)continue
    if(p.indices)p.indices[p.count++]=i
    const a=p.anchor
    p.r2=Math.max(p.r2,(rows[i]-a[0])**2+(rows[i+1]-a[1])**2+(rows[i+2]-a[2])**2)
  }
  return specs.map(s=>{
    const p=ids.get(s.id)
    const {sphereCount,...spec}=s
    if(p.precision)return spec
    const part={...spec,anchor:p.anchor,radius:s.radius??Math.max(.001,Math.sqrt(p.r2))}
    if(p.indices)part.spheres=fitSpheres(rows,p,sphereCount)
    return part
  })
}
