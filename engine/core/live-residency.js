// Plan a live push in the existing world buffer. Addresses are vec4 rows.
// Omit layers without storage. Do not retain blocks, mutate the stage or
// upload any data until all layers and the transition have been validated.
export function liveBlockRows(block,maxRows){
  if(block==null)return 0
  if(!(block instanceof Float32Array)||block.length===0||block.length%4)
    throw Error('live: expected complete Float32Array vec4 rows')
  const rows=block.length/4
  if(rows>maxRows)throw Error('live: too many points in one act')
  return rows
}

// Fit a full-size default model and its neighbour. Bound prepared data
// separately to the previous twelve one-third-arena blocks (128 MiB).
export function liveCache(room){
  const blocks=new Map(),limit=12*Math.floor(room/3)
  const maxRows=Math.floor(room/2)
  let used=0
  return {maxRows,get rows(){return used},get size(){return blocks.size},
    async read(key,produce){
      if(blocks.has(key))return blocks.get(key)
      const block=await produce()
      const rows=liveBlockRows(block,maxRows)
      if(blocks.has(key))return blocks.get(key)
      while(blocks.size&&(blocks.size>=12||used+rows>limit)){
        const oldest=blocks.keys().next().value
        used-=liveBlockRows(blocks.get(oldest),maxRows)
        blocks.delete(oldest)
      }
      blocks.set(key,block)
      used+=rows
      return block
    }
  }
}

export function planLiveRows(acts,place,time,capacity,blocks,maxPerBlock=Math.floor(capacity/3)){
  if(!Number.isFinite(time)||!Number.isSafeInteger(capacity)||capacity<=0||
     !Number.isSafeInteger(maxPerBlock)||maxPerBlock<0||maxPerBlock>capacity)
    throw Error('live: invalid clock or world storage capacity')
  if(!Array.isArray(blocks)||blocks.length>3)throw Error('live: at most three world blocks')
  const slots=Array(blocks.length).fill(null),todo=[]
  blocks.forEach((block,i)=>{
    const rows=liveBlockRows(block,maxPerBlock)
    if(rows)todo.push({i,rows})
  })
  if(!todo.length)return slots

  // The outgoing act remains visible through the incoming travel's end,
  // even when its own to/from boundary is in the past. Future acts have
  // already been uploaded. A repeated skin may appear at the same address.
  const occupied=new Map()
  for(let i=acts.length-1;i>=0;i--){
    if(i+1<acts.length&&acts[i+1].a1<=time)break
    for(const layer of acts[i].layers){
      const slot=place.get(layer)
      if(!slot)continue
      const [at,n]=slot
      if(!Number.isSafeInteger(at)||!Number.isSafeInteger(n)||at<0||n<0||at+n>capacity)
        throw Error('live: invalid resident world address')
      if(n)occupied.set(at,Math.max(n,occupied.get(at)??0))
    }
  }
  const holes=[]
  let pos=0
  for(const [at,n] of [...occupied].sort((a,b)=>a[0]-b[0])){
    if(pos<at)holes.push({at:pos,left:at-pos})
    pos=Math.max(pos,at+n)
  }
  if(pos<capacity)holes.push({at:pos,left:capacity-pos})

  // With k incoming blocks at most k holes can be used. Replacing a
  // smaller hole by a larger unused one never invalidates a solution.
  // Search all assignments among these k, including fragmented layouts.
  const bins=holes.sort((a,b)=>b.left-a.left||a.at-b.at).slice(0,todo.length)
  todo.sort((a,b)=>b.rows-a.rows)
  function fit(j){
    if(j===todo.length)return true
    const {i,rows}=todo[j]
    for(const hole of bins){
      if(hole.left<rows)continue
      slots[i]=[hole.at,rows]
      hole.at+=rows
      hole.left-=rows
      if(fit(j+1))return true
      hole.at-=rows
      hole.left+=rows
    }
    return false
  }
  if(!fit(0))throw Error('live: insufficient world storage for active and queued acts. Reduce count or queue fewer acts.')
  return slots
}
