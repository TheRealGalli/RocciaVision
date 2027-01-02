// Geometry in metres. Tracks share normalized arc progress, not knot indices.
export const sub = (a,b) => a.map((v,i) => v-b[i]);
export const add = (a,b) => a.map((v,i) => v+b[i]);
export const mul = (a,k) => a.map(v => v*k);
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const norm = a => Math.hypot(...a);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit = a => {
  const d = norm(a);
  if (!(d > 1e-12)) throw new RangeError('Direzione nulla o non risolvibile');
  return mul(a,1/d);
};
export const rad = Math.PI/180;
export const twist = (from,to,forward) =>
  Math.atan2(dot(cross(from,to),forward),dot(from,to))/rad;

// Centripetal Catmull-Rom in Hermite form. The half-power chord spacing
// limits overshoot near uneven knots. Use one-sided secants at the ends.
function tangent(points, i) {
  if (!i || i === points.length-1) {
    const d = i ? sub(points[i],points[i-1]) : sub(points[1],points[0]);
    return mul(d,1/Math.sqrt(norm(d)));
  }
  const a = sub(points[i],points[i-1]), b = sub(points[i+1],points[i]);
  const l = Math.sqrt(norm(a)), r = Math.sqrt(norm(b));
  return mul(add(mul(a,r/l),mul(b,l/r)),1/(l+r));
}

// Periodic cubic interpolation with unit knot spacing. C² matching gives
// m[i-1] + 4m[i] + m[i+1] = 3(P[i+1] - P[i-1]). The Jacobi contraction
// is 1/2, so 54 fixed sweeps suffice for double precision on <=64 points.
function periodicTangents(points) {
  const count=points.length-1;
  const m=Array.from({length:count},()=>[0,0,0]);
  for(let axis=0;axis<3;axis++) {
    const rhs=new Float64Array(count);
    let current=new Float64Array(count), next=new Float64Array(count);
    for(let i=0;i<count;i++)
      rhs[i]=3*(points[i+1][axis]-points[(i+count-1)%count][axis]);
    for(let pass=0;pass<54;pass++) {
      for(let i=0;i<count;i++)
        next[i]=(rhs[i]-current[(i+count-1)%count]-current[(i+1)%count])/4;
      [current,next]=[next,current];
    }
    for(let i=0;i<count;i++) m[i][axis]=current[i];
  }
  return [...m,m[0]];
}

export function rail(raw, smooth, loop, periodic=false) {
  const pts = raw.filter((v,i) => !i || norm(sub(v,raw[i-1])) > 0);
  if (loop && pts.length>1) {
    if (norm(sub(pts[0],pts.at(-1)))===0) pts.pop();
    if (pts.length<3) throw new RangeError('loop richiede almeno tre nodi per binario mobile');
    pts.push(pts[0]);
  }
  const cubic = smooth && pts.length > 2;
  const samples = [pts[0]], distances = [0];
  const tangents = cubic && (periodic ? periodicTangents(pts) : pts.map((_,i) => tangent(pts,i)));
  if (loop && cubic && !periodic) {
    const seam = tangent([pts.at(-2),pts[0],pts[1]],1);
    tangents[0] = tangents[pts.length-1] = seam;
  }
  let length = 0;
  function append(v) {
    const d = norm(sub(v,samples.at(-1)));
    if (length+d === length) {
      if (periodic) throw new RangeError('Binario periodico non risolvibile alla scala dei nodi');
      return;
    }
    length += d;
    samples.push(v);
    distances.push(length);
  }
  for (let i=1;i<pts.length;i++) {
    const a=pts[i-1], b=pts[i], gap=norm(sub(b,a));
    if (gap < 1e-9) throw new RangeError('Nodi distinti troppo vicini (< 1e-9 m)');
    if (cubic) {
      const dt = periodic ? 1 : Math.sqrt(gap);
      for (let k=1;k<128;k++) {
        const t=k/128, s=1-t;
        append(a.map((x,j) => x + (b[j]-x)*t*t*(3-2*t) +
          dt*t*s*(s*tangents[i-1][j]-t*tangents[i][j])));
      }
    }
    append(b);
  }
  const knots = length ? distances.map(x => x/length) : [0,1];
  // Periodic paths need a common velocity at both ends even at high fps.
  // Reconstruct the curve within each arc-table interval from shared unit
  // tangents instead of following the chords with abrupt direction changes.
  const directions = periodic && cubic && samples.map((p,i)=>{
    const a=pts.length-1;
    const k=Math.min(a-1,Math.floor(i/128)), t=i/128-k;
    const v=p.map((_,j)=>6*t*(1-t)*(pts[k+1][j]-pts[k][j])+
      (1-4*t+3*t*t)*tangents[k][j]+(3*t*t-2*t)*tangents[k+1][j]);
    return unit(v);
  });
  function at(u) {
    if (!length || u<=0) return pts[0].slice();
    if (u>=1) return pts.at(-1).slice();
    let a=0, b=knots.length-1;
    while (b-a>1) {
      const m=(a+b)>>1;
      if (knots[m]<=u) a=m;
      else b=m;
    }
    const t=(u-knots[a])/(knots[b]-knots[a]);
    if (directions) {
      const dt=distances[b]-distances[a], s=1-t;
      return samples[a].map((x,i)=>x+(samples[b][i]-x)*t*t*(3-2*t)+
        dt*t*s*(s*directions[a][i]-t*directions[b][i]));
    }
    return samples[a].map((x,i) => x+(samples[b][i]-x)*t);
  }
  return {at,knots,length};
}

// The direction moves along a great circle on each pair of linear spans.
// Parallel transport avoids a world-up flip near the zenith.
function transport(up, from, to) {
  const axis = cross(from,to), sine = norm(axis);
  if (sine < 1e-12 && dot(from,to)<0) throw new RangeError('Cambio di direzione ambiguo di 180°');
  let v=up;
  if (sine>=1e-12) {
    const k=mul(axis,1/sine), c=dot(from,to);
    v=add(add(mul(up,c),mul(cross(k,up),sine)),mul(k,dot(k,up)*(1-c)));
  }
  return unit(cross(cross(to,v),to));
}

export function sight(eye, target, preferred, fixed=false) {
  const knots = [...new Set([...eye.knots,...target.knots])].sort((a,b)=>a-b);
  const ray = u => sub(target.at(u),eye.at(u));
  let prev=ray(0), min=norm(prev), where=0;
  const initial=fixed ? unit(prev) : null;
  if (fixed && norm(cross(initial,preferred))<1e-8)
    throw new RangeError('horizon fixed: mira iniziale parallela alla verticale');
  const ref=fixed ? unit(cross(cross(initial,preferred),initial)) : null;
  // Exact for linear spans. Periodic spans use the arc-table chords here.
  for (let i=1;i<knots.length;i++) {
    const next=ray(knots[i]), diff=sub(next,prev);
    const t=dot(diff,diff) ? Math.min(1,Math.max(0,-dot(prev,diff)/dot(diff,diff))) : 0;
    const d=norm(add(prev,mul(diff,t)));
    if (d<min) { min=d; where=knots[i-1]+t*(knots[i]-knots[i-1]); }
    if (fixed) {
      // A fixed reference cannot pass through either pole. Test between
      // frames as well, on the same spans as the eye/target collision test.
      const a=cross(prev,ref), b=cross(diff,ref);
      const s=dot(b,b) ? Math.min(1,Math.max(0,-dot(a,b)/dot(b,b))) : 0;
      if (norm(add(a,mul(b,s)))<=1e-8*norm(add(prev,mul(diff,s))))
        throw new RangeError('horizon fixed: mira parallela alla verticale, modificare il binario');
    }
    prev=next;
  }
  if (min<1e-8) throw new RangeError(`eye e target coincidenti (< 1e-8 m) al progresso ${where}`);
  let forward=unit(ray(0));
  const fallback=norm(cross(forward,preferred))<1e-8;
  const seed=fallback ? (Math.abs(forward[2])<.9 ? [0,0,1] : [1,0,0]) : preferred;
  let up=unit(cross(cross(forward,seed),forward)), cursor=1;
  function at(u,roll) {
    if (fixed) {
      const f=unit(ray(u));
      return {forward:f,up:unit(cross(cross(f,ref),f))};
    }
    // Only advance at rail vertices, so output does not depend on frame rate.
    while (cursor<knots.length && knots[cursor]<=u) {
      const next=unit(ray(knots[cursor++]));
      up=transport(up,forward,next);
      forward=next;
    }
    const f=unit(ray(u)), v=transport(up,forward,f);
    return {forward:f,up:add(mul(v,Math.cos(roll*rad)),mul(cross(f,v),Math.sin(roll*rad)))};
  }
  return {at,fallback,min};
}

export function rotation(a,b) {
  const f=unit(sub(a.target,a.eye)), g=unit(sub(b.target,b.eye));
  const sum=dot(f,g)+dot(a.up,b.up)+dot(cross(f,a.up),cross(g,b.up));
  const chord=Math.hypot(...sub(f,g),...sub(a.up,b.up),...sub(cross(f,a.up),cross(g,b.up)));
  return 2*Math.atan2(chord/Math.SQRT2,Math.sqrt(Math.max(0,1+sum)))/rad;
}
