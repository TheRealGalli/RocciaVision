// Geometry only. Keep the opaque page-set identity outside the simulation.
// A reconnect can start another world at the very same version number.
import {supportTurns} from './map.js'

const ids=new WeakMap()
const size=64
const fields=['format','version','revision','dimension','total','offset','next','elements','turns']
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const check=(ok,message)=>{if(!ok)throw RangeError('capture: '+message)}
function version(v){
  check(Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER,'expectedVersion required')
}
function length(total,offset){
  check(Number.isSafeInteger(total)&&total>=0&&total<=1024,'invalid total')
  check(Number.isSafeInteger(offset)&&offset>=0&&offset%size===0&&
    (offset<total||total===0&&offset===0),'invalid offset')
  return Math.min(size,total-offset)
}

export function capturePage(world,request){
  const {map}=world
  const {expectedVersion,offset=0}=request
  version(expectedVersion)
  check(expectedVersion===map.version,'stale revision')
  check(Object.keys(request).every(k=>['id','op','expectedVersion','offset'].includes(k)),'unexpected command field')
  const total=map.elements.length,end=offset+length(total,offset)
  let revision=ids.get(map)
  if(!revision){
    revision=globalThis.crypto.randomUUID()
    ids.set(map,revision)
  }
  const elements=map.elements.slice(offset,end)
  return {version:map.version,capture:{format:1,version:map.version,revision,
    dimension:world.player.motor.dimension,total,offset,next:end===total?null:end,
    elements,turns:elements.map(supportTurns)}}
}

// Require a complete, contiguous stream from the very same immutable map.
// The UUID detects accidental mixing. Geometry still needs full validation
// by the receiving world before the reconstructed configuration can be used.
function accept(page,first,offset,expectedVersion){
  check(page&&typeof page==='object'&&!Array.isArray(page)&&page.format===1&&
    Object.keys(page).every(k=>fields.includes(k)),'invalid page')
  check(page.version===expectedVersion,'stale revision')
  check(typeof page.revision==='string'&&uuid.test(page.revision),'invalid revision id')
  check(page.dimension===2||page.dimension===3,'invalid dimension')
  check(page.revision===first.revision&&page.dimension===first.dimension&&page.total===first.total,'mixed pages')
  check(page.offset===offset,'out of order or duplicate page')
  const n=length(page.total,offset)
  check(page.next===(offset+n===page.total?null:offset+n),'invalid next offset')
  check(Array.isArray(page.elements)&&Array.isArray(page.turns)&&
    page.elements.length===n&&page.turns.length===n,'invalid page length')
  for(let i=0;i<n;i++){
    const t=page.turns[i]
    check(Number.isInteger(t)&&t>=0&&t<4&&(page.dimension===3||!t),'invalid support rotation')
    check(typeof page.elements[i]?.id==='string','invalid element')
  }
  return page.next
}

export function unpackCapture(pages,expectedVersion,dimension){
  version(expectedVersion)
  check(Array.isArray(pages)&&pages.length>0&&pages.length<=16,'expected 1..16 pages')
  const elements=[],turns=new Map()
  let offset=0
  for(const page of pages){
    check(offset!==null,'trailing page')
    offset=accept(page,pages[0],offset,expectedVersion)
    check(page.dimension===dimension,'source dimension mismatch')
    for(let i=0;i<page.elements.length;i++){
      const item=page.elements[i]
      elements.push(item)
      if(page.turns[i])turns.set(item.id,page.turns[i])
    }
  }
  check(offset===null,'incomplete capture')
  return {elements,turns}
}

export async function capturePages(command,expectedVersion){
  version(expectedVersion)
  const pages=[]
  let offset=0
  do{
    const reply=await command({op:'capture',expectedVersion,offset})
    check(reply?.version===expectedVersion,'stale revision')
    const page=reply.capture
    offset=accept(page,pages[0]??page,offset,expectedVersion)
    pages.push(page)
  }while(offset!==null)
  return pages
}
