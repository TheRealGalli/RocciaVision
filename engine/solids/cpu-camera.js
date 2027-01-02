// Camera and sampling tables are shared by CPU and GPU.
function unit(x,y,z) {
  const d=Math.hypot(x,y,z)
  if (!(d>0 && Number.isFinite(d))) throw new RangeError('solids: degenerate camera')
  return [x/d,y/d,z/d]
}
function normal(a,b) {
  return unit(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
}

export function cameraBasis(camera,width,height) {
  const {eye,target,up,fov}=camera
  if (!(Number.isFinite(fov)&&fov>0&&fov<180&&width>0&&height>0)) {
    throw new RangeError('solids: invalid projection')
  }
  const forward=unit(target[0]-eye[0],target[1]-eye[1],target[2]-eye[2])
  const right=normal(forward,up)
  return {forward,right,up:normal(right,forward),step:2*Math.tan(fov*Math.PI/360)/height}
}

// Rank-1 lattice. Pick a stride whose shortest wrapped neighbour is
// far away, then the offset with least XY correlation. Every horizontal
// and vertical stratum has one sample, including non-square counts.
function lattice(n) {
  if (n===4) return [2,1] // rotated 4x grid, explicit Y ranks below
  let best=0,stride=1
  for (let a=1;a<=n/2;a++) {
    let shortest=n*n
    for (let k=1;k<=n/2;k++) {
      const t=a*k%n
      if (t===0) { shortest=0; break }
      const d=Math.min(t,n-t)
      shortest=Math.min(shortest,k*k+d*d)
    }
    if (shortest>best) { best=shortest; stride=a }
  }
  let offset=0,error=Infinity
  for (let b=0;b<n;b++) {
    let sum=0
    for (let k=0;k<n;k++) sum+=(2*k+1-n)*(2*((k*stride+b)%n)+1-n)
    if (Math.abs(sum)<error) { offset=b; error=Math.abs(sum) }
  }
  return [stride,offset]
}

export function samplePattern(samples) {
  if (!Number.isInteger(samples)||samples<1||samples>256) throw new RangeError('solids: samples')
  const pattern=new Float32Array(samples*4)
  const [stride,offset]=lattice(samples)
  const golden=Math.PI*(3-Math.sqrt(5))
  for (let i=0;i<samples;i++) {
    const rank=samples===4?[1,3,0,2][i]:(i*stride+offset)%samples
    pattern[4*i]=(i+.5)/samples-.5
    pattern[4*i+1]=(rank+.5)/samples-.5
    pattern[4*i+2]=Math.cos(golden*i)
    pattern[4*i+3]=Math.sin(golden*i)
  }
  return pattern
}
