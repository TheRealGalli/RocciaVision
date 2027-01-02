// Project asset -> emissive Studio points. Keep native RVP LOD order and
// verify the complete payload on a single pinned, read-only descriptor.
import fs from 'node:fs'
import path from 'node:path'
import {endianness} from 'node:os'
import {createHash} from 'node:crypto'
import {types} from 'node:util'
import {HOME,dir} from '../project.js'
import {blockRows,codecInfo,decodeBlocks,exactUpperBound} from '../rvp-codec.js'
import {record} from '../solids/bindings.js'
import {number,value} from '../solids/schema-values.js'

const maxRows=2_000_000, maxBytes=BigInt(exactUpperBound(maxRows))
const stat=p=>fs.lstatSync(p,{throwIfNoEntry:false,bigint:true})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
const unit=x=>x>=0&&x<=1
const channel=x=>Math.round(x*255).toString(16).padStart(2,'0')
function check(ok,message) {
  if(!ok)throw Error('Studio11 RVP: '+message)
}

function options(project,input) {
  check(typeof project==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(project) &&
    !Object.hasOwn(Object.prototype,project),'invalid project')
  const {file,count=40000,radius=.004,intensity=1,scale=1,position=[0,0,0]}=
    record(input,'rvp',['file','count','radius','intensity','scale','position'])
  check(typeof file==='string' && file.length<=512 && file.startsWith('assets/') &&
    !/[\\:\x00-\x1f\x7f]/.test(file),'expected assets/name.rvp')
  const parts=file.split('/')
  check(parts.length<=16 && parts.every(s=>s && s[0]!=='.' && s===s.trim() && !s.endsWith('.')) &&
    /.+\.rvp$/i.test(parts.at(-1)),'invalid asset path')
  number(count,1,40000,'rvp.count',true)
  number(radius,1e-12,1e6,'rvp.radius')
  number(intensity,0,1e8,'rvp.intensity')
  number(scale,1e-6,1e6,'rvp.scale')
  check(!types.isProxy(position),'invalid position')
  return {parts,count,radius,intensity,scale,offset:value('position',position,'rvp.position')}
}

function readAll(fd,buffer) {
  let offset=0
  while(offset<buffer.length) {
    const n=fs.readSync(fd,buffer,offset,buffer.length-offset,null)
    check(n>0,'truncated file')
    offset+=n
  }
}

// Use the native block decoder directly: opening the path again in a
// separate reader could follow a replacement after the checks above.
function decode(fd,bytes,{count,radius,intensity,scale,offset}) {
  const header=Buffer.alloc(48)
  readAll(fd,header)
  const magic=header.toString('latin1',0,4), n=header.readUInt32LE(4)
  check(n>=100 && n<=maxRows,'invalid source row count')
  if(magic==='RVP2')codecInfo(header,bytes)
  else check(magic==='RVP1' && header.readUInt32LE(8)===48 && header.readUInt32LE(12)===0 &&
    bytes===48+n*48,'invalid format or length')
  const out=[], scratch=new Float32Array(Math.min(n,blockRows)*12)
  function visit(rows) {
    for(let i=0;i<rows.length;i+=12) {
      const normal=rows[i+4]**2+rows[i+5]**2+rows[i+6]**2, part=rows[i+11]
      check(Math.abs(rows[i])<=900 && Math.abs(rows[i+1])<=900 && Math.abs(rows[i+2])<=900 &&
        normal>.98 && normal<1.02 && unit(rows[i+3]) && unit(rows[i+7]) &&
        unit(rows[i+8]) && unit(rows[i+9]) && unit(rows[i+10]) &&
        Number.isInteger(part) && part>=0 && part<=0xffffff,'invalid particle data')
      if(out.length>=count)continue
      const position=offset.map((v,k)=>number(v+scale*rows[i+k],-1e6,1e6,'rvp.world'))
      const color='#'+channel(rows[i+8])+channel(rows[i+9])+channel(rows[i+10])
      out.push({position,color,radius,intensity})
    }
  }
  if(magic==='RVP2')decodeBlocks(fd,header,bytes,n,scratch,visit,readAll)
  else {
    const sha=createHash('sha256'), raw=Buffer.from(scratch.buffer), swap=endianness()!=='LE'
    for(let first=0;first<n;first+=blockRows) {
      const chunk=raw.subarray(0,(n-first)*48)
      readAll(fd,chunk)
      sha.update(chunk)
      if(swap)chunk.swap32()
      visit(scratch.subarray(0,chunk.length/4))
    }
    check(sha.digest().equals(header.subarray(16)),'damaged payload')
  }
  return out
}

export function readPoints(project,desc) {
  const spec=options(project,desc)
  try {
    let file=dir(project)
    const parents=[HOME,file]
    for(const part of spec.parts.slice(0,-1))parents.push(file=path.join(file,part))
    const pins=parents.map(p=>{
      const s=stat(p)
      check(s?.isDirectory(),'expected existing directories without links')
      return s
    })
    file=path.join(file,spec.parts.at(-1))
    const source=stat(file)
    check(source?.isFile() && source.nlink===1n,'expected a regular asset without links')
    check(source.size>=48n && source.size<=maxBytes,'file size out of range')
    const stable=s=>same(s,source) && s.isFile() && s.nlink===1n &&
      s.size===source.size && s.ctimeNs===source.ctimeNs
    const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
    const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
    try {
      const verify=()=>check(parents.every((p,i)=>same(pins[i],stat(p))) &&
        stable(fs.fstatSync(fd,{bigint:true})) && stable(stat(file)),'asset changed while reading')
      verify()
      const points=decode(fd,Number(source.size),spec)
      verify()
      return points
    } finally { fs.closeSync(fd) }
  } catch(error) {
    if(error.syscall)throw Error('Studio11 RVP: local file unavailable')
    throw error
  }
}
