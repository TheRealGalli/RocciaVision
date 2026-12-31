// A stable spatial ordering for matching two surfaces. Only the destination
// is reordered. Source rows keep their permanent IDs, colours and part numbers.
function spreadBits(x){
  x=Math.max(0,Math.min(1023,Math.floor(x+512)))
  x=(x|x<<16)&0x030000ff
  x=(x|x<<8)&0x0300f00f
  x=(x|x<<4)&0x030c30c3
  return (x|x<<2)&0x09249249
}

// A Morton key has three 10-bit digits. Prefix offsets followed by forward
// scatter preserve input order on ties, including clamped coordinates.
function spatialOrder(a,key,temp,hist){
  const n=a.length/12,order=new Uint32Array(n)
  hist?.fill(0)
  for(let i=0,k=0;i<n;i++,k+=12){
    const value=(spreadBits(a[k])<<2)|(spreadBits(a[k+1])<<1)|spreadBits(a[k+2])
    key[i]=value
    if(!hist){order[i]=i;continue}
    hist[value&1023]++
    hist[1024+((value>>>10)&1023)]++
    hist[2048+(value>>>20)]++
  }
  // For tiny clouds retain the stable sort instead of allocating and
  // clearing more histogram slots than the destination can hold.
  if(!hist)return order.sort((i,j)=>key[i]-key[j])
  for(let start=0;start<3072;start+=1024){
    let offset=0
    for(let i=start;i<start+1024;i++){
      const count=hist[i]
      hist[i]=offset
      offset+=count
    }
  }
  for(let i=0;i<n;i++)order[hist[key[i]&1023]++]=i
  for(let i=0;i<n;i++){
    const id=order[i]
    temp[hist[1024+((key[id]>>>10)&1023)]++]=id
  }
  for(let i=0;i<n;i++){
    const id=temp[i]
    order[hist[2048+(key[id]>>>20)]++]=id
  }
  return order
}

// When loading a native target directly into its final buffer, complete
// shorter clouds in the unused tail. Each sorted target rank occurs at
// least once because the reader caps the target at the source length.
// Assign duplicates to new slots so the remaining operation is a permutation.
function reorder(out,src,dst,from){
  let next=dst.length,previous=-1
  for(let i=0;i<src.length;i++){
    const rank=Math.floor((i+.5)*dst.length/src.length),id=dst[rank]
    if(rank===previous){
      out.copyWithin(next*12,id*12,id*12+12)
      from[src[i]]=next++
    }else from[src[i]]=id
    previous=rank
  }
  // Rotate each cycle with one saved row. Fixed points also mark visited rows.
  const row=new Float32Array(12)
  for(let i=0;i<src.length;i++){
    if(from[i]===i)continue
    row.set(out.subarray(i*12,i*12+12))
    let j=i
    while(from[j]!==i){
      const k=from[j]
      out.copyWithin(j*12,k*12,k*12+12)
      from[j]=j
      j=k
    }
    out.set(row,j*12)
    from[j]=j
  }
}

// Generated clouds are independent: use the unpublished destination as
// scratch. A native target may already occupy its prefix, so use indices only.
export function pairTarget(out,a,b){
  if(!b.length||a.length!==out.length||a.length%12||b.length%12)throw Error('model: invalid spatial pairing rows')
  const n=Math.max(a.length,b.length)/12
  const inPlace=out.buffer===b.buffer&&out.byteOffset===b.byteOffset
  if(inPlace&&b.length>out.length)throw Error('model: target exceeds its buffer')
  const work=!inPlace&&out.length>=2*n?new Uint32Array(out.buffer,out.byteOffset,out.length):new Uint32Array(2*n)
  const temp=work.subarray(n,2*n)
  const hist=out.length<2*n+3072?null:
    work.length>=2*n+3072?work.subarray(2*n,2*n+3072):new Uint32Array(3072)
  const src=spatialOrder(a,work,temp,hist),dst=spatialOrder(b,work,temp,hist)
  if(inPlace)return reorder(out,src,dst,temp)
  for(let i=0;i<src.length;i++){
    const j=dst[Math.floor((i+.5)*dst.length/src.length)]*12,k=src[i]*12
    for(let d=0;d<12;d++)out[k+d]=b[j+d]
  }
}

// A very short target costs less than an additional key array and scratch.
// Both paths keep the same two sorted orders. Compare only the extra words.
export function targetBuffer(out,count){
  const n=out.length/12
  const extra=2*n+12+(out.length>=2*n+3072?3072:0)
  return count*12<extra?new Float32Array(count*12):out.subarray(0,count*12)
}
