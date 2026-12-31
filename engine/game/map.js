// Metric scene layer, independent of the game clock. Render and contact
// geometry are compiled together. All updates are staged before publication.
import {anchorOf,expandTransform,inspectGroup,measureAnchors,turnXZ,validAnchor,validAxes} from './transform.js'
import {createRig} from './animation.js'

export const METRIC_KEY='@vision/metric-box'
// Only these immutable axis-aligned instances can safely drop a back
// face per pair before dispatch. Clones and custom rigs use the full path.
// A private brand follows the actual frozen instance only. Copies or
// objects sharing its prototype cannot opt into the native box path.
const metricToken=Symbol()
class MetricInstance {
  #compiled
  static has(value){return value!==null&&typeof value==='object'&&#compiled in value}
  constructor(token,item,component,c,d,match,defer){
    if(token!==metricToken)throw TypeError('metric instance requires a compiled element')
    this.key=METRIC_KEY
    this.elementId=item.id
    this.component=component
    this.position=Object.freeze(c)
    this.dimensions=match?.dimensions??Object.freeze(d)
    this.scale=1/900
    this.boundsRadius=match?.boundsRadius??450*Math.hypot(d[0],d[1],d[2])
    this.size=item.size
    this.tint=item.tint
    this.emission=item.emission
    this.coverage=item.coverage
    if(defer)Object.defineProperty(this,'rig',lazyRig)
    else this.rig=match?.rig??extent(d)
    Object.freeze(this)
  }
}
// Centres and dimensions are always absolute. Only local references from
// outside the element (e.g. actor recovery offsets) need the accumulated
// orientation. Keep it with the immutable definition, including on undo.
// Reusing a removed ID must not inherit the previous support's rotation.
const heading=new WeakMap()
export function supportTurns(item){
  return heading.get(item)??0
}
export function supportOffset(item,offset){
  const turns=supportTurns(item)
  return turns?turnXZ(offset[0],offset[1],turns):offset
}
export const isMetricInstance=MetricInstance.has
const fields=['center','dimensions','tint','size','emission','coverage','opening','solid','attach','lamp','stairs']
const itemFields=['id',...fields]
const white=Object.freeze([1,1,1])
const stairFields=['count','axis','reverse']
const lampFields=['offset','radius','color','intensity','shadow']
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const length=x=>Number.isFinite(x)&&x>=.001&&x<=10000
const coordinate=x=>Number.isFinite(x)&&Math.abs(x)<=10000
const sameXYZ=(a,b)=>a===b||a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2]
const check=(value,id,reason)=>{if(!value)throw RangeError('elements['+id+']: '+reason)}
function keys(o,allowed,id){
  check(isRecord(o),id,'object required')
  for(const key of Object.keys(o))check(allowed.includes(key),id,'unknown field '+key)
}
function xyz(v,id,name,predicate,prior){
  if(prior&&v===prior)return prior
  check(Array.isArray(v)&&v.length===3,id,name)
  // Read each input once and store exactly the three validated values.
  // Unchanged vectors from a previous frozen definition can be shared.
  const x=v[0],y=v[1],z=v[2]
  check(predicate(x)&&predicate(y)&&predicate(z),id,name)
  return Object.freeze([x,y,z])
}
function lampOf(spec,id){
  keys(spec,lampFields,id+'.lamp')
  const {offset=[0,0,0],color=[1,1,1],radius=4,intensity=1,shadow=0}=spec
  check(Number.isFinite(radius)&&radius>=.001&&radius<=1e6,id,'lamp.radius')
  check(Number.isFinite(intensity)&&intensity>=0&&intensity<=16,id,'lamp.intensity')
  check(Number.isFinite(shadow)&&shadow>=0&&shadow<=1,id,'lamp.shadow')
  return Object.freeze({
    offset:xyz(offset,id,'lamp.offset',v=>Number.isFinite(v)&&Math.abs(v)<=10000),
    color:xyz(color,id,'lamp.color',v=>Number.isFinite(v)&&v>=0&&v<=1),
    radius,intensity,shadow
  })
}
function definition(item,dimension,prior){
  const id=item?.id
  check(typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(id),id,'invalid id')
  keys(item,itemFields,id)
  const center=xyz(item.center,id,'center',coordinate,prior?.center)
  const dimensions=xyz(item.dimensions,id,'dimensions',length,prior?.dimensions)
  const tint=item.tint==null?white:xyz(item.tint,id,'tint',x=>Number.isFinite(x)&&x>=0&&x<=1,prior?.tint)
  const {size=2,solid=true,emission=0,coverage=0}=item
  check(Number.isFinite(emission)&&emission>=0&&emission<=4,id,'emission')
  check(Number.isFinite(coverage)&&coverage>=0&&coverage<=2,id,'coverage')
  check(typeof solid==='boolean'&&Number.isFinite(size)&&size>=1&&size<=64,id,'size/solid')
  let attach
  if(prior?.attach&&item.attach===prior.attach)attach=prior.attach
  else if(item.attach!=null){
    keys(item.attach,['to','anchor','from','axes'],id)
    const {to,anchor='center',from,axes}=item.attach
    check(typeof to==='string'&&validAnchor(anchor)&&(from===undefined||validAnchor(from)),id,'attachment')
    check(axes===undefined||validAxes(axes,dimension),id,'attachment axes')
    attach=from===undefined?{to,anchor}:{to,anchor,from}
    if(axes)attach.axes=axes
    Object.freeze(attach)
  }
  let opening=null
  if(item.opening!=null){
    keys(item.opening,['width','height','offset','axis'],id)
    const {width,height,offset=0,axis='x'}=item.opening
    check((axis==='x'||axis==='z')&&Number.isFinite(offset)&&length(width)&&length(height),id,'opening')
    check(width+2*Math.abs(offset)<=dimensions[axis==='x'?0:2]&&height<=dimensions[1],id,'opening outside wall')
    opening=Object.freeze({width,height,offset,axis})
  }
  const result={id,center,dimensions,tint,size,emission,coverage,solid,opening}
  if(item.stairs!=null){
    check(!opening,id,'stairs and opening are mutually exclusive')
    keys(item.stairs,stairFields,id+'.stairs')
    const {count,axis='x',reverse=false}=item.stairs
    check(Number.isInteger(count)&&count>=1&&count<=64,id,'stairs.count must be an integer from 1 to 64')
    check(axis==='x'||axis==='z',id,'stairs.axis must be x or z')
    check(dimension!==2||axis==='x',id,'stairs.axis must be x in XY')
    check(typeof reverse==='boolean',id,'stairs.reverse must be boolean')
    check(dimensions[axis==='x'?0:2]/count>=.001&&dimensions[1]/count>=.001,id,'stairs tread and rise must be at least 1 mm')
    result.stairs=Object.freeze({count,axis,reverse})
  }
  if(attach)result.attach=attach
  if(item.lamp!=null)result.lamp=prior?.lamp===item.lamp?prior.lamp:lampOf(item.lamp,id)
  return Object.freeze(result)
}
// Do not expand any stair into its rigs until the final component count
// is known. Repeated edits to the same stair retain only its original record.
function plan(item,slot,prior,turns=0,defer=false,shared){
  const previous=prior?.instances?prior:prior?.previous
  return item.stairs?{item,slot,previous,turns,defer,shared}:compile(item,slot,previous,turns,defer,shared)
}
function extent(scale){
  return createRig([{name:'extent',firstPart:0,lastPart:5,scale}])
}
// Validation and the native browser path only need the frozen dimensions.
// For callers that read a rig, materialize it on demand. A copy shares
// the dimensions, never the source instance or its previous revisions.
const deferred=new WeakMap()
const lazyRig={enumerable:true,get(){
  let rig=deferred.get(this.dimensions)
  if(!rig){rig=extent(this.dimensions);deferred.set(this.dimensions,rig)}
  return rig
}}
// Use a single expression for either side of a shared step boundary.
// Reconstructing it separately from each centre and half-width can leave
// tiny cracks visible to vertical rays on a decimal grid.
function stairEdge(center,width,index,count){
  return center+(2*index-count)/count*(width*.5)
}
function compile(item,slot,previous,turns=0,defer=false,shared){
  const orientation=((heading.get(previous?.item)??0)+turns)%4
  if(orientation)heading.set(item,orientation)
  const {id,center,dimensions,solid,opening,stairs}=item
  const boxes=[],instances=[]
  const prior=previous?.item
  const reuseFlight=stairs&&prior?.stairs&&stairs.count===prior.stairs.count&&
    stairs.axis===prior.stairs.axis&&stairs.reverse===prior.stairs.reverse&&
    center.every((v,k)=>v===prior.center[k]&&dimensions[k]===prior.dimensions[k])
  function append(component,c,d){
    if(d[0]<=1e-10||d[1]<=1e-10||d[2]<=1e-10)return
    check(length(d[0])&&length(d[1])&&length(d[2]),id,'remaining wall thinner than 1 mm')
    const existing=previous?.item.stairs?previous.instances[component]:
      previous?.instances.find(v=>v.component===component)
    const same=existing&&sameXYZ(d,existing.dimensions)
    if(solid){
      // Preserve -1..-3072 for original walls and their opening components.
      const numeric=stairs?-3073-slot*64-component:-1-slot*3-component
      const old=stairs?reuseFlight&&previous.boxes[component]:
        same&&sameXYZ(c,existing.position)&&previous.boxes.find(b=>b.id===numeric)
      if(old)boxes.push(old)
      else{
        const min=[c[0]-d[0]/2,c[1]-d[1]/2,c[2]-d[2]/2]
        const max=[c[0]+d[0]/2,c[1]+d[1]/2,c[2]+d[2]/2]
        if(stairs){
          const {axis,count,reverse}=stairs,k=axis==='x'?0:2
          const j=reverse?count-1-component:component
          min[k]=stairEdge(center[k],dimensions[k],j,count)
          max[k]=stairEdge(center[k],dimensions[k],j+1,count)
          min[1]=center[1]-dimensions[1]*.5
          max[1]=stairEdge(center[1],dimensions[1],component+1,count)
        }
        boxes.push(Object.freeze({id:numeric,elementId:id,min:Object.freeze(min),max:Object.freeze(max)}))
      }
    }
    // Native RVP coordinates span -450..450. The joint stretches this
    // canonical cloud in local space, with one explicit metres/unit scale.
    const source=shared?.[instances.length]
    const match=same?existing:source&&sameXYZ(d,source.dimensions)?source:null
    instances.push(new MetricInstance(metricToken,item,component,c,d,match,defer))
  }
  if(stairs){
    const {count,axis,reverse}=stairs,k=axis==='x'?0:2
    const tread=dimensions[k]/count,rise=dimensions[1]/count
    for(let i=0;i<count;i++){
      const c=center.slice(),d=dimensions.slice()
      // Component numbers follow ascent, independent of world direction.
      d[k]=tread
      d[1]=i===count-1?dimensions[1]:rise*(i+1)
      c[k]+=(reverse?-1:1)*(i+.5-count*.5)*tread
      c[1]-=(dimensions[1]-d[1])*.5
      append(i,c,d)
    }
  }else if(!opening)append(0,center,dimensions)
  else{
    const {width,height,axis,offset}=opening,k=axis==='x'?0:2
    for(const side of [-1,1]){
      const c=[...center],d=[...dimensions]
      d[k]=(dimensions[k]-width)*.5-side*offset
      c[k]+=side*(dimensions[k]-d[k])*.5
      append(side===-1?0:1,c,d)
    }
    const c=[...center],d=[...dimensions]
    d[k]=width;d[1]-=height
    c[k]+=offset;c[1]+=height*.5
    append(2,c,d)
  }
  const record={item,slot,boxes,instances}
  // One source per element, even when an opening creates three components.
  // follow() recompiles this record at the final position after attachment.
  if(item.lamp){
    const {offset,radius,color,intensity,shadow}=item.lamp
    const position=Object.freeze(center.map((x,k)=>x+offset[k]))
    record.lamp=Object.freeze({elementId:id,position,radius,color,intensity,shadow})
  }
  return record
}

// All saved positions stay in world metres. At bind time remember the
// absolute position and anchor once, so repeated edits never accumulate drift.
function follow(records,indices,dimension,defer,prior){
  // Iterative traversal permits forward references and deep chains without
  // recursion. New records belong to the uncommitted snapshot only.
  const visited=new Uint8Array(records.length),path=[]
  for(let root=0;root<records.length;root++){
    if(visited[root]||!records[root].item.attach)continue
    let i=root
    while(records[i].item.attach&&visited[i]!==2){
      const {id,attach}=records[i].item
      check(!visited[i],id,'attachment cycle')
      check(indices.has(attach.to),id,'unknown parent '+attach.to)
      visited[i]=1;path.push(i)
      i=indices.get(attach.to)
    }
    while(path.length){
      const j=path.pop(),record=records[j],{item,origin}=record,{to,anchor,from,axes}=item.attach
      const parent=records[indices.get(to)].item
      // The parent is already resolved. Two unchanged immutable records
      // cannot move relative to one another, even after slot compaction.
      if(prior&&prior.records[prior.indices.get(item.id)]===record&&
        prior.records[prior.indices.get(to)].item===parent){
        visited[j]=2
        continue
      }
      const now=anchorOf(parent,anchor)
      // Child dimensions can change as well as the parent's. Calculate
      // offsets locally, avoiding subtraction of large world positions.
      const offset=from?anchorOf(item,from,[0,0,0]):undefined
      if(!origin){
        const gap=offset&&item.center.map((v,k)=>(v+offset[k])-now[k])
        records[j]={...record,origin:{base:item.center,anchor:now,offset,gap}}
      }
      else{
        const center=[0,0,0]
        for(let k=0;k<3;k++){
          if(axes&&!axes.includes('xyz'[k]))center[k]=origin.base[k]
          else if(!offset)center[k]=origin.base[k]+(now[k]-origin.anchor[k])
          else if(dimension===2&&k===2||now[k]===origin.anchor[k]&&offset[k]===origin.offset[k])
            center[k]=origin.base[k]
          // A flush seam has zero gap. Solve from its target directly,
          // without adding two independently rounded resize deltas.
          else center[k]=now[k]+origin.gap[k]-offset[k]
        }
        if(!sameXYZ(center,item.center)){
          // The rest of the definition is already validated and frozen.
          // Propagating a translation must still enforce the world bounds.
          check(center.every(coordinate),item.id,'center')
          const moved=compile(Object.freeze({...item,center:Object.freeze(center)}),record.slot,record,0,defer)
          moved.origin=origin
          records[j]=moved
        }
      }
      visited[j]=2
    }
  }
}

// Preserve the order of survivors and append additions in authored order.
// The public array index can move. A component's numeric collider ID uses
// the private slot instead. Allocate only after all removals, so replacing
// an element in a full map works in either order.
function compact(records,indices,defer){
  check(indices.size<=1024,'map','expected up to 1024 elements')
  const used=new Uint8Array(1024)
  for(const record of records)if(record?.slot!==undefined)used[record.slot]=1
  let slot=0,n=0
  for(const record of records){
    if(!record)continue
    indices.set(record.item.id,n)
    if(record.slot!==undefined)records[n++]=record
    else{
      while(used[slot])slot++
      records[n++]=plan(record.item,slot++,undefined,0,defer,record.shared)
    }
  }
  records.length=n
}

// Both callbacks are synchronous. validate(snapshot,{preview}) runs first,
// including once on construction with preview=false. examine receives the
// fully resolved candidate after validation and can veto it by throwing.
// Nothing is published until both return. Callers must defer their own
// external side effects until edit returns successfully. Rig buffers are
// shared for unchanged dimensions and must be treated as read-only.
export function createMap(elements=[],{validate=()=>{},reservedLights=0,dimension=3,fixedBoxes=[],start,deferRigs=false,historyDepth=1}={}){
  check(dimension===2||dimension===3,'map','invalid dimension')
  check(Number.isInteger(historyDepth)&&historyDepth>=1&&historyDepth<=16,'map','historyDepth must be 1..16')
  check(Number.isInteger(reservedLights)&&reservedLights>=0&&reservedLights<=2,'map','reservedLights must be 0..2')
  check(Array.isArray(elements)&&elements.length<=1024,'map','expected up to 1024 elements')
  // The host can resume one explicitly retained revision. Numeric collision
  // slots are local to the new session. Names and support headings survive.
  if(start!==undefined){
    check(isRecord(start)&&Number.isSafeInteger(start.version)&&start.version>=0&&
      start.version<Number.MAX_SAFE_INTEGER,'map','invalid initial revision')
    check(Array.isArray(start.turns)&&start.turns.length===elements.length,'map','invalid headings')
  }
  function invoke(fn,snapshot,context){
    const value=fn(snapshot,context)
    if(typeof value?.then==='function'){
      Promise.resolve(value).catch(()=>{})
      throw TypeError('elements[map]: synchronous callback required')
    }
  }
  function prepare(records,indices,version,preview=false,examine,review,resolved=false){
    check(examine===undefined||typeof examine==='function','map','expected examine function')
    let componentCount=0,hasStairs=false,hasLinks=false
    for(const r of records){
      if(r.item.attach)hasLinks=true
      if(!r.instances)hasStairs=true
      componentCount+=r.instances?.length??r.item.stairs.count
      check(componentCount<=1024,'map','too many components')
    }
    if(hasStairs)for(let i=0;i<records.length;i++){
      const r=records[i]
      if(r.instances)continue
      const built=compile(r.item,r.slot,r.previous,r.turns,r.defer,r.shared)
      if(r.origin)built.origin=r.origin
      records[i]=built
    }
    if(hasLinks&&!resolved)follow(records,indices,dimension,deferRigs,state)
    const boxes=[],instances=new Array(componentCount),elements=new Array(records.length),lamps=[]
    let cursor=0
    for(let i=0;i<records.length;i++){
      const q=records[i]
      for(let j=0;j<q.boxes.length;j++)boxes.push(q.boxes[j])
      for(let j=0;j<q.instances.length;j++)instances[cursor++]=q.instances[j]
      if(q.lamp){
        check(lamps.length+reservedLights<2,q.item.id,'too many lamps, at most two lights including fixed lights')
        lamps.push(q.lamp)
      }
      elements[i]=q.item
    }
    const snapshot=Object.freeze({version,boxes:Object.freeze(boxes),instances:Object.freeze(instances),
      elements:Object.freeze(elements),lamps:Object.freeze(lamps)})
    const group=review?inspectGroup(snapshot,review.ids,fixedBoxes,review.before,review.required,review.sourceIds):null
    if(review?.copy)group.copy=review.copy
    if(review?.align){
      const {result}=review.align
      const point=anchorOf(elements[indices.get(result.id)],result.anchor).slice()
      check(point.every((v,k)=>Math.abs(v-result.point[k])<=1e-8),result.id,'anchor alignment failed')
      group.align={...review.align,result:{...result,point}}
    }
    if(!preview&&group?.required&&!group.clear){
      const o=group.overlaps[0]
      throw RangeError('transform: '+o.elementId+' overlaps '+(o.otherElementId??'box '+o.otherBox))
    }
    const context=Object.freeze(group?{preview,group}:{preview})
    invoke(validate,snapshot,context)
    if(examine)invoke(examine,snapshot,context)
    return {snapshot,records,indices}
  }
  const initial=new Map()
  let state
  state=prepare(elements.map((q,i)=>{
    const def=definition(q,dimension)
    check(!initial.has(def.id),def.id,'duplicate id')
    initial.set(def.id,i)
    const turns=start===undefined?0:start.turns[i]
    check(Number.isInteger(turns)&&turns>=0&&turns<4&&(dimension===3||!turns),def.id,'invalid heading')
    return plan(def,i,undefined,turns,deferRigs)
  }),initial,start?.version??0)
  function stage(changes,expectedVersion,preview,examine){
    check(expectedVersion===state.snapshot.version,'map','stale revision')
    check(expectedVersion<Number.MAX_SAFE_INTEGER-1,'map','revision exhausted')
    if(preview&&isRecord(changes)&&Object.hasOwn(changes,'restore')){
      keys(changes,['restore','steps'],'map')
      return retrieve(changes.restore,changes.steps,examine,true)
    }
    let turns=0,review
    if(isRecord(changes)&&Object.hasOwn(changes,'transform')){
      keys(changes,['transform'],'map')
      const expanded=expandTransform(state.snapshot.elements,changes.transform,dimension)
      review={ids:expanded.changes.map(c=>c.id),before:state.snapshot,required:changes.transform.requireClear??false}
      if(expanded.align)review.align=expanded.align
      if(expanded.copy){
        // A rigid copy preserves the component count. Reject infeasible
        // groups before compiling any new treads, colliders or joint rows.
        let count=state.snapshot.instances.length,lamps=0
        for(const id of expanded.sourceIds){
          const record=state.records[state.indices.get(id)]
          count+=record.instances.length
          if(record.lamp)lamps++
        }
        check(count<=1024,'map','too many components')
        check(!expanded.copy.lamps||state.snapshot.lamps.length+reservedLights+lamps<=2,
          'map','too many lamps, at most two lights including fixed lights')
        review.copy={...expanded.copy,omittedLamps:expanded.copy.lamps?0:lamps}
        review.sourceIds=expanded.sourceIds
      }
      changes=expanded.changes
      turns=expanded.turns
    }
    check(Array.isArray(changes)&&changes.length>0&&changes.length<=1024,'map','invalid edit count')
    const next=state.records.slice()
    // The usual set-only path reuses its index. Structural edits clone it
    // once, so preview, validation errors and vetoes never consume slots.
    let indices=state.indices
    for(let n=0;n<changes.length;n++){
      const change=changes[n]
      const id=change?.id
      keys(change,['id','set','add','remove'],id)
      const add=Object.hasOwn(change,'add'),remove=Object.hasOwn(change,'remove')
      check(Number(add)+Number(remove)+Number(Object.hasOwn(change,'set'))===1,id,'expected one of set, add or remove')
      if(add||remove){
        if(indices===state.indices)indices=new Map(state.indices)
        if(add){
          check(!indices.has(id)&&!state.indices.has(id),id,'duplicate id')
          keys(change.add,fields,id)
          const item=definition({...change.add,id},dimension)
          indices.set(id,next.length)
          const shared=review?.copy?state.records[state.indices.get(review.sourceIds[n])].instances:undefined
          next.push({item,shared})
        }else{
          check(change.remove===true,id,'remove must be true')
          check(indices.has(id),id,'no such element')
          next[indices.get(id)]=null
          indices.delete(id)
        }
        continue
      }
      check(indices.has(id),id,'no such element')
      const i=indices.get(id),record=next[i],prev=record.item
      keys(change.set,fields,id)
      check(Object.keys(change.set).length>0,id,'empty edit')
      const merged={...prev,...change.set}
      if(change.set.opening!=null){
        keys(change.set.opening,['width','height','offset','axis'],id)
        merged.opening={...prev.opening,...change.set.opening}
      }
      if(change.set.lamp!=null){
        keys(change.set.lamp,lampFields,id+'.lamp')
        merged.lamp={...prev.lamp,...change.set.lamp}
      }
      if(change.set.stairs!=null){
        keys(change.set.stairs,stairFields,id+'.stairs')
        merged.stairs={...prev.stairs,...change.set.stairs}
      }
      const item=definition(merged,dimension,prev)
      const fresh=record.slot===undefined?{item}:plan(item,record.slot,record,turns,deferRigs)
      if(item.attach&&!Object.hasOwn(change.set,'center')&&!Object.hasOwn(change.set,'attach'))
        fresh.origin=record.origin
      next[i]=fresh
    }
    if(indices!==state.indices)compact(next,indices,deferRigs)
    return prepare(next,indices,state.snapshot.version+1,preview,examine,review)
  }
  let busy=false,history=null
  const undo=[],redo=[]
  // Keep the immediate inverse compiled. Older versions only need their
  // immutable authored items (including heading), original binding data
  // and numeric slots. Do not retain trees, colliders or rig buffers.
  function remember(stack,entry=state){
    if(stack.length===historyDepth)stack.shift()
    const last=stack.at(-1)
    if(last?.snapshot){
      const {records,snapshot}=last
      const slots=new Uint16Array(records.length)
      let origins
      for(let i=0;i<records.length;i++){
        slots[i]=records[i].slot
        if(records[i].origin){
          origins??=new Array(records.length)
          origins[i]=records[i].origin
        }
      }
      stack[stack.length-1]={elements:snapshot.elements,slots,origins}
    }
    stack.push(entry)
  }
  function rebuild({elements,slots,origins},version,examine,preview){
    const indices=new Map()
    const records=elements.map((item,i)=>{
      indices.set(item.id,i)
      const prev=state.records[state.indices.get(item.id)]
      if(prev?.item===item&&prev.slot===slots[i])return prev
      // Reuse physically identical faces across material-only restores.
      // A new collider identity would interrupt step smoothing mid-stride.
      // A recycled numeric slot cannot borrow a different support's ID.
      const sameSlot=prev?.slot===slots[i]?prev:undefined
      const delta=(supportTurns(item)-supportTurns(sameSlot?.item)+4)%4
      const record=compile(item,slots[i],sameSlot,delta,deferRigs)
      if(origins?.[i])record.origin=origins[i]
      return record
    })
    // The positions already include all attachment offsets. Rebinding
    // would lose the original reference when a gap is smaller than an ulp.
    return prepare(records,indices,version,preview,examine,undefined,true)
  }
  const transaction=preview=>(changes,expectedVersion=state.snapshot.version,examine)=>{
    check(!busy,'map','reentrant transaction')
    busy=true
    try{
      const candidate=stage(changes,expectedVersion,preview,examine)
      if(!preview){
        remember(undo)
        redo.length=0
        state=candidate
        history='undo'
      }
      return candidate.snapshot
    }finally{busy=false}
  }
  // Recheck both the immediate inverse and older states against the
  // current occupants and access rules before consuming either stack.
  function retrieve(op,steps=1,examine,preview){
    const stack=op==='undo'?undo:op==='redo'?redo:null
    check(Number.isSafeInteger(steps)&&steps>=1&&steps<=16,'map','steps must be 1..16')
    check(stack&&stack.length>=steps,'map','history unavailable')
    check(examine===undefined||typeof examine==='function','map','expected examine function')
    const alternate=stack.at(-steps),version=state.snapshot.version+1
    if(!alternate.snapshot)return rebuild(alternate,version,examine,preview)
    const snapshot=Object.freeze({...alternate.snapshot,version})
    const context=Object.freeze({preview})
    invoke(validate,snapshot,context)
    if(examine)invoke(examine,snapshot,context)
    return {...alternate,snapshot}
  }
  function restore(op,expectedVersion,examine,steps=1){
    check(!busy,'map','reentrant transaction')
    check(expectedVersion===state.snapshot.version,'map','stale revision')
    check(expectedVersion<Number.MAX_SAFE_INTEGER-1,'map','revision exhausted')
    busy=true
    try{
      // Only the destination is ever visible. Intermediate poses may be
      // occupied now and must never move a body or interrupt its stride.
      const candidate=retrieve(op,steps,examine,false)
      const from=op==='undo'?undo:redo,to=op==='undo'?redo:undo
      remember(to)
      for(let i=1;i<steps;i++)remember(to,from.pop())
      from.pop()
      state=candidate
      history=op==='undo'?'redo':'undo'
      return state.snapshot
    }finally{busy=false}
  }
  return {get current(){return state.snapshot},get history(){return history},
    get historyCounts(){return {undo:undo.length,redo:redo.length}},
    inspect(ids,expectedVersion=state.snapshot.version,anchors=false){
      check(expectedVersion===state.snapshot.version,'map','stale revision')
      check(typeof anchors==='boolean','map','anchors must be boolean')
      if(anchors)check(Array.isArray(ids)&&ids.length<=32,'map','anchors require up to 32 explicit ids')
      const group=inspectGroup(state.snapshot,ids,fixedBoxes)
      if(anchors)group.anchors=ids.map(id=>measureAnchors(state.records[state.indices.get(id)].item))
      return group
    },
    edit:transaction(false),preview:transaction(true),restore}
}

// One lazily allocated, prefix-stable RVP point buffer for the entire map.
// Six face IDs. Corners give exact extrema even at the smallest useful LOD.
export function metricRows(count=32768,grain=1){
  check(Number.isFinite(grain)&&grain>=0&&grain<=1,'points','invalid grain')
  check(Number.isSafeInteger(count)&&count>=24&&count<=262144,'points','invalid count')
  const out=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    const face=i%6,axis=face>>1,sign=face%2?1:-1,n=Math.floor(i/6),k=i*12
    const u=n<4?n%2:(.5+n*.7548776662466927)%1
    const v=n<4?n>>1:(.5+n*.5698402909980532)%1
    out[k+axis]=450*sign
    out[k+(axis+1)%3]=(u-.5)*900
    out[k+(axis+2)%3]=(v-.5)*900
    out[k+3]=.8
    out[k+4+axis]=sign
    const edge=Math.min(u,v,1-u,1-v)
    const shade=edge<.008?1:.78+.08*((n*37)%101)/100
    out[k+8]=out[k+9]=out[k+10]=grain===1?shade:.82+grain*(shade-.82)
    out[k+11]=face
  }
  return out
}
