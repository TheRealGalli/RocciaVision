const INF=Infinity
// Inclusive parametric segment vs box. Expanded bounds give a conservative
// broad phase for a sphere. Refine the rounded corners only for actual cover.
export function slab(p, d, b, r, limit) {
  let lo=0, hi=limit
  for (let k=0;k<3;k++) {
    const min=b.min[k]-r-p[k], max=b.max[k]+r-p[k], v=d[k]
    if (v===0) {
      if (min>0 || max<0) return INF
    } else {
      lo=Math.max(lo,(v>0?min:max)/v)
      hi=Math.min(hi,(v>0?max:min)/v)
      if (lo>hi) return INF
    }
  }
  return lo
}

// Solve squared distance to the closest feature in each interval delimited
// by box faces. Offset is local to each interval to reduce cancellation.
export function coverTime(p,d,b,r,t,limit) {
  if (r===0 || t===INF) return t
  for (let i=0;i<7;i++) {
    let a=0, u=0, c=-r*r, end=limit
    for (let k=0;k<3;k++) {
      const v=d[k], x=p[k]+v*t, lo=b.min[k], hi=b.max[k]
      const y=x<lo?x-lo:x>hi?x-hi:0
      if (v!==0) {
        const first=((v>0?lo:hi)-p[k])/v, last=((v>0?hi:lo)-p[k])/v
        if (t<first) end=Math.min(end,first)
        else if (t<last) { end=Math.min(end,last); continue }
      }
      if (v!==0 || y!==0) { a+=v*v; u+=v*y; c+=y*y }
    }
    if (c<=0) return t
    if (u<0) {
      const disc=u*u-a*c
      if (disc>=0) {
        const entry=c/(Math.sqrt(disc)-u)
        if (entry<=end-t) return t+entry
      }
    }
    if (end===limit) break
    t=end
  }
  return INF
}

