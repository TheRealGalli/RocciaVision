// Native RVP test gauge. One local unit = 20 micrometres.
// Face selection by area, with independent low-discrepancy coordinates.
function radical(i,base){
  let value=0,weight=1
  for(;i;i=Math.floor(i/base)){
    weight/=base
    value+=weight*(i%base)
  }
  return value
}

function ring(i){
  if(i===0)return [480,0,25,0,0,1] // stationary pivot witness
  if(i<=16){
    const n=i-1,r=n&4?470:500,sign=n&8?-1:1
    const [x,y]=[[1,0],[0,1],[-1,0],[0,-1]][n%4]
    return [r*x,r*y,25*sign,0,0,sign]
  }
  const a=2*Math.PI*radical(i,2),x=Math.cos(a),y=Math.sin(a)
  const u=radical(i,3),v=radical(i,5)
  // Surface areas divided by 2*pi. The two rims have height 50.
  const f=u*(50*(500+470)+500**2-470**2)
  if(f<50*(500+470)){
    const outer=f<50*500,r=outer?500:470,s=outer?1:-1
    return [r*x,r*y,50*v-25,s*x,s*y,0]
  }
  const r=Math.sqrt(470**2+v*(500**2-470**2)),s=u<.8125?1:-1
  return [r*x,r*y,25*s,0,0,s]
}

function arm(i){
  if(i<2)return [i===0?480:260,0,25,0,0,-1] // hinge and moving tip
  if(i<10){
    const n=i-2
    return [n&1?480:260,n&2?9:-9,n&4?35:25,0,0,n&4?1:-1]
  }
  const u=radical(i,2),v=radical(i,3),w=radical(i,5)
  const s=w<.5?-1:1,f=(2*w%1)*(220*18+220*10+18*10)
  if(f<220*18)return [260+220*u,18*v-9,30+5*s,0,0,s]
  if(f<220*28)return [260+220*u,9*s,25+10*v,0,s,0]
  return [370+110*s,18*u-9,25+10*v,s,0,0]
}

// Each quartet preserves both parts. The first 40 rows include all extrema.
// Rotate part 2 around +Z at [480,0,25]. Rows 0 and 3 coincide at the hinge.
export function macroRows(){
  const rows=new Float32Array(32768*12)
  for(let i=0;i<rows.length/12;i++){
    const moving=i%4===3
    const [x,y,z,nx,ny,nz]=moving?arm(i>>2):ring(i-(i>>2))
    const rgb=moving?[1,.45,.12]:[.22,.72,1]
    rows.set([x,y,z,.92,nx,ny,nz,.55,...rgb,moving?2:1],12*i)
  }
  return rows
}
