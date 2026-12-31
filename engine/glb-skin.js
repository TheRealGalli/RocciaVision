// Local glTF pose sampler for particle imports. Never modify a shared mesh.
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const check=(ok,message)=>{if(!ok)throw Error('GLB: '+message)}
function accessor(js,A,i,type,count,kind,raw=false){
  const a=js.accessors?.[i]
  check(Number.isInteger(i)&&a?.type===type&&(count==null||a.count===count),kind+' accessor has the wrong type or count')
  const data=A(i,raw)
  if(!raw)check(data.every(Number.isFinite),kind+' contains a nonfinite value')
  return data
}

export function deformation(js,A,prim,n){
  const attrs=prim.attributes, out={}
  const channels=Object.keys(attrs).filter(k=>/^(JOINTS|WEIGHTS)_\d+$/.test(k))
  if(channels.length){
    check(channels.length%2===0,'missing JOINTS or WEIGHTS')
    out.influences=[]
    for(let i=0;i<channels.length/2;i++){
      const j=attrs['JOINTS_'+i], w=attrs['WEIGHTS_'+i], ja=js.accessors[j], wa=js.accessors[w]
      check(ja&&[5121,5123].includes(ja.componentType)&&!ja.normalized,'invalid JOINTS_'+i)
      check(wa&&(wa.componentType===5126||([5121,5123].includes(wa.componentType)&&wa.normalized)),'invalid WEIGHTS_'+i)
      const joints=accessor(js,A,j,'VEC4',n,'JOINTS_'+i,true)
      const weights=accessor(js,A,w,'VEC4',n,'WEIGHTS_'+i)
      check(weights.every(v=>v>=0&&v<=1),'invalid joint weight')
      out.influences.push({joints,weights})
    }
  }
  if(prim.targets?.length){
    out.targets=prim.targets.map(t=>({
      pos:t.POSITION===undefined?null:accessor(js,A,t.POSITION,'VEC3',n,'morph position'),
      nor:t.NORMAL===undefined?null:accessor(js,A,t.NORMAL,'VEC3',n,'morph normal')
    }))
  }
  if(attrs.NORMAL===undefined&&(out.influences||out.targets))out.generateNormals=true
  return out
}

export function bindRig(js,A,nodes,meshes){
  const skins=(js.skins||[]).map(({joints,inverseBindMatrices:index})=>{
    check(Array.isArray(joints)&&joints.length&&new Set(joints).size===joints.length&&joints.every(i=>Number.isInteger(i)&&nodes[i]),'invalid skin joint list')
    if(index===undefined)return {joints}
    const a=js.accessors[index]
    check(a?.componentType===5126&&a.count>=joints.length,'invalid inverse bind matrix count or type')
    const bind=accessor(js,A,index,'MAT4',null,'inverse bind matrices')
    return {joints,bind}
  })
  nodes.forEach((node,i)=>{
    const d=js.nodes[i]
    if(d.mesh===undefined)return
    const mesh=meshes[d.mesh]
    check(mesh,'missing mesh for node '+i)
    if(!mesh.prims.length)return
    const count=mesh.prims[0].targets?.length??0
    check(mesh.prims.every(p=>(p.targets?.length??0)===count),'inconsistent morph target count')
    if(count){
      const names=js.meshes[d.mesh].extras?.targetNames
      if(Array.isArray(names)&&names.length===count&&names.every(k=>typeof k==='string'))node.targetNames=names
      node.weights=d.weights??js.meshes[d.mesh].weights??new Array(count).fill(0)
      check(Array.isArray(node.weights)&&node.weights.length===count&&node.weights.every(Number.isFinite),'wrong number of morph weights')
    }
    if(d.skin!==undefined){
      const skin=skins[d.skin]
      check(Number.isInteger(d.skin)&&skin,'missing skin for node '+i)
      node.skin=d.skin
      for(const prim of mesh.prims){
        check(prim.influences,'missing JOINTS_0 and WEIGHTS_0 for skinned mesh')
        for(const {joints} of prim.influences)check(joints.every(j=>j<skin.joints.length),'joint index out of range')
      }
    }
  })
  return skins
}

export function readMotion(js,A,nodes){
  const animation=js.animations?.[0]
  let seconds=0
  for(const {sampler,target} of animation?.channels||[]){
    const k=({weights:'w',rotation:'r',translation:'t',scale:'s'})[target.path]
    if(!k)continue
    const node=nodes[target.node],s=animation.samplers[sampler]
    check(node&&s,'unknown target or sampler')
    const width=k==='r'?4:k==='w'?node.weights?.length:3
    check(width,'weight animation needs morph targets')
    const mode=s.interpolation??'LINEAR', cubic=mode==='CUBICSPLINE'
    check(['LINEAR','STEP','CUBICSPLINE'].includes(mode),'unknown interpolation '+mode)
    const times=accessor(js,A,s.input,'SCALAR',null,'times')
    check(times.length&&times[0]>=0&&times.every((t,i)=>!i||t>times[i-1]),'animation times must increase')
    const frames=times.length*(cubic?3:1)
    const data=accessor(js,A,s.output,k==='w'?'SCALAR':'VEC'+width,frames*(k==='w'?width:1),'animation output')
    const values=[]
    for(let i=0;i<times.length;i++){
      const j=(cubic?3*i+1:i)*width
      values.push(Array.from(data.subarray(j,j+width)))
    }
    ;(node.move??={})[k]={times,values,step:mode==='STEP',cubic:cubic?data:null}
    seconds=Math.max(seconds,times[times.length-1])
  }
  return seconds
}

export function key(track,t,turn=false){
  const {times:T,values,step,cubic}=track,last=T.length-1
  if(t<=T[0])return values[0]
  if(t>=T[last])return values[last]
  let a=0,b=last
  while(b-a>1){const c=(a+b)>>1;if(T[c]<=t)a=c;else b=c}
  const dt=T[b]-T[a],u=(t-T[a])/dt,x=values[a],y=values[b]
  if(step)return x
  let out
  if(cubic){
    const u2=u*u,u3=u*u2,from=(3*a+2)*x.length,to=3*b*x.length
    out=x.map((v,i)=>(2*u3-3*u2+1)*v+(u3-2*u2+u)*dt*cubic[from+i]+(3*u2-2*u3)*y[i]+(u3-u2)*dt*cubic[to+i])
  }else if(turn){
    const dot=x.reduce((s,v,i)=>s+v*y[i],0),sign=dot<0?-1:1
    let l=1-u,r=u
    if(Math.abs(dot)<.9995){
      const angle=Math.acos(Math.abs(dot)),d=Math.sin(angle)
      l=Math.sin(l*angle)/d;r=Math.sin(r*angle)/d
    }
    out=x.map((v,i)=>l*v+r*sign*y[i])
  }else return x.map((v,i)=>v+(y[i]-v)*u)
  if(!turn)return out
  const length=Math.hypot(...out)
  check(length>0,'zero rotation quaternion')
  return out.map(v=>v/length)
}

function normal(n,k,m){
  // Cofactors of each vertex's blended linear transform (inverse transpose).
  const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10]
  const x=n[k],y=n[k+1],z=n[k+2]
  const X=(e*i-f*h)*x+(f*g-d*i)*y+(d*h-e*g)*z
  const Y=(c*h-b*i)*x+(a*i-c*g)*y+(b*g-a*h)*z
  const Z=(b*f-c*e)*x+(c*d-a*f)*y+(a*e-b*d)*z
  const l=Math.hypot(X,Y,Z)
  if(!l)return
  const sign=a*(e*i-f*h)+b*(f*g-d*i)+c*(d*h-e*g)<0?-1:1
  n[k]=sign*X/l;n[k+1]=sign*Y/l;n[k+2]=sign*Z/l
}

function deform(p,weights,palette,flatNormals){
  const pos=p.pos.slice(),nor=p.nor.slice()
  for(let i=0;i<(weights?.length??0);i++){
    const w=weights[i]
    if(!w)continue
    const delta=p.targets[i]
    if(delta.pos)for(let k=0;k<pos.length;k++)pos[k]+=w*delta.pos[k]
    if(delta.nor)for(let k=0;k<nor.length;k++)nor[k]+=w*delta.nor[k]
  }
  if(palette){
    const m=new Float64Array(16)
    for(let k=0,v=0;k<pos.length;k+=3,v+=4){
      m.fill(0)
      let sum=0
      for(const {joints,weights} of p.influences){
        for(let j=v;j<v+4;j++){
          const w=weights[j]
          if(!w)continue
          const joint=palette[joints[j]]
          for(let t=0;t<16;t++)m[t]+=w*joint[t]
          sum+=w
        }
      }
      check(sum>0,'skinned vertex has no positive weights')
      const x=pos[k],y=pos[k+1],z=pos[k+2]
      for(let t=0;t<3;t++)pos[k+t]=(x*m[t]+y*m[4+t]+z*m[8+t]+m[12+t])/sum
      if(!p.generateNormals)normal(nor,k,m)
    }
  }else if(!p.generateNormals){
    for(let k=0;k<nor.length;k+=3){
      const length=Math.hypot(nor[k],nor[k+1],nor[k+2])||1
      for(let i=k;i<k+3;i++)nor[i]/=length
    }
  }
  check(pos.every(Number.isFinite)&&nor.every(Number.isFinite),'nonfinite pose')
  return {...p,pos,nor:p.generateNormals?flatNormals(pos,p.tri).nor:nor}
}

export function sampleInstance(M,index,q,W,mul4,flatNormals,shapes){
  const node=M.nodes[index],mesh=M.meshes[node.mesh],skin=M.skins?.[node.skin]
  let weights=node.move?.w?key(node.move.w,q):node.weights
  if(shapes&&node.targetNames)weights=node.targetNames.map((name,i)=>Object.hasOwn(shapes,name)?shapes[name]:weights[i])
  if(!mesh||(!skin&&!weights?.some(Boolean)))return {m:mesh,w:W[index]}
  // World-space joint transforms include the common parent already. Applying
  // the mesh matrix again would shift the hand and reactor a second time.
  const palette=skin?.joints.map((j,i)=>skin.bind?mul4(W[j],skin.bind.subarray(16*i,16*i+16)):W[j])
  const prims=mesh.prims.map(p=>deform(p,weights,palette,flatNormals))
  return {m:{...mesh,prims},w:skin?identity:W[index]}
}
