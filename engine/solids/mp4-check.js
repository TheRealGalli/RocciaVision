// Finalization check for the encoder's single-track, fast-start AVC output.
// Inspect only top-level headers and bounded metadata, never decode or read mdat.
import {fstatSync,readSync} from 'node:fs'

function check(ok,what){
  if(!ok)throw new Error('Invalid MP4 output: '+what)
}
function u64(b,i){
  const n=Number(b.readBigUInt64BE(i))
  check(Number.isSafeInteger(n),'unsafe 64-bit value')
  return n
}
function read(fd,at,n){
  const b=Buffer.allocUnsafe(n)
  for(let i=0;i<n;){
    const got=readSync(fd,b,i,n-i,at+i)
    check(got>0,'truncated metadata')
    i+=got
  }
  return b
}

// Positive, explicit lengths only. Reject duplicate required boxes. Unknown
// siblings (e.g. udta or colr) are skipped in O(1), with a bound on box count.
function boxes(length,take){
  const found=new Map()
  for(let pos=0,count=0;pos<length;){
    check(++count<=64 && length-pos>=8,'box header')
    const header=take(pos,8),type=header.toString('latin1',4,8)
    let size=header.readUInt32BE(),skip=8
    if(size===1){
      check(length-pos>=16,'truncated extended header')
      size=u64(take(pos+8,8),0)
      skip=16
    }
    check(size>=skip && size<=length-pos,'box length')
    found.set(type,found.has(type)?null:{at:pos+skip,length:size-skip})
    pos+=size
  }
  return (name,optional=false)=>{
    if(optional && !found.has(name))return
    const box=found.get(name)
    check(box,'missing or duplicate '+name)
    return box
  }
}
function children(data){
  const take=(i,n)=>data.subarray(i,i+n)
  const get=boxes(data.length,take)
  return (name,optional)=>{
    const box=get(name,optional)
    if(box)return take(box.at,box.length)
  }
}
function clock(data){
  const long=data[0]===1
  check((long || data[0]===0) && data.length>=(long?32:20),'time header')
  const rate=data.readUInt32BE(long?20:12)
  const ticks=long?u64(data,24):data.readUInt32BE(16)
  check(rate && ticks,'duration')
  return {rate,ticks}
}
function table(data,step,limit){
  check(data.length>=8 && data.readUInt32BE()===0,'sample table header')
  const count=data.readUInt32BE(4)
  check(count>0 && count<=limit && data.length===8+count*step,'sample table length')
  return count
}

// The only stream occupies the complete contiguous media payload. Follow
// sample-to-chunk runs in file order and verify every declared chunk address.
function checkChunks(stbl,mdat,frames){
  const sizes=stbl('stsz')
  check(sizes.length>=12 && sizes.readUInt32BE()===0 && sizes.readUInt32BE(8)===frames,'stsz frame count')
  const fixed=sizes.readUInt32BE(4)
  check(sizes.length===12+(fixed?0:4*frames),'stsz length')
  const wide=stbl('co64',true),narrow=stbl('stco',true)
  check(!!wide!==!!narrow,'chunk offsets')
  const chunks=table(wide||narrow,wide?8:4,frames)
  const sc=stbl('stsc'),runs=table(sc,12,chunks)
  let frame=0,chunk=1,at=mdat.at
  for(let r=0;r<runs;r++){
    const i=8+12*r
    const per=sc.readUInt32BE(i+4)
    const stop=r+1===runs?chunks+1:sc.readUInt32BE(i+12)
    check(sc.readUInt32BE(i)===chunk && per>0 && sc.readUInt32BE(i+8)===1 &&
      stop>chunk && stop<=chunks+1 && per*(stop-chunk)<=frames-frame,'stsc run')
    for(;chunk<stop;chunk++){
      const offset=wide?u64(wide,8+8*(chunk-1)):narrow.readUInt32BE(8+4*(chunk-1))
      check(offset===at,'chunk position')
      for(let j=0;j<per;j++,frame++){
        const size=fixed||sizes.readUInt32BE(12+4*frame)
        check(size>0 && size<=mdat.at+mdat.length-at,'sample length')
        at+=size
      }
    }
  }
  check(frame===frames && at===mdat.at+mdat.length,'media coverage')
}

export function verifyFilm(fd,{frames,width,height,fps}){
  check(Number.isInteger(frames) && frames>=1 && frames<=18000,'expected frames')
  check(Number.isFinite(fps) && fps>=1 && fps<=60,'expected fps')
  check([width,height].every(x=>Number.isInteger(x)&&x>=16&&x<=4096&&x%2===0),'expected dimensions')
  const stat=fstatSync(fd)
  check(stat.isFile() && Number.isSafeInteger(stat.size),'expected regular file')
  const top=boxes(stat.size,(i,n)=>read(fd,i,n))
  const ftyp=top('ftyp'),moov=top('moov'),mdat=top('mdat')
  check(ftyp.at<moov.at && ftyp.length>=8 && moov.at<mdat.at && mdat.length>0,'fast start')
  check(moov.length<=2*1024*1024,'metadata limit')
  const movie=children(read(fd,moov.at,moov.length))
  const media=children(children(movie('trak'))('mdia'))
  check(media('hdlr').toString('latin1',8,12)==='vide','video stream')
  const stbl=children(children(media('minf'))('stbl'))
  const sd=stbl('stsd')
  check(sd.length>=8 && sd.readUInt32BE()===0 && sd.readUInt32BE(4)===1,'sample description')
  const avc=children(sd.subarray(8))('avc1')
  check(avc.length>=78 && avc.readUInt16BE(24)===width && avc.readUInt16BE(26)===height,'AVC dimensions')
  const config=children(avc.subarray(78))('avcC')
  check(config.length>=7 && config[0]===1,'AVC configuration')
  const {rate,ticks}=clock(media('mdhd'))
  const stts=stbl('stts'),runs=table(stts,8,frames)
  let samples=0,duration=0
  for(let i=0;i<runs;i++){
    const count=stts.readUInt32BE(8+i*8),delta=stts.readUInt32BE(12+i*8)
    check(count && delta && count<=frames-samples,'stts run')
    samples+=count
    duration+=count*delta
  }
  check(samples===frames && duration===ticks,'stts frame count or duration')
  const seconds=duration/rate,mv=clock(movie('mvhd'))
  check(Math.abs(seconds*fps-frames)<=1+1e-8 && Math.abs(mv.ticks/mv.rate*fps-frames)<=1+1e-8,'video duration')
  checkChunks(stbl,mdat,frames)
  check(fstatSync(fd).size===stat.size,'file changed')
  return {frames:samples,width,height,seconds}
}
