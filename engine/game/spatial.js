// One tree per active world, for the immutable suffix of world.boxes only.
// Never rearrange that public array. Stable slots are needed both for pairs
// of jambs and to test the last occluder again on the next sight ray.
// Nodes are stored in preorder. On a miss skip the entire subtree via next.
// Leaves own a half-open range in order. Queries need no stack or scratch.
export function createMetricIndex(boxes,first){
  const nodes=[],doors=[]
  let order=new Uint32Array(0),used=0
  const tree={boxes,first,nodes,doors,order,rebuild}
  function build(low,high,depth){
    const node=nodes[used]??={min:[0,0,0],max:[0,0,0],low:0,high:0,next:0}
    used++
    let axis=0,span=-1,pivot=0
    // Split the centres. A floor that spans the whole scene should not
    // force a long row of vertical partitions through a stack of rooms.
    for(let k=0;k<3;k++){
      let lo=Infinity,hi=-Infinity,a=Infinity,b=-Infinity
      for(let j=low;j<high;j++){
        const box=boxes[order[j]],u=box.min[k],v=box.max[k]
        lo=Math.min(u,lo);hi=Math.max(v,hi)
        a=Math.min(u+v,a);b=Math.max(u+v,b)
      }
      node.min[k]=lo;node.max[k]=hi
      if(b-a>span){span=b-a;axis=k;pivot=(a+b)*.5}
    }
    node.low=low;node.high=high
    if(high-low>6&&depth<20&&span>0){
      let cut=low
      for(let j=low;j<high;j++){
        const slot=order[j],box=boxes[slot]
        if(box.min[axis]+box.max[axis]<pivot){
          order[j]=order[cut];order[cut++]=slot
        }
      }
      if(cut===low||cut===high)cut=(low+high)>>>1
      build(low,cut,depth+1)
      build(cut,high,depth+1)
    }
    node.next=used
  }
  function rebuild(){
    const n=boxes.length-first
    if(order.length<n)tree.order=order=new Uint32Array(n)
    doors.length=0
    for(let i=first;i<boxes.length;i++){
      order[i-first]=i
      if(i===first)continue
      const a=boxes[i-1],b=boxes[i]
      if(a.elementId===b.elementId&&a.min[1]===b.min[1])doors.push(i)
    }
    used=0
    if(n)build(0,n,0)
    return tree
  }
  return tree
}
