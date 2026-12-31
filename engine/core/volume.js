// Orthogonal velocity projections for the linearized incompressibility
// constraint. D is the centered divergence, omitting 1/(2h), which cancels
// against the row norm. Pinned degrees of freedom have zero velocity.
export function volumeConstraints(g,pins,strength){
 const cells=[]
 const yz=3*g,zz=3*g*g
 for(let z=1;z<g-1;z++)for(let y=1;y<g-1;y++)for(let x=1;x<g-1;x++){
  const i=3*(x+g*(y+g*z))
  const row=[i+3,i-3,i+1+yz,i+1-yz,i+2+zz,i+2-zz]
  // Index N is a throw-away degree of freedom, held at zero.
  const free=row.map(q=>pins[Math.floor(q/3)]?3*g**3:q)
  const n=free.filter(q=>q!==3*g**3).length
  if(n)cells.push(...free,strength/n)
 }
 const rows=Float64Array.from(cells),sink=3*g**3
 return v=>{
  // A forward and reverse sweep reduce directional bias. Each update
  // removes a component along a constraint gradient and cannot add energy.
  for(const direction of [1,-1]){
   for(let j=direction===1?0:rows.length-7;j>=0&&j<rows.length;j+=direction*7){
    const a=rows[j],b=rows[j+1],c=rows[j+2],d=rows[j+3],e=rows[j+4],f=rows[j+5]
    const q=(v[a]-v[b]+v[c]-v[d]+v[e]-v[f])*rows[j+6]
    v[a]-=q;v[b]+=q;v[c]-=q;v[d]+=q;v[e]-=q;v[f]+=q
    v[sink]=0
   }
  }
 }
}

// Inspect deformation where the renderer samples the field. The derivative
// at a cell center is the difference of the mean offsets on opposite faces.
// Sampling cannot certify the entire cell, but negative volume is a clear alert.
export function volumeMetrics(data,offset,spec){
 const g=spec.grid,step=[4,4*g,4*g*g],q=.25/spec.spacing
 let peak=0,minJacobian=Infinity,maxJacobian=-Infinity,total=0
 const J=new Float64Array(9)
 for(let z=0,i=offset;z<g;z++)for(let y=0;y<g;y++)for(let x=0;x<g;x++,i+=4){
  peak=Math.max(peak,data[i]**2+data[i+1]**2+data[i+2]**2)
  if(x===g-1||y===g-1||z===g-1)continue
  for(let k=0;k<3;k++){
   const h=step[k],a=step[(k+1)%3],b=step[(k+2)%3]
   for(let j=0;j<3;j++){
    const u=i+j,v=u+h
    J[k*3+j]=(j===k?1:0)+q*((data[v]-data[u])+(data[v+a]-data[u+a])+(data[v+b]-data[u+b])+(data[v+a+b]-data[u+a+b]))
   }
  }
  const det=J[0]*(J[4]*J[8]-J[5]*J[7])-J[3]*(J[1]*J[8]-J[2]*J[7])+J[6]*(J[1]*J[5]-J[2]*J[4])
  minJacobian=Math.min(det,minJacobian);maxJacobian=Math.max(det,maxJacobian)
  total+=Math.abs(1-det)
 }
 const round=n=>+n.toFixed(5)
 return {peak:round(Math.sqrt(peak)),minJacobian:round(minJacobian),maxJacobian:round(maxJacobian),meanVolumeError:round(total/(g-1)**3)}
}
