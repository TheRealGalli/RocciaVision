// Fixed landmarks on the source image, in the same order as the face tool.
// Match readPhoto's centred cover crop. Positive y points down until projection.
export function avatarRig(a,W,H,U=Math.min(W,H)/1080){
  const check=(ok,msg)=>{if(!ok)throw new Error('avatar: '+msg)}
  const pair=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])
  check(pair(a?.size)&&a.size.every(n=>Number.isSafeInteger(n)&&n>0),'scene.landmarks.size must be [width,height]')
  const [w,h]=a.size,n=a.neutral
  const point=p=>pair(p)&&p[0]>=0&&p[0]<w&&p[1]>=0&&p[1]<h
  check(point(a.chin)&&point(a.nose),'place chin and nose on the source')
  check(a.glasses===undefined||typeof a.glasses==='boolean','glasses must be boolean')
  for(const [key,count] of Object.entries({eyes:2,lids:4,brows:2,mouth:4}))
    check(Array.isArray(n?.[key])&&n[key].length===count&&n[key].every(point),'invalid neutral.'+key)
  const {eyes:[l,r],lids:[ul,dl,ur,dr],brows:[bl,br],mouth:[ml,mr,up,lo]}=n
  const mid=(p,q)=>p.map((x,j)=>(x+q[j])/2)
  const left=mid(ul,dl),right=mid(ur,dr),lip=mid(up,lo)
  check(l[0]<left[0]&&left[0]<right[0]&&right[0]<r[0]&&ul[1]<dl[1]&&ur[1]<dr[1]&&bl[1]<left[1]&&br[1]<right[1],'order eyes and open lids left to right, brows above eyes')
  check(ml[0]<lip[0]&&lip[0]<mr[0]&&up[1]<=lo[1]&&Math.max(left[1],right[1])<a.nose[1]&&a.nose[1]<lip[1]&&lip[1]<a.chin[1],'expected a frontal face with ordered nose, lips and chin')
  const s=Math.max(W/w,H/h)/U
  const map=([x,y])=>[(x-w/2)*s,(y-h/2)*s]
  return new Float32Array([
    ...map(l),...map(r), ...map(ul),...map(dl), ...map(ur),...map(dr),
    ...map(bl),...map(br), ...map(ml),...map(mr), ...map(lip),...map(a.chin),
    ...map(a.nose),a.glasses?1:0,(mr[0]-ml[0])*s*.5
  ])
}
