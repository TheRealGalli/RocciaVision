// Shared material-space subdivision for the physical cells, RVP point
// labels and contact stamps. X varies first, then Y, then Z.
export function boxCuts({grid,cuts},check){
 const custom=cuts!==undefined
 check(custom!==(grid!==undefined),'choose exactly one of grid or cuts')
 let bounds
 if(custom){
   check(Array.isArray(cuts)&&cuts.length===3,'cuts needs three lists of fractions')
   bounds=Array.from(cuts,axis=>{
     check(Array.isArray(axis)&&axis.length<=31,'cuts needs 0..31 positions per axis')
     let last=0
     for(const x of axis){
       check(Number.isFinite(x)&&x>last&&x<1,'cuts must increase strictly inside (0,1)')
       last=x
     }
     return [0,...axis,1]
   })
   grid=bounds.map(v=>v.length-1)
 }else{
   check(Array.isArray(grid)&&grid.length===3&&Array.from(grid).every(n=>Number.isInteger(n)&&n>=1&&n<=32),
     'grid needs three positive integers')
   grid=grid.slice()
 }
 const count=grid[0]*grid[1]*grid[2]
 check(count>=2&&count<=32,'grid or cuts need 2..32 cells')
 function cell(k,t){
   // Put points on an internal plane in the positive-side cell. The
   // endpoint clamp also covers outer faces rounded during RVP encoding.
   const n=grid[k]
   if(n===1)return 0
   if(!custom)return Math.min(n-1,Math.max(0,Math.floor(t*n+Number.EPSILON*n*4)))
   let lo=0,hi=n
   while(hi-lo>1){
     const m=lo+hi>>1
     if(t+4*Number.EPSILON>=bounds[k][m])lo=m
     else hi=m
   }
   return lo
 }
 function piece(x,y,z,half,mass){
   const indices=[x,y,z]
   if(!custom){
     const size=half.map((r,k)=>2*r/grid[k])
     const offset=indices.map((a,k)=>(a+.5-.5*grid[k])*size[k])
     return {size,offset,mass:mass/count}
   }
   const width=indices.map((i,k)=>bounds[k][i+1]-bounds[k][i])
   const size=width.map((v,k)=>2*half[k]*v)
   const offset=indices.map((i,k)=>half[k]*(bounds[k][i]-(1-bounds[k][i+1])))
   return {size,offset,mass:mass*width[0]*width[1]*width[2]}
 }
 return {grid,count,cell,piece,custom}
}
