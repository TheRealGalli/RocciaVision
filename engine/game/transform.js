// Expand a rigid transform of authored metric elements into ordinary
// createMap edits. No scene, map state or caller-supplied array is mutated.
const fields=['ids','quarterTurns','pivot','translate','requireClear','copy','align']
const zero=[0,0,0]
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(id)
function check(ok,reason){
  if(!ok)throw RangeError('transform: '+reason)
}
function xyz(v,name){
  check(Array.isArray(v)&&v.length===3&&[0,1,2].every(k=>Number.isFinite(v[k])),name+' must be finite XYZ')
}
function canonical(value){
  check(Number.isInteger(value)&&Math.abs(value)<=3,'quarterTurns must be an integer from -3 to 3')
  return (value+4)%4
}

// In Vision, positive yaw moves forward (-Z) toward +X. Use signed
// permutations, avoiding accumulated trigonometric drift and negative zero.
export function turnXZ(x,z,turns){
  check(Number.isFinite(x)&&Number.isFinite(z),'expected finite XZ')
  switch(canonical(turns)){
    case 1:return [-z||0,x||0]
    case 2:return [-x||0,-z||0]
    case 3:return [z||0,-x||0]
    default:return [x||0,z||0]
  }
}

function reversed(axis,turns){
  return turns===2||(axis==='x'?turns===3:turns===1)
}

// Face centres and upper edges in positive quarter-turn order. These
// describe the authored envelope, not individual treads or jambs.
const faces=['maxX','maxZ','minX','minZ']
const edges=['topMaxX','topMaxZ','topMinX','topMinZ']
const names=new Set(['center','top','bottom','openingBase','openingTop','openingMin',
  'openingMax','stairsStart','stairsEnd',...faces,...edges])
export const validAnchor=name=>names.has(name)
export const validAxes=(axes,dimension)=>typeof axes==='string'&&
  ['x','y','z','xy','xz','yz','xyz'].includes(axes)&&(dimension===3||!axes.includes('z'))
function rotatedAxes(axes,turns){
  if(!(turns%2)||!axes)return axes
  // X and Z exchange roles. A sign reversal changes the face name,
  // but not which components of the relative displacement are fixed.
  return (axes.includes('z')?'x':'')+(axes.includes('y')?'y':'')+(axes.includes('x')?'z':'')
}
export function anchorOf(parent,anchor,center=parent.center){
  const {dimensions,opening}=parent
  if(anchor==='center')return center
  const p=center.slice()
  if(anchor==='top'||anchor==='bottom')p[1]+=(anchor==='top'?1:-1)*dimensions[1]/2
  else if(anchor==='stairsStart'||anchor==='stairsEnd'){
    check(parent.stairs,parent.id+' anchor requires stairs')
    const {axis,reverse}=parent.stairs,k=axis==='x'?0:2
    const sign=anchor==='stairsStart'?-1:1
    p[1]+=sign*dimensions[1]/2
    p[k]+=sign*(reverse?-1:1)*dimensions[k]/2
  }else if(anchor.startsWith('opening')){
    check(opening,parent.id+' anchor requires an opening')
    p[1]+=(anchor==='openingTop'?opening.height:0)-dimensions[1]/2
    const side=anchor==='openingMin'?-.5:anchor==='openingMax'? .5:0
    p[opening.axis==='x'?0:2]+=opening.offset+side*opening.width
  }else{
    const edge=edges.indexOf(anchor),i=edge<0?faces.indexOf(anchor):edge
    check(i>=0,'unknown anchor')
    if(edge>=0)p[1]+=dimensions[1]/2
    const k=(i%2)*2
    p[k]+=(i<2?1:-1)*dimensions[k]/2
  }
  return p
}

export function measureAnchors(item){
  const points={}
  for(const name of names){
    if(!item.opening&&name.startsWith('opening')||!item.stairs&&name.startsWith('stairs'))continue
    const point=anchorOf(item,name)
    points[name]=point===item.center?point.slice():point
  }
  return {id:item.id,points}
}

function rotatedAnchor(parent,name,turns){
  if(!turns)return name
  if((name==='openingMin'||name==='openingMax')&&reversed(parent.opening.axis,turns))
    return name==='openingMin'?'openingMax':'openingMin'
  const side=faces.indexOf(name)
  if(side>=0)return faces[(side+turns)%4]
  const edge=edges.indexOf(name)
  return edge<0?name:edges[(edge+turns)%4]
}

// The attachment side is measured along the parent's opening, never the
// child's own local axis. An external parent keeps its original convention.
function rotatePart(set,item,turns,selected,byId){
  const {dimensions:[width,height,depth],opening,lamp,attach}=item
  if(turns%2)set.dimensions=[depth,height,width]
  if(opening){
    const {axis,offset}=opening
    set.opening={
      axis:turns%2?(axis==='x'?'z':'x'):axis,
      offset:reversed(axis,turns)?-offset||0:offset
    }
  }
  if(item.stairs){
    const {axis,reverse}=item.stairs
    set.stairs={
      axis:turns%2?(axis==='x'?'z':'x'):axis,
      reverse:reversed(axis,turns)?!reverse:reverse
    }
  }
  if(lamp){
    const [x,y,z]=lamp.offset
    const [u,v]=turnXZ(x,z,turns)
    set.lamp={offset:[u,y,v]}
  }
  if(attach){
    const internal=selected.has(attach.to)
    const anchor=internal?rotatedAnchor(byId.get(attach.to),attach.anchor,turns):attach.anchor
    const axes=internal?rotatedAxes(attach.axes,turns):attach.axes
    const from=attach.from&&rotatedAnchor(item,attach.from,turns)
    if(anchor!==attach.anchor||from!==attach.from||axes!==attach.axes){
      set.attach=from?{to:attach.to,anchor,from}:{to:attach.to,anchor}
      if(axes)set.attach.axes=axes
    }
  }
}

function alignment(spec,byId,selected,copy,turns,translate,dimension){
  const record=o=>o&&typeof o==='object'&&!Array.isArray(o)
  check(record(spec)&&Object.keys(spec).every(k=>k==='from'||k==='to'||k==='bind'||k==='axes')&&
    Object.hasOwn(spec,'from')&&Object.hasOwn(spec,'to'),'align requires from and to')
  check(spec.bind===undefined||typeof spec.bind==='boolean','align.bind must be boolean')
  const {axes=dimension===2?'xy':'xyz'}=spec
  check(validAxes(axes,dimension),'invalid align axes')
  function resolve(o){
    check(record(o)&&Object.keys(o).every(k=>k==='id'||k==='anchor')&&
      Object.hasOwn(o,'id')&&byId.has(o.id),'invalid align reference')
    const {id,anchor='center'}=o
    check(validAnchor(anchor),'invalid align anchor on '+id)
    return {id,anchor,point:anchorOf(byId.get(id),anchor).slice()}
  }
  const from=resolve(spec.from),to=resolve(spec.to)
  check(selected.has(from.id),'align source outside selection')
  check(copy||!selected.has(to.id),'align target would move with selection')
  if(spec.bind){
    // Keep every internal attachment. Only one root can acquire the
    // new parent without splitting the assembly or leaving a root behind.
    for(const id of selected){
      const root=!selected.has(byId.get(id).attach?.to)
      check(root===(id===from.id),'align.bind needs a single root matching from.id')
    }
  }
  const point=to.point.map((v,k)=>(axes.includes('xyz'[k])?v:from.point[k])+translate[k])
  xyz(point,'align destination')
  const anchor=rotatedAnchor(byId.get(from.id),from.anchor,turns)
  const result={id:(copy?.prefix??'')+from.id,anchor,point}
  const report={from,to,result,translate:point.map((v,k)=>v-from.point[k])}
  if(spec.bind)report.bind=true
  if(spec.axes!==undefined)report.axes=axes
  return report
}

function selection(elements,ids){
  check(Array.isArray(ids)&&ids.length>0&&ids.length<=1024,'expected 1..1024 ids')
  // Build the reverse adjacency list once. A growing queue handles forward
  // references and chains up to the map limit without recursive calls.
  const byId=new Map(),children=new Map()
  for(const item of elements){
    check(validId(item?.id)&&!byId.has(item.id),'invalid or duplicate element id')
    byId.set(item.id,item)
    if(item.attach){
      const parent=item.attach.to
      if(!children.has(parent))children.set(parent,[])
      children.get(parent).push(item.id)
    }
  }
  const selected=new Set()
  for(const id of ids){
    check(validId(id)&&byId.has(id),'invalid or unknown element id')
    check(!selected.has(id),'duplicate id '+id)
    selected.add(id)
  }
  for(const id of selected){
    const list=children.get(id)
    if(list)for(const child of list)selected.add(child)
  }

  return {byId,selected}
}

function copyOptions(value,byId,selected){
  check(value&&typeof value==='object'&&!Array.isArray(value),'copy must be an object')
  for(const key of Object.keys(value))check(key==='prefix'||key==='lamps','unknown copy field '+key)
  const {prefix,lamps=true}=value
  check(Object.hasOwn(value,'prefix')&&validId(prefix),'invalid copy prefix')
  check(typeof lamps==='boolean','copy.lamps must be boolean')
  check(byId.size+selected.size<=1024,'copy would exceed 1024 elements')
  for(const id of selected){
    const target=prefix+id
    check(validId(target),'invalid copied id '+target)
    check(!byId.has(target),'duplicate id '+target)
  }
  return {prefix,lamps}
}

// Rotation generates a partial set. A new element needs complete authored
// fields, including the dimensions of openings and all material settings.
// Keep links inside the copy only. Roots keep their transformed world pose.
function copyElement(item,set,{prefix,lamps},selected){
  const {id,...add}=item
  Object.assign(add,set)
  if(set.opening)add.opening={...item.opening,...set.opening}
  if(set.stairs)add.stairs={...item.stairs,...set.stairs}
  if(!lamps)delete add.lamp
  else if(set.lamp)add.lamp={...item.lamp,...set.lamp}
  if(add.attach){
    if(selected.has(add.attach.to))add.attach={...add.attach,to:prefix+add.attach.to}
    else delete add.attach
  }
  return {id:prefix+id,add}
}

export function expandTransform(elements,spec,dimension=3){
  check(Array.isArray(elements)&&elements.length<=1024,'expected up to 1024 map elements')
  check(dimension===2||dimension===3,'dimension must be 2 or 3')
  check(spec&&typeof spec==='object'&&!Array.isArray(spec),'expected a transform object')
  for(const key of Object.keys(spec))check(fields.includes(key),'unknown field '+key)
  const {ids,quarterTurns=0,translate=zero,pivot}=spec
  const turns=canonical(quarterTurns)
  xyz(translate,'translate')
  const fit=Object.hasOwn(spec,'align')
  if(fit)check(pivot===undefined,'align uses the source anchor as pivot')
  else if(turns||pivot!==undefined)xyz(pivot,'pivot')
  check(dimension===3||(!turns&&translate[2]===0),'XY allows translation without Z only')
  check(fit||turns||translate.some(v=>v!==0),'expected rotation or nonzero translation')

  check(spec.requireClear===undefined||typeof spec.requireClear==='boolean','requireClear must be boolean')
  const {byId,selected}=selection(elements,ids)
  const copy=Object.hasOwn(spec,'copy')?copyOptions(spec.copy,byId,selected):null
  const align=fit?alignment(spec.align,byId,selected,copy,turns,translate,dimension):null
  const sourceIds=copy?[]:null

  // R(c - p) + p + t = R(c) + (p - R(p) + t). Computing the
  // shared translation once avoids two rounding steps per element.
  let [dx,dy,dz]=translate
  if(turns&&!align){
    const [px,pz]=turnXZ(pivot[0],pivot[2],turns)
    dx+=pivot[0]-px
    dz+=pivot[2]-pz
  }
  const changes=[]
  for(const item of elements){
    if(!selected.has(item.id))continue
    const [x,y,z]=item.center
    let center
    if(align){
      // Work relative to the source point, including when it belongs
      // to a child of the selected root. Never rotate the world offset.
      const a=align.from.point,b=align.result.point
      const [u,v]=turnXZ(x-a[0],z-a[2],turns)
      center=[b[0]+u,b[1]+(y-a[1]),dimension===2?z:b[2]+v]
    }else{
      const [u,v]=turns?turnXZ(x,z,turns):[x,z]
      const fixed=turns&&x===pivot[0]&&z===pivot[2]
      center=fixed?[x+translate[0],y+dy,z+translate[2]]:[u+dx,y+dy,v+dz]
    }
    xyz(center,'resulting center')
    // An explicit centre on every descendant rebinds its offset against
    // the final parent anchor. The map resolves the group atomically.
    const set={center}
    if(turns)rotatePart(set,item,turns,selected,byId)
    if(copy){
      sourceIds.push(item.id)
      changes.push(copyElement(item,set,copy,selected))
    }else changes.push({id:item.id,set})
    if(align?.bind&&item.id===align.from.id){
      // Bind after remapping links so a duplicate can target its original.
      const fields=copy?changes.at(-1).add:set
      fields.attach={to:align.to.id,anchor:align.to.anchor,from:align.result.anchor}
      if(align.axes)fields.attach.axes=align.axes
    }
  }
  // Existing transforms accumulate turns for external recovery references.
  // A new copy starts with its actual, already rotated geometry.
  const result=copy?{changes,turns:0,sourceIds,copy}:{changes,turns}
  if(align)result.align=align
  return result
}

// Bounds include the authored envelope of each item, even a non-solid
// decoration. Overlaps instead use the actual solids cut by openings.
// The group is compared only with its surroundings, never with itself.
function envelope(elements,selected){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(const item of elements){
    if(!selected.has(item.id))continue
    for(let k=0;k<3;k++){
      const radius=item.dimensions[k]*.5
      min[k]=Math.min(min[k],item.center[k]-radius)
      max[k]=Math.max(max[k],item.center[k]+radius)
    }
  }
  return {min,max,center:min.map((x,k)=>(x+max[k])*.5),dimensions:min.map((x,k)=>max[k]-x)}
}

export function inspectGroup(snapshot,ids,legacy=[],previous=null,required=false,sourceIds){
  const selected=previous?new Set(ids):selection(snapshot.elements,ids).selected
  const bounds=envelope(snapshot.elements,selected)
  const inside=[],outside=[],overlaps=[]
  let overlapCount=0
  function classify(b,moving){
    if(moving){inside.push(b);return}
    const {min,max}=bounds
    for(let k=0;k<3;k++)if(b.max[k]<=min[k]+1e-8||b.min[k]>=max[k]-1e-8)return
    outside.push(b)
  }
  for(const box of snapshot.boxes)classify(box,selected.has(box.elementId))
  for(const box of legacy)classify({id:box.id,min:box.min,max:box.max},false)
  // Read each frozen obstacle just once. The common layout also keeps
  // legacy and metric coordinates on the same numeric path in dense maps.
  const ranges=new Float64Array(6*outside.length)
  for(let i=0,k=0;i<outside.length;i++){
    const {min,max}=outside[i]
    for(let d=0;d<3;d++){
      ranges[k++]=min[d]+1e-8
      ranges[k++]=max[d]-1e-8
    }
  }
  for(const a of inside){
    const lo=a.min,hi=a.max,x0=lo[0],x1=hi[0],y0=lo[1],y1=hi[1],z0=lo[2],z1=hi[2]
    for(let k=0;k<ranges.length;k+=6){
      if(x1<=ranges[k]||x0>=ranges[k+1]||z1<=ranges[k+4]||z0>=ranges[k+5]||
         y1<=ranges[k+2]||y0>=ranges[k+3])continue
      overlapCount++
      if(overlaps.length>=8)continue
      const b=outside[k/6]
      const min=a.min.map((v,k)=>Math.max(v,b.min[k])),max=a.max.map((v,k)=>Math.min(v,b.max[k]))
      overlaps.push({elementId:a.elementId,box:a.id,otherElementId:b.elementId??null,otherBox:b.id,min,max})
    }
  }
  const group={count:selected.size,bounds,solidCount:inside.length,clear:overlapCount===0,
    required,overlapCount,overlaps}
  if(selected.size<=64)group.ids=snapshot.elements.filter(el=>selected.has(el.id)).map(el=>el.id)
  if(previous)group.previousBounds=envelope(previous.elements,sourceIds?new Set(sourceIds):selected)
  return group
}
