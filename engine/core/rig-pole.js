// Stateless pole regularisation for an IK chain. Axis is a unit vector,
// guide is pole minus root. Keep the ordinary solve outside a 2.87° cone.
const SIN_CONE=.05, TINY=1e-8
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const scale=(v,s)=>[v[0]*s,v[1]*s,v[2]*s]
const up=[0,1,0],depth=[0,0,1]
export function nearPole(axis,guide){
 const v=cross(axis,guide)
 return dot(v,v)<Math.max(TINY*TINY,SIN_CONE*SIN_CONE*dot(guide,guide))
}
export function stableNormal(axis,guide){
 const v=cross(axis,guide),size=Math.sqrt(dot(guide,guide))
 const n=Math.hypot(...v),limit=Math.max(TINY,SIN_CONE*size)
 if(n>=limit)return scale(v,1/n)
 // Use a pole-fixed chart in either cone. Transport its reference normal
 // along the shortest arc onto the current axis. Thus even a diagonal
 // radial passage keeps the same azimuth all the way to the pole.
 const g=size>TINY/SIN_CONE?scale(guide,(dot(axis,guide)<0?-1:1)/size):axis
 const r=cross(g,Math.abs(g[1])<.9?up:depth)
 const base=scale(r,1/Math.hypot(...r))
 const k=dot(base,axis)/(1+dot(g,axis))
 const ref=base.map((x,j)=>x-k*(g[j]+axis[j]))
 if(n===0)return ref
 // Rotate instead of lerping opposite normals through zero. A single
 // spherical chart must have a seam. Place the angular cut diagonally
 // and make ties stable to floating-point noise along that meridian.
 let angle=Math.atan2(dot(v,cross(g,base)),dot(v,base))
 if(angle<-.75*Math.PI-1e-10)angle+=2*Math.PI
 const t=n/limit,a=angle*t*t*(3-2*t),c=Math.cos(a),s=Math.sin(a)
 const tangent=cross(axis,ref)
 return [ref[0]*c+tangent[0]*s,ref[1]*c+tangent[1]*s,ref[2]*c+tangent[2]*s]
}
