// Inputs are the ordered finite numeric keys validated by each caller.
// On each interval the Bernstein coefficients of the derivative are
// [a,a,5d-2(a+b),b,b], where d is the secant and a,b are the tangents.
// A common limit at each knot keeps the polynomial monotone on both sides.
function finite(x) {
  if (!Number.isFinite(x)) throw Error('c2: non-finite intermediate, rescale values or time')
  return x
}

export function c2Profile(keys) {
  const h=[], d=[]
  for(let i=1;i<keys.length;i++){
    const span=keys[i][0]-keys[i-1][0]
    h.push(span)
    d.push(finite((keys[i][1]-keys[i-1][1])/span))
  }
  const v=keys.map(()=>0), factors=keys.map(()=>1)
  for(let i=1;i<keys.length-1;i++){
    const a=d[i-1],b=d[i]
    if(!a||!b||Math.sign(a)!==Math.sign(b))continue
    // Scale the harmonic mean to avoid reciprocals of tiny input slopes.
    const m=Math.min(Math.abs(a),Math.abs(b)), w=h[i]/(h[i-1]+h[i])
    v[i]=finite(m*(3/((1+w)*(m/a)+(2-w)*(m/b))))
  }
  for(let i=0;i<d.length;i++){
    const sum=finite(Math.abs(v[i])+Math.abs(v[i+1]))
    if(sum){
      const f=2.5*(Math.abs(d[i])/sum)
      factors[i]=Math.min(factors[i],f)
      factors[i+1]=Math.min(factors[i+1],f)
    }
  }
  const velocity=v.map((value,i)=>value*factors[i])
  const pieces=h.map((span,i)=>{
    const delta=keys[i+1][1]-keys[i][1]
    const l=span*velocity[i],r=span*velocity[i+1]
    const c3=finite(10*delta-6*l-4*r),c4=finite(-15*delta+8*l+7*r),c5=finite(6*delta-3*(l+r))
    // y'' has zeros at u=0, u=1 and at most one more root in (0,1).
    const u=c5 ? .3*c3/c5 : 0
    const peak=Math.max(Math.abs(velocity[i]),Math.abs(velocity[i+1]),
      u>0&&u<1?Math.abs(finite((l+u*u*(3*c3+u*(4*c4+u*5*c5)))/span)):0)
    return {span,l,c3,c4,c5,peak}
  })
  return {velocity,pieces,peakSpeed:pieces.map(p=>p.peak)}
}

// Evaluate only the active segment. Ternaries select the next exact value
// at each interior knot, and avoid summing large cancelling past motions.
export function c2Formula(keys,time,target){
  const {pieces}=c2Profile(keys)
  let formula=time+'<='+keys[0][0]+'?'+keys[0][1]+':'
  for(let i=0;i<pieces.length;i++){
    const [start,y]=keys[i],[end,z]=keys[i+1]
    if(y===z&&(!keys[i+2]||keys[i+2][1]===z))continue
    const {span,l,c3,c4,c5}=pieces[i]
    const u='('+(start?'('+time+'-'+start+')':time)+'/'+span+')'
    formula+=time+'<'+end+'?'+y
    if(y!==z)formula+='+'+u+'*('+l+'+'+u+'^2*('+c3+'+'+u+'*('+c4+'+'+u+'*('+c5+'))))'
    formula+=':'
    if(formula.length>1998)throw Error('directAct: '+target+' c2 formula exceeds 2000 characters, simplify keys')
  }
  formula+=keys.at(-1)[1]
  if(formula.length>1998)throw Error('directAct: '+target+' c2 formula exceeds 2000 characters, simplify keys')
  return formula
}
