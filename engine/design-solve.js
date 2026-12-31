// Fixed-orientation parts. Each row says center[a] - center[b] = delta
// on one axis. A null b denotes the world origin. Every spanning tree
// determines relative positions and leaves one translation unless grounded.
function check(ok,message){if(!ok)throw Error('design_3d: '+message)}

function root(node){
 while(node.group!==node){
  node.group=node.group.group
  node=node.group
 }
 return node
}

// Trace the independent dimensions from b to a, omitting any common trunk.
// Bound both work and output when many equations close long paths.
function witness(b,a){
 const left=[],right=[]
 while(b!==a){
  if(left.length+right.length===8)return {path:[...left,...right.reverse()],truncated:true}
  if(b.depth>=a.depth){left.push(b.via);b=b.parent}
  else {right.push(a.via);a=a.parent}
 }
 return {path:[...left,...right.reverse()]}
}

export function solveDesign(names,equations,tolerance=1e-9){
 check(Array.isArray(names)&&Array.from(names).every(n=>typeof n==='string'&&n.length)&&
   new Set(names).size===names.length,'expected unique part names')
 check(Array.isArray(equations),'expected equations')
 check(Number.isFinite(tolerance)&&tolerance>=0,'invalid tolerance')
 const centers=Object.fromEntries(names.map(name=>[name,[0,0,0]])),free=[],conflicts=[]
 const rows=[[],[],[]]
 for(const [index,row] of equations.entries()){
  check(row&&Number.isInteger(row.axis)&&row.axis>=0&&row.axis<=2&&Number.isFinite(row.delta),
    'invalid axis or delta in equation '+index)
  check(typeof row.a==='string'&&Object.hasOwn(centers,row.a)&&
    (row.b===null||typeof row.b==='string'&&Object.hasOwn(centers,row.b)),
    'unknown part in equation '+index)
  rows[row.axis].push(row)
 }
 let rank=0,redundant=0
 for(const [axis,list] of rows.entries()){
  const nodes=new Map()
  for(const name of [null,...names]){
   const node={name,edges:[],size:1}
   node.group=node
   nodes.set(name,node)
  }
  // Prefer absolute references, then preserve declaration order. A closing
  // dimension checks the established geometry without moving its anchors.
  const selected=new Set()
  for(const fixed of [true,false])for(const [i,row] of list.entries()){
   if((row.b===null)!==fixed)continue
   const a=nodes.get(row.a),b=nodes.get(row.b)
   let x=root(a),y=root(b)
   if(x===y)continue
   if(x.size<y.size)[x,y]=[y,x]
   y.group=x
   x.size+=y.size
   b.edges.push({to:a,step:row.delta,label:row.label})
   a.edges.push({to:b,step:-row.delta,label:row.label})
   selected.add(i)
  }
  rank+=selected.size

  // Ground the world first. For floating groups the first declared part
  // supplies a provisional origin. Keep group members in declaration order.
  for(const node of nodes.values()){
   if(node.depth===undefined){
    node.depth=0
    node.value=0
    if(node.name!==null){
     node.parts=[]
     free.push({axis,parts:node.parts})
    }
    const queue=[node]
    for(const from of queue)for(const {to,step,label} of from.edges){
     if(to.depth!==undefined)continue
     to.value=from.value+step
     check(Number.isFinite(to.value),'position overflow for '+to.name)
     to.depth=from.depth+1
     to.parent=from
     to.via=label
     to.parts=node.parts
     queue.push(to)
    }
   }
   if(node.name!==null){
    centers[node.name][axis]=node.value
    node.parts?.push(node.name)
   }
  }

  for(const [i,{a,b,label,delta:expected}] of list.entries()){
   const from=nodes.get(b),to=nodes.get(a)
   const actual=to.value-from.value,residual=actual-expected
   check(Number.isFinite(residual),'residual overflow for '+a)
   // Allow a few rounding units at the dimension scale, never a relative
   // tolerance based on distance from the global origin.
   const epsilon=4*Number.EPSILON*Math.max(Math.abs(expected),Math.abs(actual))
   if(Math.abs(residual)>tolerance+epsilon){
    check(!selected.has(i),'insufficient coordinate precision for '+a+' on '+'xyz'[axis]+', move origin closer or adjust tolerance')
    conflicts.push({label,axis,a,b,expected,actual,residual,...witness(from,to)})
   }else if(!selected.has(i))redundant++
  }
 }
 return {centers,free,conflicts,redundant,rank}
}
