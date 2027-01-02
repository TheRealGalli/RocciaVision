// Continuous contact diagnostic for normalized solids scenes. Check the
// closed timeline, including the final key even if no frame is exposed there.
// The camera is its pinhole only. No collision response or shutter sampling.
const segmentLimit = 262144
const maxExamples = 8
const delta = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
const clamp = t => Math.max(0,Math.min(1,t))

function body(id,radius,base,track,end) {
  // Match motion.js before the first key and after the last.
  const keys = track ? track.keys.slice() : [[0,base]]
  if (keys[0][0]>0) keys.unshift([0,keys[0][1]])
  if (keys.at(-1)[0]<end) keys.push([end,keys.at(-1)[1]])
  return {id,radius,keys}
}

function position(keys,i,t) {
  const [end,right] = keys[i]
  if (t===end) return right
  const [start,left] = keys[i-1]
  const forward = t-start <= end-t
  const a = forward ? left : right, b = forward ? right : left
  const u = (forward ? t-start : end-t)/(end-start)
  return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u]
}

// Merge the two sets of breakpoints in one pass. Each relative segment is
// affine in u in [0,1]. Project the origin onto its line, then step back by
// half the contact chord. This avoids large cancelling discriminant terms.
function checkPair(a,b,report) {
  const radius = a.radius+b.radius
  let i=1,j=1,t=0,p=delta(a.keys[0][1],b.keys[0][1])
  let minimum=Infinity,closestSeconds=0,entrySeconds=null
  while (i<a.keys.length) {
    if (report.segments===segmentLimit) {
      report.truncated=true
      return
    }
    report.segments++
    const end = Math.min(a.keys[i][0],b.keys[j][0])
    const q = delta(position(a.keys,i,end),position(b.keys,j,end))
    const [x,y,z] = p, dx=q[0]-x, dy=q[1]-y, dz=q[2]-z
    const length2 = dx*dx+dy*dy+dz*dz
    const projection = length2 ? -(x*dx+y*dy+z*dz)/length2 : 0
    const u = clamp(projection)
    const distance = u===1 ? Math.hypot(...q) : Math.hypot(x+u*dx,y+u*dy,z+u*dz)
    if (distance<minimum) {
      minimum=distance
      closestSeconds = u===1 ? end : t+u*(end-t)
    }
    // A tangent is contact. Allow for roundoff of projection on long sweeps.
    const tolerance = 16*Number.EPSILON*Math.max(radius,Math.abs(dx),Math.abs(dy),Math.abs(dz))
    if (entrySeconds===null && distance<=radius+tolerance) {
      const initial = Math.hypot(x,y,z)
      if (initial<=radius || u===0) entrySeconds=t
      else {
        const h = Math.hypot(x+projection*dx,y+projection*dy,z+projection*dz)
        const half = Math.sqrt(Math.max(0,(radius-h)*(radius+h))/length2)
        // When the line projection lies far beyond the segment, the
        // difference of roots loses precision for slow glancing motion.
        // Recover the smaller root from their product in that case.
        const entry = half>projection/2
          ? Math.min(u,(initial-radius)*(initial+radius)/(length2*(projection+half)))
          : Math.min(u,projection-half)
        entrySeconds = entry===1 ? end : t+entry*(end-t)
      }
    }
    if (end===a.keys[i][0]) i++
    if (end===b.keys[j][0]) j++
    p=q
    t=end
  }
  report.checkedPairs++
  if (entrySeconds===null) return
  report.contactPairs++
  const contacts = report.contacts
  if (contacts.length===maxExamples && entrySeconds>=contacts.at(-1).entrySeconds) return
  const row = {pair:[a.id,b.id],entrySeconds,closestSeconds,gap:minimum-radius}
  let k=contacts.length
  while (k && contacts[k-1].entrySeconds>entrySeconds) k--
  contacts.splice(k,0,row)
  if (contacts.length>maxExamples) contacts.pop()
}

export function sweepContacts(scene) {
  const {duration} = scene
  const tracks = new Map(scene.tracks.map(track=>[track.path,track]))
  const bodies = []
  const excluded = {count:0,byReason:{},examples:[]}
  function skip(id,reason) {
    excluded.count++
    excluded.byReason[reason] = (excluded.byReason[reason] || 0)+1
    if (excluded.examples.length<maxExamples) excluded.examples.push({id,reason})
  }
  const eye = tracks.get('camera.eye')
  const camera = !eye || eye.ease==='linear'
  if (camera) bodies.push(body('camera.eye',0,scene.camera.eye,eye,duration))
  else skip('camera.eye',eye.ease)
  for (const {id,shape,center,size} of scene.objects) {
    const track = tracks.get('objects.'+id+'.center')
    if (shape!=='sphere') skip(id,'shape')
    else if (tracks.has('objects.'+id+'.size')) skip(id,'size-track')
    else if (size[0]!==size[1] || size[0]!==size[2]) skip(id,'ellipsoid')
    else if (track && track.ease!=='linear') skip(id,track.ease)
    else bodies.push(body(id,size[0]/2,center,track,duration))
  }
  const n = bodies.length
  const report = {schema:'roccia.solids.sweep/1',duration,spheres:n-Number(camera),camera,excluded,
    totalPairs:n>1 ? n*(n-1)/2 : 0,checkedPairs:0,segments:0,segmentLimit,truncated:false,contactPairs:0,contacts:[]}
  for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
    checkPair(bodies[i],bodies[j],report)
    if (report.truncated) return report // Discard any partial pair.
  }
  return report
}
