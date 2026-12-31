// Fixed memory for completed frames, in record order. record() neither reads
// the clock nor allocates. Call report() on demand, outside the render loop.
// The rAF interval describes the gap leading INTO the frame. Queue time ends
// at the JS completion callback, so it includes scheduling and any backlog.
// Neither value is a hardware GPU timestamp or a sum of the other channels.
const limit=16.67
const valid=ms=>Number.isFinite(ms)&&ms>=0
const round=ms=>+ms.toFixed(3)

export function createFrameTimings(capacity=240){
  if(!Number.isSafeInteger(capacity)||capacity<1||capacity>65536)
    throw RangeError('timing: capacity must be 1..65536')
  const rows=new Float64Array(4*capacity)
  let total=0,samples=0,next=0
  function reset(){
    total=samples=next=0
  }
  function record(intervalMs,simulationMs,encodeMs,queueMs){
    if(!valid(intervalMs)||!valid(simulationMs)||!valid(encodeMs)||!valid(queueMs))
      throw RangeError('timing: expected finite nonnegative milliseconds')
    rows[next]=intervalMs
    rows[next+capacity]=simulationMs
    rows[next+2*capacity]=encodeMs
    rows[next+3*capacity]=queueMs
    if(++next===capacity)next=0
    if(samples<capacity)samples++
    total++
  }
  function report(){
    const scratch=new Float64Array(samples)
    const quantile=q=>samples?round(scratch[Math.ceil(samples*q)-1]):null
    function channel(offset){
      let over16_67ms=0
      for(let i=0;i<samples;i++){
        const ms=rows[offset+i]
        scratch[i]=ms
        if(ms>limit)over16_67ms++
      }
      scratch.sort()
      return {p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),max:quantile(1),over16_67ms}
    }

    // Largest intervals in the retained window. Keep the latest on ties.
    // Use full precision for ranking and threshold counts, round for JSON.
    const indices=[]
    for(let i=0;i<samples;i++){
      const index=total-i, gap=rows[(index-1)%capacity]
      let rank=0
      while(rank<indices.length&&gap<=rows[(indices[rank]-1)%capacity])rank++
      if(rank===3)continue
      for(let j=Math.min(2,indices.length);j>rank;j--)indices[j]=indices[j-1]
      indices[rank]=index
    }
    const peaks=indices.map(index=>{
      const i=(index-1)%capacity
      return {index,intervalMs:round(rows[i]),simulationMs:round(rows[i+capacity]),
        encodeMs:round(rows[i+2*capacity]),queueMs:round(rows[i+3*capacity])}
    })
    return {samples,total,intervalMs:channel(0),simulationMs:channel(capacity),
      encodeMs:channel(2*capacity),queueMs:channel(3*capacity),peaks}
  }
  return {record,report,reset}
}
