import assert from 'node:assert/strict'
import {closeSync,mkdtempSync,openSync,readSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {verifyFilm} from '../../engine/solids/mp4-check.js'

// Synthetic indexing only. The reader must not decode these dummy samples.
const cat=(...parts)=>Buffer.concat(parts)
function words(...values){
  const buf=Buffer.alloc(4*values.length)
  values.forEach((v,i)=>buf.writeUInt32BE(v,i*4))
  return buf
}
function box(name,...parts){
  const payload=cat(...parts)
  return cat(words(payload.length+8),Buffer.from(name),payload)
}
const spec={frames:4,width:64,height:32,fps:25}
const ftyp=box('ftyp',Buffer.from('isom'),words(0))
function film({wide=false,fixed=false,offset=0,stsc=3,desc=1,ticks=160,rate=1000,
  md=4,clockCount=4,video=true,duplicate=false,fast=true,body=20,moovExtra=Buffer.alloc(0)}={}){
  const header=wide?words(0x01000000,0,0,0,0,rate,0,ticks):words(0,0,0,rate,ticks)
  const avc=box('avc1',Buffer.alloc(24),words(64*65536+32),Buffer.alloc(50),box('avcC',words(0x01640000,0)))
  function index(base){
    const offsets=[base+offset,base+5,base+10]
    const positions=wide?box('co64',words(0,3,...offsets.flatMap(o=>[0,o]))):box('stco',words(0,3,...offsets))
    const sample=box('stbl',
      box('stsd',words(0,1),avc),
      box('stsz',fixed?words(0,5,md):words(0,0,md,5,5,4,6)),
      box('stts',words(0,2,1,40,clockCount-1,40)),
      box('stsc',words(0,2,1,1,1,stsc,2,desc)),positions)
    const track=box('trak',box('mdia',box('hdlr',words(0,0),Buffer.from(video?'vide':'soun')),
      box('mdhd',header),box('minf',sample)))
    return box('moov',box('mvhd',header),track,duplicate?track:Buffer.alloc(0),moovExtra)
  }
  const mdat=wide?cat(words(1),Buffer.from('mdat'),words(0,16+body),Buffer.alloc(body)):box('mdat',Buffer.alloc(body))
  const free=box('free')
  const moov=index(ftyp.length+index(0).length+free.length+(wide?16:8))
  return fast?cat(ftyp,moov,free,mdat):cat(ftyp,mdat,moov)
}

const dir=mkdtempSync(join(tmpdir(),'rv-film-index-')),path=join(dir,'film.mp4')
function check(buf,expected=spec){
  writeFileSync(path,buf)
  const fd=openSync(path,'r')
  try{
    const result=verifyFilm(fd,expected)
    const first=Buffer.alloc(8)
    assert.equal(readSync(fd,first,0,8,null),8)
    assert.deepEqual(first,ftyp.subarray(0,8))
    return result
  }finally{closeSync(fd)}
}

try{
  for(const wide of [true,false])for(const fixed of [true,false]){
    assert.deepEqual(check(film({wide,fixed})),{frames:4,width:64,height:32,seconds:.16})
    assert.throws(()=>check(film({wide,fixed,offset:1})),/chunk position/)
  }
  const good=film()
  for(const args of [{stsc:2},{stsc:4},{desc:2},{ticks:161},{rate:2000},{md:3},
    {clockCount:3},{clockCount:5},{video:false},{duplicate:true},{fast:false},{body:19},{body:21},
    {moovExtra:words(0,0)},{moovExtra:words(7,0)},{moovExtra:words(0xffffffff,0)}]){
    assert.throws(()=>check(film(args)),/Invalid MP4 output/)
  }
  for(const patch of [{width:128},{height:24},{frames:3},{frames:18001},{fps:40},{fps:NaN}]){
    assert.throws(()=>check(good,{...spec,...patch}),/Invalid MP4 output/)
  }
  assert.equal(check(good,{...spec,fps:31.25}).seconds,.16)
  for(const end of [0,1,8,17,100,good.length-20,good.length-1]){
    assert.throws(()=>check(good.subarray(0,end)),/Invalid MP4 output/)
  }
  assert.throws(()=>check(cat(good,words(1,0,0xffffffff,0))),/unsafe 64-bit/)
  assert.throws(()=>check(cat(good,...Array(70).fill(box('free')))),/box header/)
  console.log('MP4 index verification OK · stsz, stts, stsc, stco/co64, extended mdat, truncation')
}finally{rmSync(dir,{recursive:true,force:true})}
