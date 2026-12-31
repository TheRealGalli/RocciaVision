// One material byte per point of the photograph. Coordinates are source pixel
// edges, origin top left. Like readPhoto, scale to cover and crop about centre.
const check=(ok,message)=>{if(!ok)throw new Error('parts: '+message)}
const text=v=>typeof v==='string' && v.trim().length>0
const dimension=v=>Number.isSafeInteger(v) && v>0
const compare=(a,b)=>a-b

export function rasterParts(map,W,H) {
  check(dimension(W)&&dimension(H)&&W<=8192&&H<=8192&&W*H<=16777216,'invalid output size')
  check(map?.format==='vision-parts-1','expected format vision-parts-1')
  check(Array.isArray(map.size)&&map.size.length===2&&[...map.size].every(n=>dimension(n)&&n<=1e6),'expected size [width,height]')
  check(text(map.source),'expected source image name')
  check(map.analysis===undefined||typeof map.analysis==='string','analysis must be text')
  const {materials,regions,size:[w,h]}=map
  check(Array.isArray(materials)&&materials.length>=1&&materials.length<=64,'expected 1 to 64 materials')
  const ids=new Set()
  for(const [i,m] of materials.entries()) {
    const where='materials['+i+']'
    check(Number.isInteger(m?.id)&&m.id>=0&&m.id<=63,where+'.id must be an integer from 0 to 63')
    check(!ids.has(m.id),where+'.id is a duplicate')
    check(text(m.name),where+'.name must be a nonempty string')
    check(m.tags===undefined||Array.isArray(m.tags)&&[...m.tags].every(text),where+'.tags must be an array of names')
    check(m.motion===undefined||typeof m.motion==='string',where+'.motion must be text')
    ids.add(m.id)
  }
  check(Array.isArray(regions)&&regions.length<=4096,'expected an array of up to 4096 regions')
  const scale=Math.max(W/w,H/h),left=(W-w*scale)/2,top=(H-h*scale)/2
  // [left,right) and [top,bottom) at pixel centres. Shared vertices count
  // exactly once. Horizontal and off-screen edges never enter the active set.
  const row=y=>Math.max(0,Math.min(H,Math.ceil(y-.5)))
  const col=x=>Math.max(0,Math.min(W,Math.ceil(x-.5)))
  const out=new Uint8Array(W*H)
  let vertices=0,crossings=0,writes=0
  for(const [i,r] of regions.entries()) {
    const where='regions['+i+']'
    check(ids.has(r?.material),where+'.material must reference a declared id')
    const p=r.polygon
    check(Array.isArray(p)&&p.length>=3,where+'.polygon needs at least three vertices')
    vertices+=p.length
    check(vertices<=100000,'too many polygon vertices')
    let baseline,noncollinear=false
    for(const [j,v] of p.entries()) {
      check(Array.isArray(v)&&v.length===2&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&
        v[0]>=0&&v[0]<=w&&v[1]>=0&&v[1]<=h,where+'.polygon['+j+'] expected [x,y] inside the image')
      const dx=v[0]-p[0][0],dy=v[1]-p[0][1]
      if(!baseline && (dx||dy))baseline=[dx,dy]
      if(baseline && dx*baseline[1]!==dy*baseline[0])noncollinear=true
    }
    // A bow-tie has signed area zero but is valid under the even-odd rule.
    check(noncollinear,where+'.polygon has no area')
    const edges=[]
    for(let j=0;j<p.length;j++) {
      let a=p[j],b=p[(j+1)%p.length]
      if(b[1]<a[1])[a,b]=[b,a]
      const y0=top+scale*a[1],y1=top+scale*b[1],first=row(y0),end=row(y1)
      if(first>=end)continue
      crossings+=end-first
      check(crossings<=8e6,'too many scanline intersections')
      edges.push({first,end,y0,x0:left+scale*a[0],slope:(b[0]-a[0])/(b[1]-a[1])})
    }
    if(!edges.length)continue
    edges.sort((a,b)=>a.first-b.first)
    const active=[],xs=[]
    let next=0
    for(let y=edges[0].first;next<edges.length||active.length;y++) {
      while(next<edges.length&&edges[next].first===y)active.push(edges[next++])
      let count=0
      for(const edge of active)if(y<edge.end) {
        active[count]=edge
        xs[count++]=edge.x0+(y+.5-edge.y0)*edge.slope
      }
      active.length=xs.length=count
      xs.sort(compare)
      for(let j=0;j<count;j+=2) {
        const a=col(xs[j]),b=col(xs[j+1])
        writes+=b-a
        check(writes<=256e6,'too many overlapping regions')
        if(a<b)out.fill(r.material,W*y+a,W*y+b)
      }
    }
  }
  return out
}
